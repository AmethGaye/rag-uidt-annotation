import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { GuidelineRow, WorkbookGuidelines } from '../types/annotation';

interface ConsignesModalProps {
  guidelines: WorkbookGuidelines;
  onClose: () => void;
}

function GuidelinesTable({ label, headings, rows }: { label: string; headings: GuidelineRow; rows: GuidelineRow[] }) {
  return (
    <table className="criteria-table" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">{headings[0]}</th>
          <th scope="col">{headings[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, description], index) => (
          <tr key={index}>
            <th scope="row" className="criteria-name">{name}</th>
            <td className="criteria-desc">{description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ConsignesModal({ guidelines, onClose }: ConsignesModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consignes-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="consignes-modal-title">
            Consignes et barème {guidelines.title ? `— ${guidelines.title}` : ''}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Fermer les consignes"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          {guidelines.intro && (
            <div className="consignes-intro">{guidelines.intro}</div>
          )}

          {guidelines.definitions && (
            <GuidelinesTable label={guidelines.definitions.headings[0]} {...guidelines.definitions} />
          )}
          {guidelines.criteria.length > 0 ? (
            <GuidelinesTable
              label="Critères de notation"
              headings={['Critère', 'Description']}
              rows={guidelines.criteria.map(({ criterion, description }) => [criterion, description])}
            />
          ) : (
            <p className="empty-text">Aucune table de critères trouvée dans la feuille « Consignes ».</p>
          )}
        </div>
      </div>
    </div>
  );
}
