import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ElementReviewRow } from '../types/annotation';

export function ReviewCitation({ row }: { row: Pick<ElementReviewRow, 'quote' | 'quoteFound' | 'volet'> }) {
  const id = useId();
  const text = row.quote.trim();
  const isElements = row.volet === 'elements';
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const node = paragraph.current;
    if (!node || !isElements) return;
    const measure = () => {
      if (!node.clientWidth) return;
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      const clipped = node.scrollHeight > Math.ceil(3 * lineHeight);
      setOverflows(clipped);
      if (!clipped) setExpanded(false);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, isElements]);

  return (
    <section className="review-citation" aria-label="Citation">
      <div className="citation-heading">
        <h3 className="panel-card-label">Citation</h3>
        {overflows && (
          <button
            type="button"
            className="btn btn-sm citation-toggle"
            aria-controls={id}
            aria-expanded={expanded}
            aria-label={expanded ? 'Replier la citation' : 'Déplier la citation'}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? 'Replier' : 'Déplier'}
            {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        )}
      </div>
      {isElements && row.quoteFound === 'oui' && (
        <p className="citation-status" title="Présence vérifiée par le script ; le soutien de l'élément reste à juger">
          Texte retrouvé dans le document
        </p>
      )}
      {isElements && row.quoteFound === 'non' && <span className="badge badge-warning">Texte introuvable : à vérifier</span>}
      {text ? (
        <blockquote>
          <p id={id} ref={paragraph} className={isElements && !expanded ? 'review-excerpt is-collapsed' : 'review-excerpt'}>
            « {text} »
          </p>
        </blockquote>
      ) : <p className="empty-text">Aucune citation renseignée.</p>}
    </section>
  );
}
