import { useMemo, useState } from 'react';
import {
  getRequiredFieldCount,
  getRowCompletionStatus,
  getRowFilledCount,
} from '../lib/annotationSchema';
import type { WorkbookRow } from '../types/annotation';
import { readLocal, writeLocal } from '../lib/workspaceDraft';

type FilterMode = 'all' | 'todo' | 'done';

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

  const counts = useMemo(() => {
    let complete = 0;
    for (const row of rows) {
      if (getRowCompletionStatus(row) === 'complete') {
        complete++;
      }
    }
    return {
      all: rows.length,
      done: complete,
      todo: rows.length - complete,
    };
  }, [rows]);

  const visibleEntries = useMemo(() => {
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        const status = getRowCompletionStatus(row);
        if (filter === 'done') return status === 'complete';
        if (filter === 'todo') return status !== 'complete';
        return true;
      });
  }, [rows, filter]);

  return (
    <aside className="sidebar" aria-label={rows[0]?.schemaId === 'relecture' ? "Liste des éléments" : "Liste des réponses"}>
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
                  {(row.schemaId === 'relecture' ? row.element : row.questionText) || 'Question sans texte'}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
