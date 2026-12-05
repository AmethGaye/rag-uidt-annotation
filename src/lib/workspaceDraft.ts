import { getFieldLockReason } from './annotationSchema';
import type { AnnotationValues, LoadedWorkbook, WorkbookRow } from '../types/annotation';

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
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
  const key = 'uidt-annotation-draft:' + workbook.schema.id + ':' + fingerprint;
  return workbook.schema.volet ? key + ':' + encodeURIComponent(workbook.fileName) : key;
}

interface Draft {
  index: number;
  edits: Record<number, AnnotationValues>;
  exportedEdits?: Record<number, AnnotationValues>;
  lastExportedAt?: string | null;
}

export function restoreDraft(key: string, workbook: LoadedWorkbook) {
  const raw = readLocal(key);
  const original = { index: null, rows: workbook.rows, lastExportedAt: null };
  if (!raw) return original;

  try {
    const draft = JSON.parse(raw) as Partial<Draft>;
    const applyEdits = (row: WorkbookRow, saved: AnnotationValues | undefined) => {
      if (!saved) return row.initialValues;
      const values = { ...row.initialValues };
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
      return values;
    };
    const rows = workbook.rows.map((row) => ({
      ...row,
      values: applyEdits(row, draft.edits?.[row.rowNumber]),
      initialValues: applyEdits(row, draft.exportedEdits?.[row.rowNumber]),
    }));
    const index = draft.index;
    return {
      index: typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < rows.length ? index : null,
      rows,
      lastExportedAt: typeof draft.lastExportedAt === 'string' ? draft.lastExportedAt : null,
    };
  } catch {
    return original;
  }
}

export function saveDraft(
  key: string,
  source: LoadedWorkbook,
  rows: WorkbookRow[],
  index: number,
  lastExportedAt: string | null,
): boolean {
  const collectEdits = (property: 'values' | 'initialValues'): Draft['edits'] => {
    const edits: Draft['edits'] = {};
    rows.forEach((row, position) => {
      const original = source.rows[position]?.initialValues;
      if (!original) return;
      const changed = Object.entries(row[property]).filter(([field, value]) => value !== original[field]);
      if (changed.length > 0) edits[row.rowNumber] = Object.fromEntries(changed);
    });
    return edits;
  };
  return writeLocal(key, JSON.stringify({
    index,
    edits: collectEdits('values'),
    exportedEdits: collectEdits('initialValues'),
    lastExportedAt,
  } satisfies Draft));
}
