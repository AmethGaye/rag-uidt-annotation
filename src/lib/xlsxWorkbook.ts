import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  ALL_ANNOTATION_KEYS,
  ANNOTATION_FIELD_DEFAULTS,
  createEmptyAnnotationValues,
} from './annotationSchema';
import type {
  AnnotationColumnKey,
  AnnotationFieldSpec,
  AnnotationRow,
  AnnotationValues,
  CriterionGuideline,
  LoadedWorkbook,
  WorkbookGuidelines,
  WorkbookMeta,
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

function cloneValues(values: AnnotationValues): AnnotationValues {
  return { ...values };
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
    return { title: '', intro: '', criteria: [] };
  }

  const title = cellValueToString(sheet.getCell('A2').value).trim();
  const intro = cellValueToString(sheet.getCell('A3').value).trim();
  const criteria: CriterionGuideline[] = [];

  let headerRowIdx = -1;
  for (let r = 1; r <= sheet.rowCount; r++) {
    const col1 = cellValueToString(sheet.getRow(r).getCell(1).value).trim().toLowerCase();
    const col2 = cellValueToString(sheet.getRow(r).getCell(2).value).trim().toLowerCase();
    if (col1 === 'critère' && col2 === 'description') {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx > 0) {
    for (let r = headerRowIdx + 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const criterion = cellValueToString(row.getCell(1).value).trim();
      const description = cellValueToString(row.getCell(2).value).trim();
      if (criterion || description) {
        criteria.push({ criterion, description });
      }
    }
  }

  return { title, intro, criteria };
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
): AnnotationFieldSpec[] {
  return ANNOTATION_FIELD_DEFAULTS.map((defaults) => {
    const colIdx = headerMap.get(defaults.header);
    if (!colIdx) return { ...defaults };

    let dv: ExcelJS.DataValidation | undefined;
    for (let r = 2; r <= Math.min(sheet.rowCount, 5); r++) {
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

  const notationSheet = workbook.getWorksheet('Notation');
  if (!notationSheet) {
    throw new Error(
      'Feuille « Notation » introuvable. Ce fichier ne correspond pas au format uidt-rag annotations.',
    );
  }

  const headerMap = buildHeaderMap(notationSheet);
  if (
    !headerMap.has('Texte de la question') ||
    !headerMap.has('Réponse à noter (venant du LLM)')
  ) {
    throw new Error(
      'Colonnes attendues introuvables dans la feuille « Notation » (« Texte de la question », « Réponse à noter (venant du LLM) »).',
    );
  }

  const hasAnyAnnotationCol = ANNOTATION_FIELD_DEFAULTS.some((spec) =>
    headerMap.has(spec.header),
  );
  if (!hasAnyAnnotationCol) {
    throw new Error(
      'Aucune colonne de notation reconnue dans la feuille « Notation ».',
    );
  }

  const guidelines = parseConsignes(workbook);
  const meta = parseMeta(workbook);
  const fieldSpecs = resolveFieldSpecs(notationSheet, headerMap);
  const specByKey = new Map<AnnotationColumnKey, AnnotationFieldSpec>(
    fieldSpecs.map((spec) => [spec.key, spec]),
  );

  const getCol = (header: string): number | undefined => headerMap.get(header);
  const colQuestionText = getCol('Texte de la question');
  const colRefAnswer = getCol('Réponse de référence');
  const colExpectedElements = getCol('Éléments attendus');
  const colExpectedBehavior = getCol('Comportement attendu');
  const colLlmAnswer = getCol('Réponse à noter (venant du LLM)');
  const colMissingCorpus = getCol('Partie absente du corpus');
  const colContext = getCol('Contexte');
  const colExpectedCount = getCol("Nombre d'éléments attendus");
  const colQuestionId = getCol('Question');
  const colRole = getCol('Rôle');

  const rows: AnnotationRow[] = [];

  for (let r = 2; r <= notationSheet.rowCount; r++) {
    const row = notationSheet.getRow(r);
    const readStr = (col: number | undefined): string =>
      col ? cellValueToString(row.getCell(col).value) : '';

    const questionText = readStr(colQuestionText);
    const llmAnswer = readStr(colLlmAnswer);
    const referenceAnswer = readStr(colRefAnswer);
    const questionId = readStr(colQuestionId);

    // Skip empty trailing rows if any
    if (!questionText.trim() && !llmAnswer.trim() && !referenceAnswer.trim() && !questionId.trim()) {
      continue;
    }

    const initialValues = createEmptyAnnotationValues();

    for (const key of ALL_ANNOTATION_KEYS) {
      const spec = specByKey.get(key);
      if (!spec) continue;
      const colIdx = headerMap.get(spec.header);
      if (!colIdx) continue;
      const rawCellVal = row.getCell(colIdx).value;

      if (spec.kind === 'integer') {
        initialValues.elementsPresents = parseIntegerCell(rawCellVal);
      } else {
        initialValues[key] = parseChoiceCell(rawCellVal) as never;
      }
    }

    rows.push({
      rowNumber: r,
      questionText,
      referenceAnswer,
      expectedElements: readStr(colExpectedElements),
      expectedBehavior: readStr(colExpectedBehavior),
      llmAnswer,
      missingCorpusPart: readStr(colMissingCorpus),
      context: readStr(colContext),
      expectedElementsCount: colExpectedCount
        ? parseIntegerCell(row.getCell(colExpectedCount).value)
        : null,
      questionId,
      role: readStr(colRole),
      initialValues: cloneValues(initialValues),
      values: cloneValues(initialValues),
    });
  }

  if (rows.length === 0) {
    throw new Error('La feuille « Notation » ne contient aucune réponse à annoter.');
  }

  return {
    fileName,
    rawBuffer,
    guidelines,
    meta,
    fieldSpecs,
    rows,
  };
}

function toExcelCellValue(
  value: string | number | null,
  kind: 'integer' | 'choice',
): ExcelJS.CellValue {
  if (value === null || value === undefined || value === '') {
    return null;
  }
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
  rows: AnnotationRow[],
): Promise<Uint8Array> {
  const normalizedBuffer = await normalizeOpenpyxlTables(loaded.rawBuffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBuffer);

  const notationSheet = workbook.getWorksheet('Notation');
  if (!notationSheet) {
    throw new Error('Feuille « Notation » introuvable lors de l’export.');
  }

  const metaSheet = workbook.getWorksheet('meta');
  if (metaSheet) {
    metaSheet.state = 'hidden';
  }

  const headerMap = buildHeaderMap(notationSheet);
  const specByKey = new Map<AnnotationColumnKey, AnnotationFieldSpec>(
    loaded.fieldSpecs.map((spec) => [spec.key, spec]),
  );

  for (const rowData of rows) {
    const excelRow = notationSheet.getRow(rowData.rowNumber);
    for (const key of ALL_ANNOTATION_KEYS) {
      const nextVal = rowData.values[key];
      const prevVal = rowData.initialValues[key];
      if (nextVal === prevVal) {
        continue;
      }
      const spec = specByKey.get(key);
      if (!spec) continue;
      const colIdx = headerMap.get(spec.header);
      if (!colIdx) continue;

      const cell = excelRow.getCell(colIdx);
      cell.value = toExcelCellValue(nextVal, spec.kind);
    }
  }

  const outputBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(outputBuffer);
}
