import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { ANNOTATION_PASS_2, DISAGREEMENTS, NA_REVISION, getFieldLockReason, REVIEW_SECTIONS, WORKBOOK_SCHEMAS } from './annotationSchema';
import { parseExpectedElements } from './expectedElements';
import { patchReviewWorksheet } from './reviewExport';
import type {
  AnnotationFieldSpec,
  AnnotationValues,
  ElementReviewRow,
  WorkbookRow,
  GuidelineRow,
  LoadedWorkbook,
  WorkbookGuidelines,
  WorkbookMeta,
  WorkbookSchema,
} from '../types/annotation';

/**
 * openpyxl writes table relationship targets with a leading slash (`/xl/tables/table1.xml`),
 * while ExcelJS indexes parsed tables by relative path (`../tables/table1.xml`).
 * Rewriting those relationship targets in-memory lets ExcelJS load openpyxl files cleanly
 * while preserving tblCriteres and tblNotation on export.
 */
export async function normalizeOpenpyxlTables(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buffer);
  const relsPaths = Object.keys(zip.files).filter((filePath) =>
    /^xl\/worksheets\/_rels\/[^/]+\.xml\.rels$/i.test(filePath),
  );

  let modified = false;
  for (const relsPath of relsPaths) {
    const file = zip.files[relsPath];
    if (!file) continue;
    const xml = await file.async('string');
    if (xml.includes('Target="/xl/tables/')) {
      zip.file(relsPath, xml.replace(/Target="\/xl\/tables\//g, 'Target="../tables/'));
      modified = true;
    }
  }

  if (!modified) {
    return buffer;
  }

  return zip.generateAsync({ type: 'arraybuffer' });
}

export function cellValueToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if ('result' in value && value.result !== undefined) {
      return cellValueToString(value.result as ExcelJS.CellValue);
    }
  }
  return String(value);
}

function parseListValidationOptions(formula: unknown): string[] | undefined {
  if (typeof formula !== 'string') return undefined;
  const trimmed = formula.trim();
  if (!trimmed) return undefined;
  const unquoted =
    trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed.slice(1, -1)
      : trimmed;
  const items = unquoted
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return items.length > 0 ? items : undefined;
}

function parseIntegerCell(value: ExcelJS.CellValue): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  const str = cellValueToString(value).trim();
  if (!str) return null;
  const parsed = Number(str);
  return Number.isInteger(parsed) ? parsed : null;
}

function parseChoiceCell(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined || value === '') return null;
  const str = cellValueToString(value).trim();
  return str.length > 0 ? str : null;
}

function buildHeaderMap(sheet: ExcelJS.Worksheet): Map<string, number> {
  const headerRow = sheet.getRow(1);
  const map = new Map<string, number>();
  for (let col = 1; col <= sheet.columnCount; col++) {
    const label = cellValueToString(headerRow.getCell(col).value).trim();
    if (label && !map.has(label)) {
      map.set(label, col);
    }
  }
  return map;
}

function parseConsignes(workbook: ExcelJS.Workbook): WorkbookGuidelines {
  const sheet = workbook.getWorksheet('Consignes');
  if (!sheet) {
    return { title: '', intro: '', definitions: null, criteria: [] };
  }

  const rows: GuidelineRow[] = Array.from({ length: sheet.rowCount }, (_, index) => {
    const row = sheet.getRow(index + 1);
    return [cellValueToString(row.getCell(1).value).trim(), cellValueToString(row.getCell(2).value).trim()];
  });
  if (sheet.columnCount === 1 && workbook.getWorksheet('Relecture')) {
    return { title: rows[0]?.[0] ?? '', intro: rows.slice(1).map(([line]) => line).join('\n\n'), definitions: null, criteria: [] };
  }
  const criteriaHeader = rows.findIndex(([left, right]) =>
    left.toLowerCase() === 'critère' && right.toLowerCase() === 'description');
  const definitionsHeader = rows.findIndex(([left, right]) =>
    /^(?:vocabulaire$|définitions?\b)/i.test(left) && right.toLowerCase() === 'définition');

  const readRows = (header: number, nextHeader: number): GuidelineRow[] => {
    if (header < 0) return [];
    const end = nextHeader > header ? nextHeader : rows.length;
    return rows.slice(header + 1, end).filter(([left, right]) => left || right);
  };
  const definitionHeadings = rows[definitionsHeader];
  const criteria = readRows(criteriaHeader, definitionsHeader)
    .map(([criterion, description]) => ({ criterion, description }));

  // Les classeurs dont les tableaux commencent en haut n’ont pas de préambule.
  const firstHeader = Math.min(...[criteriaHeader, definitionsHeader].filter((index) => index >= 0));
  return {
    title: firstHeader > 1 ? rows[1]?.[0] ?? '' : '',
    intro: firstHeader > 2 ? rows[2]?.[0] ?? '' : '',
    definitions: definitionHeadings ? { headings: definitionHeadings, rows: readRows(definitionsHeader, criteriaHeader) } : null,
    criteria,
  };
}

