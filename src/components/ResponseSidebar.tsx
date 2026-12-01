import { useMemo, useState } from 'react';
import {
  ALL_ANNOTATION_KEYS,
  getRowCompletionStatus,
  getRowFilledCount,
} from '../lib/annotationSchema';
import type { AnnotationRow } from '../types/annotation';

type FilterMode = 'all' | 'todo' | 'done';

interface ResponseSidebarProps {
  rows: AnnotationRow[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

export function ResponseSidebar({
  rows,
  selectedIndex,
  onSelect,
}: ResponseSidebarProps) {
  const [filter, setFilter] = useState<FilterMode>('all');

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
    <aside className="sidebar" aria-label="Liste des réponses">
      <div className="sidebar-filters" role="tablist" aria-label="Filtrer les réponses">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={`filter-tab ${filter === 'all' ? 'is-active' : ''}`}
          onClick={() => setFilter('all')}
        >
          Toutes ({counts.all})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'todo'}
          className={`filter-tab ${filter === 'todo' ? 'is-active' : ''}`}
          onClick={() => setFilter('todo')}
        >
          À faire ({counts.todo})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'done'}
          className={`filter-tab ${filter === 'done' ? 'is-active' : ''}`}
          onClick={() => setFilter('done')}
        >
          Faites ({counts.done})
        </button>
      </div>

      <div className="sidebar-list">
        {visibleEntries.length === 0 ? (
          <p className="empty-text" style={{ padding: '12px' }}>
            Aucune réponse dans cette vue.
          </p>
        ) : (
          visibleEntries.map(({ row, index }) => {
            const status = getRowCompletionStatus(row);
            const filled = getRowFilledCount(row.values);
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
                      <span className="badge">{row.questionId}</span>
                    )}
                    {row.role && <span className="badge">{row.role}</span>}
                  </span>
                  <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                    {filled}/{ALL_ANNOTATION_KEYS.length}
                  </span>
                </div>
                <span className="sidebar-item-preview">
                  {row.questionText || 'Question sans texte'}
                </span>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
