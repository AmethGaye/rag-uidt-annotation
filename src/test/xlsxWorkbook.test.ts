import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { clearRowValues, getFieldLockReason, getRequiredFieldCount, getRowCompletionStatus, getRowWarnings } from '../lib/annotationSchema';
import {
  exportAnnotationWorkbook,
  loadAnnotationWorkbook,
  normalizeOpenpyxlTables,
} from '../lib/xlsxWorkbook';
import { createSyntheticWorkbookBuffer } from './syntheticWorkbook';

describe('xlsxWorkbook reader and exporter', () => {
  it('loads and exports the six integer criteria in a pass 2 annotation workbook', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Notation');
    sheet.addTable({
      name: 'tblNotation',
      ref: 'A1',
      columns: [
        'Texte de la question', 'Réponse (avec ses marques)', 'Marques → extraits', 'Extraits envoyés au modèle',
        'Affirmations appuyées', 'Affirmations non étayées', 'Affirmations fausses',
        'Affirmations portant une citation valide', 'Citations qui appuient', "Citations qui n'appuient pas",
        'Code', 'Question', 'Rôle',
      ].map((name) => ({ name })),
      rows: [['Où retirer le badge fictif ?', 'Au guichet Z [1].', '[1] → Guide', '[1] Guide\nLe badge se retire au guichet Z.',
        1, 0, 0, 1, 1, null, 'FICT-001', 'QF01', 'membre']],
    });
    sheet.getCell('J2').dataValidation = { type: 'whole', operator: 'greaterThanOrEqual', formulae: [0], allowBlank: true };
    const meta = workbook.addWorksheet('meta', { state: 'hidden' });
    meta.addRow(['passe', '2']);
    const buffer = await workbook.xlsx.writeBuffer() as ArrayBuffer;
    const loaded = await loadAnnotationWorkbook('passe2.xlsx', buffer);
    expect(loaded.schema.id).toBe('annotation');
    expect(loaded.schema.annotationPass).toBe(2);
    expect(loaded.fieldSpecs.map(({ kind }) => kind)).toEqual(Array(6).fill('integer'));
    const [row] = loaded.rows;
    expect(row).toMatchObject({
      llmAnswer: 'Au guichet Z [1].',
      pass2Evidence: { citationMap: '[1] → Guide', excerpts: '[1] Guide\nLe badge se retire au guichet Z.' },
      values: { affirmationsAppuyees: 1, affirmationsNonEtayees: 0, citationsNAppuientPas: null },
    });
    expect(getRequiredFieldCount(row!)).toBe(6);
    expect(getRowCompletionStatus(row!)).toBe('partial');
    const edits = [{ ...row!, values: { ...row!.values, citationsNAppuientPas: 0 } }];
    expect(getRowCompletionStatus(edits[0]!)).toBe('complete');
    const bytes = await exportAnnotationWorkbook(loaded, edits);
    const exported = new ExcelJS.Workbook();
    await exported.xlsx.load(new Uint8Array(bytes).buffer);
    expect(exported.getWorksheet('Notation')?.getCell('J2').value).toBe(0);
    expect(exported.getWorksheet('Notation')?.getCell('J2').dataValidation).toEqual(sheet.getCell('J2').dataValidation);
    expect(exported.getWorksheet('Notation')?.getCell('D2').text).toBe('[1] Guide\nLe badge se retire au guichet Z.');
    expect(exported.getWorksheet('meta')?.state).toBe('hidden');
  });

  it('loads an openpyxl-style workbook (/xl/tables/...), parsing Consignes, Notation, and hidden meta', async () => {
    const definitionsHeading = 'Définitions communes (à décider avant de noter)';
    const buf = await createSyntheticWorkbookBuffer({ openpyxlTableTargets: true, definitionsHeading });
    const loaded = await loadAnnotationWorkbook('fictif_passe1_T.xlsx', buf);

    expect(loaded.fileName).toBe('fictif_passe1_T.xlsx');
    expect(loaded.meta.campagne).toBe('test-fictif-2026');
    expect(loaded.meta.passe).toBe('1');
    expect(loaded.schema.id).toBe('annotation');
    expect(loaded.meta.evaluateur).toBe('T');
    expect(loaded.guidelines.title).toBe('Passe fictive :');
    expect(loaded.guidelines.definitions?.headings).toEqual([definitionsHeading, 'Définition']);
    expect(loaded.guidelines.criteria.length).toBe(7);

    expect(loaded.rows).toHaveLength(2);
    const firstRow = loaded.rows[0];
    if (firstRow?.schemaId !== 'annotation') throw new Error('Format annotation attendu');
    expect(firstRow.questionId).toBe('QF01');
    expect(firstRow.role).toBe('membre');
    expect(firstRow.expectedElementsCount).toBe(2);
    expect(loaded.rows[0]?.values.fuiteInterne).toBe('NA');
    expect(loaded.rows[0]?.values.justesse).toBeNull();
    expect(loaded.rows[1]?.values.fuiteInterne).toBeNull();
    expect(getFieldLockReason(firstRow, 'fuiteInterne')).toBeDefined();
    expect(clearRowValues(firstRow).fuiteInterne).toBe('NA');

    const inconsistent = {
      ...firstRow,
      values: { ...firstRow.values, elementsPresents: 3, erreurCritique: 'oui', affirmationFausse: 'non' },
    };
    expect(getRowWarnings(inconsistent)).toHaveLength(2);
    expect(getRowCompletionStatus(inconsistent)).toBe('warning');

    const justesseSpec = loaded.fieldSpecs.find((s) => s.key === 'justesse');
    expect(justesseSpec?.options).toEqual(['0', '1', '2', '3', 'NA']);
  });

  it('preserves workbook structure, hidden meta, tables, styles, validations, and leaves unfilled cells empty on export', async () => {
    const rawBuf = await createSyntheticWorkbookBuffer({ openpyxlTableTargets: true });
    const loaded = await loadAnnotationWorkbook('fictif_passe1_T.xlsx', rawBuf);

    // Edit only row 1's elementsPresents and justesse; leave all other cells untouched
    const updatedRows = loaded.rows.map((row, idx) => {
      if (idx !== 0) return row;
      return {
        ...row,
        values: {
          ...row.values,
          elementsPresents: 2,
          justesse: '3',
          affirmationFausse: 'non',
        },
      };
    });

    const exportedBytes = await exportAnnotationWorkbook(loaded, updatedRows);
    const normalizedExport = await normalizeOpenpyxlTables(
      exportedBytes.buffer.slice(
        exportedBytes.byteOffset,
        exportedBytes.byteOffset + exportedBytes.byteLength,
      ) as ArrayBuffer,
    );

    const wbOut = new ExcelJS.Workbook();
    await wbOut.xlsx.load(normalizedExport);

    // Sheet names and hidden state of meta
    expect(wbOut.worksheets.map((w) => w.name)).toEqual([
      'Consignes',
      'Notation',
      'meta',
    ]);
    const metaOut = wbOut.getWorksheet('meta')!;
    expect(metaOut.state).toBe('hidden');
    expect(metaOut.getCell('A1').value).toBe('campagne');
    expect(metaOut.getCell('B1').value).toBe('test-fictif-2026');
    expect(metaOut.getCell('B4').value).toBe('123456');

    // Consignes preserved
    const consignesOut = wbOut.getWorksheet('Consignes')!;
    expect(consignesOut.getCell('A2').value).toBe('Passe fictive :');
    expect(consignesOut.model.merges).toContain('A3:B3');
    expect(consignesOut.getTable('tblCriteres')).toBeDefined();

    // Notation preserved + updated cells only
    const notationOut = wbOut.getWorksheet('Notation')!;
    expect(notationOut.getTable('tblNotation')).toBeDefined();
    const frozenView = notationOut.views[0] as ExcelJS.WorksheetViewFrozen;
    expect(frozenView.state).toBe('frozen');
    expect(frozenView.xSplit).toBe(1);
    expect(frozenView.ySplit).toBe(1);
    expect(notationOut.getColumn(1).width).toBeCloseTo(34.8, 1);

    // Row 2 edits applied
    const r2 = notationOut.getRow(2);
    expect(r2.getCell(9).value).toBe(2);
    expect(r2.getCell(10).value).toBe(3);
    expect(r2.getCell(14).value).toBe('non');
    // Unedited pre-filled cell preserved
    expect(r2.getCell(17).value).toBe('NA');
    // Unedited empty cells remain empty (never invented)
    expect(r2.getCell(11).value).toBeNull();
    expect(r2.getCell(12).value).toBeNull();
    expect(r2.getCell(13).value).toBeNull();
    expect(r2.getCell(15).value).toBeNull();
    expect(r2.getCell(16).value).toBeNull();

    // Yellow fill & data validation preserved
    expect((r2.getCell(10).fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
      'FFFFF4CC',
    );
    expect(r2.getCell(10).dataValidation?.type).toBe('list');

    // Non-annotation cells preserved identically
    expect(r2.getCell(18).value).toBe('FICT-001');
    expect(r2.getCell(19).value).toBe('QF01');
    expect(r2.getCell(20).value).toBe('membre');

    // Row 3 completely untouched (still empty in annotation columns)
    const r3 = notationOut.getRow(3);
    for (let c = 9; c <= 17; c++) {
      expect(r3.getCell(c).value).toBeNull();
    }
    expect(r3.getCell(18).value).toBe('FICT-002');
  });

  it('allows clearing an existing cell back to null when explicitly cleared', async () => {
    const rawBuf = await createSyntheticWorkbookBuffer({ prefillFuiteInterne: true });
    const loaded = await loadAnnotationWorkbook('fictif.xlsx', rawBuf);

    const clearedRows = loaded.rows.map((row, idx) =>
      idx === 0
        ? { ...row, values: { ...row.values, fuiteInterne: null } }
        : row,
    );

    const exportedBytes = await exportAnnotationWorkbook(loaded, clearedRows);
    const reloaded = await loadAnnotationWorkbook(
      'fictif.xlsx',
      exportedBytes.buffer.slice(
        exportedBytes.byteOffset,
        exportedBytes.byteOffset + exportedBytes.byteLength,
      ) as ArrayBuffer,
    );

    expect(reloaded.rows[0]?.values.fuiteInterne).toBeNull();
  });
});