function parseMeta(workbook: ExcelJS.Workbook): WorkbookMeta {
  const sheet = workbook.getWorksheet('meta');
  if (!sheet) return {};

  const meta: WorkbookMeta = {};
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const key = cellValueToString(row.getCell(1).value).trim();
    const val = cellValueToString(row.getCell(2).value).trim();
    if (key) {
      meta[key] = val;
    }
  }
  return meta;
}

function resolveFieldSpecs(
  sheet: ExcelJS.Worksheet,
  headerMap: Map<string, number>,
  schema: WorkbookSchema,
): AnnotationFieldSpec[] {
  const presentFields = schema.fields.filter((field) => !field.optionalColumn || headerMap.has(field.header));
  return presentFields.map((defaults) => {
    if (defaults.kind === 'text') return { ...defaults };
    const colIdx = headerMap.get(defaults.header);
    if (!colIdx) return { ...defaults };

    let dv: ExcelJS.DataValidation | undefined;
    for (let r = 2; r <= sheet.rowCount; r++) {
      const candidate = sheet.getRow(r).getCell(colIdx).dataValidation;
      if (candidate && candidate.type) {
        dv = candidate;
        break;
      }
    }

    if (dv?.type === 'list') {
      const parsedOptions = parseListValidationOptions(dv.formulae?.[0]);
      if (parsedOptions) {
        return {
          ...defaults,
          kind: 'choice',
          options: parsedOptions,
        };
      }
    }

    if (dv?.type === 'whole') {
      const minVal = typeof dv.formulae?.[0] === 'number' ? dv.formulae[0] : defaults.min;
      return {
        ...defaults,
        kind: 'integer',
        min: minVal,
      };
    }

    return { ...defaults };
  });
}

