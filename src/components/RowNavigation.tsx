import { ChevronLeft, ChevronRight } from 'lucide-react';

interface RowNavigationProps {
  canGoPrev: boolean;
  canGoNext: boolean;
  hasNextIncomplete: boolean;
  onPrev: () => void;
  onNext: () => void;
  onNextIncomplete: () => void;
}

export function RowNavigation({
  canGoPrev, canGoNext, hasNextIncomplete, onPrev, onNext, onNextIncomplete,
}: RowNavigationProps) {
  return (
    <nav className="scoring-footer" aria-label="Navigation entre les lignes">
      <button
        type="button"
        className="btn btn-sm"
        onClick={onPrev}
        disabled={!canGoPrev}
      >
        <ChevronLeft size={14} /> Précédente
      </button>

      {hasNextIncomplete && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={onNextIncomplete}
          title="Aller à la prochaine ligne incomplète"
        >
          Prochaine à faire
        </button>
      )}

      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={onNext}
        disabled={!canGoNext}
      >
        Suivante <ChevronRight size={14} />
      </button>
    </nav>
  );
}
