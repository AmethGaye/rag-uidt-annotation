import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ElementReviewRow } from '../types/annotation';

function Excerpt({ label, text, lines }: { label: string; text: string; lines: 2 | 3 }) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const node = paragraph.current;
    if (!node) return;
    const measure = () => {
      if (!node.clientWidth) return;
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      const clipped = node.scrollHeight > Math.ceil(lines * lineHeight);
      setOverflows(clipped);
      if (!clipped) setExpanded(false);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, lines]);

  return (
    <div>
      <div className="excerpt-heading">
        <span>{label}</span>
        {overflows && (
          <button type="button" className="icon-btn" aria-controls={id} aria-expanded={expanded}
            aria-label={`${expanded ? 'Replier' : 'Déplier'} — ${label}`} onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        )}
      </div>
      <p id={id} ref={paragraph} className="review-excerpt" style={{ WebkitLineClamp: expanded ? 'unset' : lines }}>
        {text.trim() || 'Non renseigné'}
      </p>
    </div>
  );
}

export function ReviewReminder({ row }: { row: Pick<ElementReviewRow, 'element' | 'quote'> }) {
  return (
    <section className="review-reminder" aria-label="Rappel de l’élément et de la citation">
      <Excerpt label="Élément à vérifier" text={row.element} lines={2} />
      <Excerpt label="Citation" text={row.quote} lines={3} />
    </section>
  );
}
