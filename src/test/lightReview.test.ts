import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  clearRowValues, getFieldLockReason, getRequiredFieldCount, getRowCompletionStatus,
  getRowFilledCount, getRowWarnings,
} from '../lib/annotationSchema';
import { exportAnnotationWorkbook, loadAnnotationWorkbook } from '../lib/xlsxWorkbook';
import { restoreDraft, saveDraft, workbookDraftKey } from '../lib/workspaceDraft';
import type { AnnotationValues, ReviewSection } from '../types/annotation';
import { createLightReview } from './syntheticLightReview';

describe('Feuilles de relecture allégées', () => {
  it.each([true, false])('lit les validations et compte les choix modifiables du volet éléments (auteur : %s)', async (author) => {
    const buffer = await createLightReview('elements', { author, extraMeta: author, includeDocumentMetadata: author });
    const loaded = await loadAnnotationWorkbook('exemple.xlsx', buffer);
    expect(loaded.schema.id).toBe('relecture');
    expect(loaded.schema.volet).toBe('elements');
    expect(loaded.rows).toHaveLength(4);
    expect(loaded.fieldSpecs.map(({ key, options }) => [key, options])).toEqual([
      ['elementSoutenu', ['partiel', 'non', 'oui']], ['applicable', ['NA', 'non', 'oui']],
      ...(author ? [['citationExacte', ['non', 'oui']]] : []), ['remarque', undefined],
    ]);
    expect(loaded.rows.map((row) => row.schemaId === 'relecture' && row.volet === 'elements' &&
      [row.questionId, row.elementIndex, row.elementTotal])).toEqual([
      ['T-001', 1, 3], ['T-002', 2, null], ['T-001', 2, 3], ['T-001', 3, 3],
    ]);
    const found = loaded.rows[0]!;
    expect(found).toMatchObject(author
      ? { documentStatus: 'en_vigueur', publicationDate: '2026-09-05T00:00:00.000Z', applicationPeriod: '2026-2027', targetYear: '2027-2028' }
      : { documentStatus: '', publicationDate: '', applicationPeriod: '', targetYear: '' });
    const missing = loaded.rows[2]!;
    expect(getRequiredFieldCount(found)).toBe(2);
    expect(getRowFilledCount(found)).toBe(0);
    expect(getRequiredFieldCount(missing)).toBe(author ? 3 : 2);
    if (author) {
      expect(getFieldLockReason(found, 'citationExacte')).toBe('Vérifiée automatiquement');
      expect(clearRowValues(found).citationExacte).toBe('oui');
      expect(getFieldLockReason(missing, 'citationExacte')).toBeUndefined();
      expect(clearRowValues(missing).citationExacte).toBeNull();
    } else {
      expect(clearRowValues(found)).not.toHaveProperty('citationExacte');
    }
    for (const value of ['non', 'partiel']) {
      const edited = { ...found, values: { ...found.values, elementSoutenu: value, applicable: 'NA', remarque: '  ' } };
      expect(getRowFilledCount(edited)).toBe(2);
      expect(getRowWarnings(edited)).toEqual(['Écrivez la raison en une phrase dans Remarque']);
      expect(getRowCompletionStatus(edited)).toBe('warning');
      edited.values.remarque = 'La citation couvre seulement le premier point.';
      expect(getRowCompletionStatus(edited)).toBe('complete');
    }
  });

  it('lit les questions et demande une correction pour chacun des deux critères refusés', async () => {
    const loaded = await loadAnnotationWorkbook('questions.xlsx', await createLightReview('questions', { extraMeta: false }));
    expect(loaded.schema.volet).toBe('questions');
    expect(loaded.rows).toHaveLength(3);
    expect(loaded.fieldSpecs.map(({ kind, options }) => [kind, options])).toEqual([
      ['choice', ['non', 'oui']], ['choice', ['non', 'oui']], ['text', undefined], ['text', undefined],
    ]);
    const question = loaded.rows[0]!;
    expect(question).toMatchObject({ questionId: 'T-017', selectionReasons: ['signalée par le script'],
      caseType: 'Atelier fictif', anomaly: 'Le guide mentionne deux salles.' });
    expect(getRequiredFieldCount(question)).toBe(2);
    for (const key of ['comportementCorrect', 'statutsCorrects']) {
      const values = { comportementCorrect: 'oui', statutsCorrects: 'oui', correction: ' \n ', remarque: 'Une remarque.', [key]: 'non' };
      const edited = { ...question, values };
      expect(getRowWarnings(edited)).toEqual(['Indiquez la correction attendue']);
      expect(getRowCompletionStatus(edited)).toBe('warning');
      values.correction = 'Indiquer la salle bleue.';
      expect(getRowCompletionStatus(edited)).toBe('complete');
    }
  });

  it('isole les brouillons par fichier et ignore une modification locale d’une citation verrouillée', async () => {
    const original = await loadAnnotationWorkbook('a.xlsx', await createLightReview('elements'));
    const sameBytes = { ...original, fileName: 'b.xlsx' };
    const key = await workbookDraftKey(original);
    const otherKey = await workbookDraftKey(sameBytes);
    expect(otherKey).not.toBe(key);
    const rows = original.rows.map((row) => ({ ...row, values: { ...row.values, citationExacte: 'non', remarque: 'Note A' } }));
    saveDraft(key, original, rows, 2, null);
    try {
      expect(restoreDraft(key, original).rows[0]?.values).toMatchObject({ citationExacte: 'oui', remarque: 'Note A' });
      expect(restoreDraft(otherKey, sameBytes).rows[0]?.values.remarque).toBeNull();
    } finally {
      localStorage.removeItem(key);
    }
  });

  const cases: { volet: ReviewSection; author: boolean }[] = [
    { volet: 'elements', author: true }, { volet: 'elements', author: false }, { volet: 'questions', author: true },
  ];
  it.each(cases)('préserve le classeur exporté ($volet, auteur : $author)', async ({ volet, author }) => {
    const buffer = await createLightReview(volet, { author });
    const loaded = await loadAnnotationWorkbook('aller-retour.xlsx', buffer);
    const text = '=1+1\n Écriture & espaces conservés. ';
    const edits: AnnotationValues = volet === 'questions'
      ? { comportementCorrect: 'non', correction: text, remarque: 'Revoir le guide.' }
      : { elementSoutenu: 'partiel', citationExacte: 'non', remarque: text };
    const rows = loaded.rows.map((row, index) => {
      if (index === 0) return { ...row, values: { ...row.values, ...edits } };
      if (index === 2 && volet === 'elements') return { ...row, values: { ...row.values, citationExacte: 'non' } };
      return row;
    });
    const output = await exportAnnotationWorkbook(loaded, rows);
    const exported = new Uint8Array(output).buffer;
    const beforeZip = await JSZip.loadAsync(buffer);
    const afterZip = await JSZip.loadAsync(exported);
    expect(Object.keys(afterZip.files).sort()).toEqual(Object.keys(beforeZip.files).sort());
    for (const path of Object.keys(beforeZip.files)) {
      if (path !== 'xl/worksheets/sheet1.xml') {
        expect(await afterZip.file(path)?.async('string')).toBe(await beforeZip.file(path)?.async('string'));
      }
    }
    const before = new ExcelJS.Workbook();
    const after = new ExcelJS.Workbook();
    await before.xlsx.load(buffer);
    await after.xlsx.load(exported);
    const original = before.getWorksheet('Notation')!;
    const sheet = after.getWorksheet('Notation')!;
    expect(after.getWorksheet('meta')?.state).toBe('hidden');
    expect(sheet.getTable('tblNotation')).toBeDefined();
    expect(sheet.columnCount).toBe(original.columnCount);
    expect(sheet.rowCount).toBe(original.rowCount);
    for (let col = 1; col <= original.columnCount; col++) {
      const header = original.getCell(1, col).text;
      for (let row = 1; row <= original.rowCount; row++) {
        const prev = original.getCell(row, col);
        const cell = sheet.getCell(row, col);
        let expected = prev.value;
        if (row === 2 && header === 'Élément soutenu par la citation') expected = 'partiel';
        if (row === 2 && header === 'Comportement attendu correct') expected = 'non';
        if (row === 2 && header === 'Remarque') expected = edits.remarque!;
        if (row === 2 && header === 'Correction proposée') expected = text;
        if (row === 4 && header === 'Citation exacte') expected = 'non';
        expect(cell.value, cell.address).toEqual(expected);
        expect(cell.style).toEqual(prev.style);
        expect(cell.dataValidation).toEqual(prev.dataValidation);
      }
    }
    const reopened = await loadAnnotationWorkbook(loaded.fileName, exported);
    expect(reopened.schema.volet).toBe(volet);
    expect(reopened.rows[0]?.values.remarque).toBe(edits.remarque);
    if (volet === 'questions') expect(reopened.rows[0]?.values.correction).toBe(text);
  });
});
