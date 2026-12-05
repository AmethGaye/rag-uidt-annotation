import { useMemo, useState } from 'react';
import {
  getRequiredFieldCount,
  getRowCompletionStatus,
  getRowFilledCount,
} from '../lib/annotationSchema';
import type { WorkbookRow } from '../types/annotation';
import { readLocal, writeLocal } from '../lib/workspaceDraft';

type FilterMode = 'all' | 'todo' | 'done';

function matchesStatus(row: WorkbookRow, filter: FilterMode) {
  if (filter === 'all') return true;
  return (getRowCompletionStatus(row) === 'complete') === (filter === 'done');
}

function matchesReason(row: WorkbookRow, reason: string) {
  return !reason || (row.schemaId === 'relecture' && row.volet === 'questions' && row.selectionReasons.includes(reason));
}

interface ResponseSidebarProps {
  draftKey: string;
  rows: WorkbookRow[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

export function ResponseSidebar({
  draftKey,
  rows,
  selectedIndex,
  onSelect,
}: ResponseSidebarProps) {
  const filterKey = draftKey + ':filter';
  const [filter, setFilter] = useState<FilterMode>(() => {
    const stored = readLocal(filterKey);
    return stored === 'todo' || stored === 'done' ? stored : 'all';
  });
  const selectFilter = (next: FilterMode) => {
    setFilter(next);
    writeLocal(filterKey, next);
  };
  const reasonKey = draftKey + ':selection-reason';
  const [reason, setReason] = useState(() => readLocal(reasonKey) ?? '');
  const reasons = useMemo(() => [...new Set(rows.flatMap((row) =>
    row.schemaId === 'relecture' && row.volet === 'questions' ? row.selectionReasons : [],
  ))], [rows]);
  const selectReason = (next: string) => {
    setReason(next);
    writeLocal(reasonKey, next);
    const current = rows[selectedIndex];
    if (current && matchesReason(current, next) && matchesStatus(current, filter)) return;
    const first = rows.findIndex((row) => matchesReason(row, next) && matchesStatus(row, filter));
    if (first >= 0) onSelect(first);
  };

  const scopedEntries = useMemo(() => rows.map((row, index) => ({ row, index }))
    .filter(({ row }) => matchesReason(row, reason)), [rows, reason]);
  const done = useMemo(() => scopedEntries.filter(({ row }) => matchesStatus(row, 'done')).length, [scopedEntries]);
  const counts = { all: scopedEntries.length, done, todo: scopedEntries.length - done };
  const visibleEntries = useMemo(() => scopedEntries.filter(({ row }) => matchesStatus(row, filter)), [scopedEntries, filter]);
  const firstRow = rows[0];
  const isQuestionReview = firstRow?.schemaId === 'relecture' && firstRow.volet === 'questions';

  return (
    <aside className="sidebar" aria-label={isQuestionReview ? 'Liste des questions' : firstRow?.schemaId === 'relecture' ? 'Liste des éléments' : 'Liste des réponses'}>
      {isQuestionReview && (
        <label className="reason-filter">
          Motif de sélection
          <select value={reason} onChange={(event) => selectReason(event.target.value)}>
            <option value="">Tous les motifs</option>
            {reasons.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      )}
      <div className="sidebar-filters" role="tablist" aria-label="Filtrer les réponses">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={`filter-tab ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => selectFilter('all')}
        >
          Toutes ({counts.all})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'todo'}
          className={`filter-tab ${filter === 'todo' ? 'is-active' : ''}`}
          onClick={() => selectFilter('todo')}
        >
          À faire ({counts.todo})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'done'}
          className={`filter-tab ${filter === 'done' ? 'is-active' : ''}`}
          onClick={() => selectFilter('done')}
        >
          Faites ({counts.done})
        </button>
      </div>

      <div className="sidebar-list">
        {visibleEntries.length === 0 ? (
          <p className="empty-text" style={{ padding: '12px' }}>
            Aucune ligne dans cette vue.
          </p>
        ) : (
          visibleEntries.map(({ row, index }) => {
            const status = getRowCompletionStatus(row);
            const filled = getRowFilledCount(row);
            const isSelected = index === selectedIndex;

            return (
              <button
                key={row.rowNumber}
                type="button"
                className={`sidebar-item ${isSelected ? 'is-selected' : ''}`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => onSelect(index)}
              >
                <div className="sidebar-item-top">
                  <span className="sidebar-item-tags">
                    <span className={`status-dot ${status}`} aria-hidden="true" />
                    <span>#{index + 1}</span>
                    {row.questionId && (
                      <span className="badge sidebar-question-id">{row.questionId}</span>
                    )}
                    {row.schemaId === 'annotation' && row.role && <span className="badge">{row.role}</span>}
                  </span>
                  <span className="sidebar-item-count">
                    {filled}/{getRequiredFieldCount(row)}
                  </span>
                </div>
                <span className="sidebar-item-preview">
                  {(row.schemaId === 'relecture' && row.volet !== 'questions' ? row.element : row.questionText) || 'Question sans texte'}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