export async function loadAnnotationWorkbook(
  fileName: string,
  rawBuffer: ArrayBuffer,
): Promise<LoadedWorkbook> {
  const normalizedBuffer = await normalizeOpenpyxlTables(rawBuffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBuffer);

  const notationSheet = workbook.getWorksheet('Notation') ?? workbook.getWorksheet('Relecture');
  if (!notationSheet) {
    throw new Error(
      'Feuille « Notation » introuvable. Ce fichier ne correspond pas au format uidt-rag annotations.',
    );
  }

  const headerMap = buildHeaderMap(notationSheet);
  const meta = parseMeta(workbook);
  const schema = notationSheet.name === 'Relecture' ? NA_REVISION : selectSchema(meta, headerMap);

  const missingHeaders = schema.requiredHeaders.filter((header) => !headerMap.has(header));
  if (schema.id === 'relecture') {
    missingHeaders.push(...schema.fields.filter(({ header, optionalColumn }) => !optionalColumn && !headerMap.has(header)).map(({ header }) => header));
  }
  if (missingHeaders.length > 0) {
    throw new Error(`Colonnes manquantes dans la feuille « Notation » (${schema.label}) : ${missingHeaders.join(', ')}.`);
  }
  if (!schema.fields.some(({ header }) => headerMap.has(header))) {
    throw new Error('Aucune colonne de notation reconnue dans la feuille « Notation ».');
  }

  const fieldSpecs = resolveFieldSpecs(notationSheet, headerMap, schema);
  const fieldsWithColumns = fieldSpecs.flatMap((spec) => {
    const column = headerMap.get(spec.header);
    return column ? [{ spec, column }] : [];
  });
  const rows: WorkbookRow[] = [];

  for (let rowNumber = 2; rowNumber <= notationSheet.rowCount; rowNumber++) {
    const row = notationSheet.getRow(rowNumber);
    const read = (key: string): ExcelJS.CellValue => {
      const header = schema.readOnlyHeaders[key];
      const col = header ? headerMap.get(header) : undefined;
      return col ? row.getCell(col).value : null;
    };
    const readText = (key: string) => cellValueToString(read(key));

    const common = {
      rowNumber,
      questionText: readText('questionText'),
      referenceAnswer: readText('referenceAnswer'),
      questionId: readText('questionId').trim(),
      expectedElements: readText('expectedElements'),
      expectedBehavior: readText('expectedBehavior'),
      missingCorpusPart: readText('missingCorpusPart'),
      context: schema === NA_REVISION
        ? `Notes actuelles de A · Justesse : ${readText('previousScore')} · Éléments présents : ${readText('previousCount')} · Temporalité : ${readText('previousTime')}`
        : readText('context'),
    };
    const llmAnswer = readText('llmAnswer');
    const element = readText('element');
    const code = readText('code');
    if (![common.questionText, common.referenceAnswer, common.questionId, llmAnswer, element, code].some((text) => text.trim())) {
      continue;
    }

    const initialValues: AnnotationValues = Object.fromEntries(fieldSpecs.map(({ key }) => [key, null]));
    for (const { spec, column } of fieldsWithColumns) {
      const value = row.getCell(column).value;
      if (spec.kind === 'text') initialValues[spec.key] = cellValueToString(value) || null;
      else if (spec.kind === 'integer') initialValues[spec.key] = parseIntegerCell(value);
      else initialValues[spec.key] = parseChoiceCell(value);
    }

    const data = { ...common, initialValues, values: { ...initialValues } };
    if (schema.id === 'annotation') {
      rows.push({
        ...data,
        schemaId: 'annotation',
        llmAnswer,
        expectedElementsCount: parseIntegerCell(read('expectedElementsCount')),
        role: readText('role'),
        ...(schema === DISAGREEMENTS && {
          disagreement: { field: readText('field'), noteA: readText('noteA'), noteB: readText('noteB'), resolution: readText('resolution'), code },
        }),
        ...(schema.annotationPass === 2 && {
          pass2Evidence: { citationMap: readText('citationMap'), excerpts: readText('excerpts') },
        }),
      });
    } else if (schema.volet === 'questions') {
      rows.push({
        ...data,
        schemaId: 'relecture',
        volet: 'questions',
        caseType: readText('caseType'),
        selectionReasons: [...new Set(readText('selectionReasons').split(/[,;+/|\r\n]/).map((reason) => reason.trim()).filter(Boolean))],
        anomaly: readText('anomaly').trim(),
      });
    } else {
      const link = read('link');
      rows.push({
        ...data,
        schemaId: 'relecture',
        volet: schema.volet ?? 'legacy',
        code, element,
        elementType: readText('elementType'),
        quote: readText('quote'),
        quoteFound: readText('quoteFound').trim().toLowerCase(),
        document: readText('document'),
        documentStatus: readText('documentStatus').trim(),
        publicationDate: readText('publicationDate').trim(),
        applicationPeriod: readText('applicationPeriod').trim(),
        targetYear: readText('targetYear').trim(),
        filePath: readText('filePath'),
        page: readText('page'),
        link: link && typeof link === 'object' && 'hyperlink' in link ? link.hyperlink : cellValueToString(link),
        elementIndex: 1,
        elementTotal: 1,
      });
    }
  }

  if (rows.length === 0) {
    if (schema.volet === 'questions') throw new Error('La feuille « Notation » ne contient aucune question à vérifier.');
    throw new Error(schema.id === 'relecture'
      ? 'La feuille « Notation » ne contient aucun élément à vérifier.'
      : 'La feuille « Notation » ne contient aucune réponse à annoter.');
  }

  if (schema.volet === 'elements') {
    numberReviewedElements(rows);
  } else if (schema.id === 'relecture' && !schema.volet) {
    numberLegacyElements(rows);
  }

  return {
    schema, fileName, rawBuffer, guidelines: parseConsignes(workbook), meta, fieldSpecs, rows,
  };
}

function numberReviewedElements(rows: WorkbookRow[]) {
  const groups = new Map<string, ElementReviewRow[]>();
  for (const row of rows) {
    if (row.schemaId !== 'relecture' || row.volet !== 'elements') continue;
    const group = groups.get(row.questionId) ?? [];
    group.push(row);
    groups.set(row.questionId, group);
  }
  for (const group of groups.values()) {
    let expectedTotal = 0;
    const positions = new Set<number>();
    group.forEach((row, index) => {
      const expected = parseExpectedElements(row.expectedElements);
      expectedTotal = Math.max(expectedTotal, expected.length);
      const codeIndex = Number(row.code.trim().match(/-e(\d+)$/i)?.[1]);
      const markedIndex = expected.findIndex((item) => item.selected);
      const textIndex = markedIndex >= 0 ? markedIndex : expected.findIndex((item) => item.text === row.element.trim());
      row.elementIndex = codeIndex > 0 ? codeIndex : (textIndex >= 0 ? textIndex : index) + 1;
      positions.add(row.elementIndex);
    });
    const completeGroup = expectedTotal === group.length && positions.size === expectedTotal &&
      group.every((row) => row.elementIndex <= expectedTotal);
    for (const row of group) row.elementTotal = completeGroup ? expectedTotal : null;
  }
}

