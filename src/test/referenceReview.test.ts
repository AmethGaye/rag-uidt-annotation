import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  clearRowValues,
  getFieldLockReason,
  getRowCompletionStatus,
  getRowWarnings,
} from '../lib/annotationSchema';
import { parseExpectedElements } from '../lib/expectedElements';
import { exportAnnotationWorkbook, loadAnnotationWorkbook } from '../lib/xlsxWorkbook';
import { createSyntheticReviewWorkbookBuffer } from './syntheticReviewWorkbook';

describe('Classeur de relecture des références', () => {
  it('détecte le schéma par meta, lit les validations et conserve les groupes de questions', async () => {
    const buffer = await createSyntheticReviewWorkbookBuffer();
    const loaded = await loadAnnotationWorkbook('references_fictives.xlsx', buffer);

    expect(loaded.meta.passe).toBe('relecture');
    expect(loaded.schema.id).toBe('relecture');
    expect(loaded.guidelines.criteria).toHaveLength(1);
    expect(loaded.fieldSpecs.find(({ key }) => key === 'elementSoutenu')?.options).toEqual(['partiel', 'oui', 'non']);
    expect(loaded.fieldSpecs.find(({ key }) => key === 'remarque')?.kind).toBe('text');
    expect(loaded.rows.map((row) => row.schemaId === 'relecture' && row.volet === 'legacy' && [row.questionId, row.elementIndex, row.elementTotal]))
      .toEqual([['T-001', 1, 2], ['T-001', 2, 2], ['T-002', 1, 2], ['T-002', 2, 2]]);

    const [first, second] = loaded.rows;
    expect(getFieldLockReason(first!, 'comportementCorrect')).toBeUndefined();
    expect(getFieldLockReason(second!, 'comportementCorrect')).toBe('Jugé sur la première ligne de la question');
    expect(clearRowValues(second!).comportementCorrect).toBe('NA');
    expect(parseExpectedElements(second!.expectedElements).filter((item) => item.selected))
      .toEqual([{ text: 'Présenter la carte', level: 'secondaire', selected: true }]);
  });

  it('reconnaît les intitulés quand la passe est absente', async () => {
    const buffer = await createSyntheticReviewWorkbookBuffer({ includePass: false });
    expect((await loadAnnotationWorkbook('sans_passe.xlsx', buffer)).schema.id).toBe('relecture');
  });

  it('compte les lignes avec motif manquant comme à compléter', async () => {
    const buffer = await createSyntheticReviewWorkbookBuffer();
    const { rows: [row] } = await loadAnnotationWorkbook('references_fictives.xlsx', buffer);
    const edited = {
      ...row!,
      values: {
        citationExacte: 'oui',
        elementSoutenu: 'partiel',
        applicable: 'oui',
        typeCorrect: 'non',
        comportementCorrect: 'oui',
        remarque: '  \n ',
      },
    };
    expect(getRowWarnings(edited)).toEqual(['Écrivez la raison en une phrase dans Remarque']);
    expect(getRowCompletionStatus(edited)).toBe('warning');
    edited.values.remarque = 'Le passage cité ne suffit que pour une partie.';
    expect(getRowWarnings(edited)).toEqual([]);
    expect(getRowCompletionStatus(edited)).toBe('complete');
  });

  it('modifie seulement les cellules éditées et respecte le classeur d’origine', async () => {
    const buffer = await createSyntheticReviewWorkbookBuffer();
    const loaded = await loadAnnotationWorkbook('references_fictives.xlsx', buffer);
    // Le contenu commençant par = est du texte littéral, jamais une formule.
    const remark = '=123\nSeconde ligne avec accents & guillemets « test ». ';
    const edited = loaded.rows.map((row, index) => {
      if (index === 0) return { ...row, values: { ...row.values, citationExacte: 'non', remarque: remark } };
      if (index === 1) return { ...row, values: { ...row.values, comportementCorrect: 'oui' } };
      return row;
    });
    const output = await exportAnnotationWorkbook(loaded, edited);
    const originalZip = await JSZip.loadAsync(buffer);
    const exportedZip = await JSZip.loadAsync(output);
    const changedPaths: string[] = [];
    expect(Object.keys(exportedZip.files).sort()).toEqual(Object.keys(originalZip.files).sort());
    for (const path of Object.keys(originalZip.files)) {
      const before = await originalZip.file(path)?.async('string');
      const after = await exportedZip.file(path)?.async('string');
      if (before !== after) changedPaths.push(path);
    }
    expect(changedPaths).toEqual(['xl/worksheets/sheet2.xml']);

    const before = new ExcelJS.Workbook();
    const after = new ExcelJS.Workbook();
    await before.xlsx.load(buffer);
    await after.xlsx.load(output.buffer as ArrayBuffer);
    const previousSheet = before.getWorksheet('Notation')!;
    const outputSheet = after.getWorksheet('Notation')!;
    for (let row = 1; row <= 5; row++) {
      for (let column = 1; column <= 21; column++) {
        const previousCell = previousSheet.getRow(row).getCell(column);
        const cell = outputSheet.getRow(row).getCell(column);
        const expected = row === 2 && column === 14 ? 'non' :
          row === 2 && column === 19 ? remark : previousCell.value;
        expect(cell.value).toEqual(expected);
        expect(cell.style).toEqual(previousCell.style);
        expect(cell.dataValidation).toEqual(previousCell.dataValidation);
      }
    }
    expect(outputSheet.getCell('S2').type).toBe(ExcelJS.ValueType.String);
    expect(after.getWorksheet('meta')?.state).toBe('hidden');
    expect(outputSheet.getTable('tblNotation')).toBeDefined();
  });
});
