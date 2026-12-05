import { useMemo } from 'react';
import { parseExpectedElements } from '../lib/expectedElements';
import { SafeMarkdown } from './SafeMarkdown';

interface ExpectedElementsListProps {
  content: string;
}

export function ExpectedElementsList({ content }: ExpectedElementsListProps) {
  const items = useMemo(() => parseExpectedElements(content), [content]);

  if (items.length === 0) {
    return <span className="empty-text">Aucun élément attendu listé.</span>;
  }

  return (
    <ul className="expected-list" aria-label="Liste des éléments attendus">
      {items.map((item, idx) => {
        const levelClass = item.level ? `is-${item.level}` : 'is-neutral';

        return (
          <li
            key={idx}
            className={`expected-item ${levelClass}${item.selected ? ' is-current-element' : ''}`}
            aria-current={item.selected}
          >
            <span className="expected-item-dot" aria-hidden="true" />
            <div className="expected-item-text">
              <SafeMarkdown content={item.text} />
            </div>
            {item.level && (
              <span className={`expected-badge expected-badge-${item.level}`}>
                {item.level}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