function numberLegacyElements(rows: WorkbookRow[]) {
  let groupStart = 0;
  while (groupStart < rows.length) {
    const first = rows[groupStart];
    if (first?.schemaId !== 'relecture') break;
    let groupEnd = groupStart + 1;
    while (first.questionId && rows[groupEnd]?.questionId === first.questionId) groupEnd++;
    for (let index = groupStart; index < groupEnd; index++) {
      const row = rows[index];
      if (row?.schemaId === 'relecture' && row.volet === 'legacy') {
        row.elementIndex = index - groupStart + 1;
        row.elementTotal = groupEnd - groupStart;
      }
    }
    groupStart = groupEnd;
  }
}

function selectSchema(meta: WorkbookMeta, headers: Map<string, number>): WorkbookSchema {
  if (meta.type?.trim().toLowerCase() === 'desaccords') return DISAGREEMENTS;
  const pass = meta.passe?.toLowerCase();
  if (pass === '1') return WORKBOOK_SCHEMAS.annotation;
  if (pass === '2') {
    return headers.has(WORKBOOK_SCHEMAS.annotation.readOnlyHeaders.llmAnswer!) &&
      !headers.has(ANNOTATION_PASS_2.readOnlyHeaders.llmAnswer!)
      ? WORKBOOK_SCHEMAS.annotation : ANNOTATION_PASS_2;
  }
  if (pass === 'relecture') {
    const volet = meta.volet?.trim().toLowerCase();
    if (!volet) return WORKBOOK_SCHEMAS.relecture;
    if (volet === 'elements' || volet === 'questions') return REVIEW_SECTIONS[volet];
    throw new Error(`Volet de relecture inconnu dans la feuille « meta » : ${meta.volet}.`);
  }

  const matches = [...Object.values(WORKBOOK_SCHEMAS), ANNOTATION_PASS_2, DISAGREEMENTS].filter((schema) =>
    schema.requiredHeaders.every((header) => headers.has(header)) &&
    schema.fields.some(({ header }) => headers.has(header)),
  );
  if (matches.length === 1 && matches[0]) return matches[0];
  throw new Error('Type de classeur indéterminé. La feuille « Notation » doit contenir les colonnes d’annotation des réponses ou de relecture des références.');
}

function toExcelCellValue(
  value: string | number | null,
  kind: AnnotationFieldSpec['kind'],
): ExcelJS.CellValue {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (kind === 'text') return String(value);
  if (kind === 'integer') {
    const num = Math.trunc(Number(value));
    return Number.isFinite(num) ? num : null;
  }
  const str = String(value).trim();
  if (/^\d+$/.test(str)) {
    return Number(str);
  }
  return str;
}

/**
 * Exports the workbook by reloading the original raw bytes and patching ONLY
 * modified annotation cells in rows 2..n of the « Notation » sheet.
 * All other cells, sheets, hidden meta state, tables, validations, styles,
 * widths, and frozen panes remain intact.
 */
export async function exportAnnotationWorkbook(
  loaded: LoadedWorkbook,
  rows: WorkbookRow[],
): Promise<Uint8Array> {
  const normalizedBuffer = await normalizeOpenpyxlTables(loaded.rawBuffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBuffer);

  const notationSheet = workbook.getWorksheet('Notation') ?? workbook.getWorksheet('Relecture');
  if (!notationSheet) {
    throw new Error('Feuille « Notation » introuvable lors de l’export.');
  }

  const headerMap = buildHeaderMap(notationSheet);
  const edits = rows.flatMap((row) => loaded.fieldSpecs.flatMap((spec) => {
    const column = headerMap.get(spec.header);
    const value = row.values[spec.key];
    if (!column || value === row.initialValues[spec.key]) return [];
    if (loaded.schema.id === 'relecture' && getFieldLockReason(row, spec.key)) return [];
    return [{ row: row.rowNumber, column, value: value ?? null, kind: spec.kind }];
  }));

  if (loaded.schema.id === 'relecture') {
    return patchReviewWorksheet(loaded.rawBuffer, edits.map(({ row, column, value }) => ({
      row, column, text: value === null || value === '' ? null : String(value),
    })));
  }

  // Keep the original annotation exporter and its numeric choice representation.
  const metaSheet = workbook.getWorksheet('meta');
  if (metaSheet) metaSheet.state = 'hidden';
  for (const { row, column, value, kind } of edits) {
    notationSheet.getRow(row).getCell(column).value = toExcelCellValue(value, kind);
  }

  const outputBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(outputBuffer);
}
