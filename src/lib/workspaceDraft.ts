import { getFieldLockReason } from './annotationSchema';
import type { AnnotationValues, LoadedWorkbook, WorkbookRow } from '../types/annotation';

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // La session reste utilisable si le stockage est bloqué ou plein.
  }
}

export async function workbookDraftKey(workbook: LoadedWorkbook): Promise<string> {
  const bytes = new Uint8Array(workbook.rawBuffer);
  let fingerprint: string;
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', workbook.rawBuffer);
    fingerprint = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } else {
    // Identifiant local pour les contextes où Web Crypto est indisponible.
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    fingerprint = bytes.length + '-' + (hash >>> 0).toString(16);
  }
  return 'uidt-annotation-draft:' + workbook.schema.id + ':' + fingerprint;
}

interface Draft {
  index: number;
  edits: Record<number, AnnotationValues>;
}

export function restoreDraft(key: string, workbook: LoadedWorkbook): { index: number | null; rows: WorkbookRow[] } {
  const raw = readLocal(key);
  if (!raw) return { index: null, rows: workbook.rows };

  try {
    const draft = JSON.parse(raw) as Partial<Draft>;
    const rows = workbook.rows.map((row) => {
      const saved = draft.edits?.[row.rowNumber];
      if (!saved) return row;
      const values = { ...row.values };
      for (const spec of workbook.fieldSpecs) {
        if (getFieldLockReason(row, spec.key)) continue;
        const value = saved[spec.key];
        if (value === null ||
          (spec.kind === 'text' && typeof value === 'string') ||
          (spec.kind === 'choice' && typeof value === 'string' && spec.options?.includes(value)) ||
          (spec.kind === 'integer' && typeof value === 'number' && Number.isInteger(value) && value >= (spec.min ?? 0))) {
          values[spec.key] = value;
        }
      }
      return { ...row, values };
    });
    const index = draft.index;
    return { index: typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < rows.length ? index : null, rows };
  } catch {
    return { index: null, rows: workbook.rows };
  }
}

export function saveDraft(key: string, source: LoadedWorkbook, rows: WorkbookRow[], index: number): void {
  const edits: Draft['edits'] = {};
  rows.forEach((row, position) => {
    const original = source.rows[position]?.initialValues;
    if (!original) return;
    const changed = Object.entries(row.values).filter(([field, value]) => value !== original[field]);
    if (changed.length > 0) edits[row.rowNumber] = Object.fromEntries(changed);
  });
  writeLocal(key, JSON.stringify({ index, edits } satisfies Draft));
}
