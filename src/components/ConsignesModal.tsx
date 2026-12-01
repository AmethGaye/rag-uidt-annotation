import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { WorkbookGuidelines } from '../types/annotation';

interface ConsignesModalProps {
  guidelines: WorkbookGuidelines;
  onClose: () => void;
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

          {guidelines.criteria.length > 0 ? (
            <table className="criteria-table">
              <thead>
                <tr>
                  <th>Critère</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {guidelines.criteria.map((item, idx) => (
                  <tr key={`${item.criterion}-${idx}`}>
                    <td className="criteria-name">{item.criterion}</td>
                    <td className="criteria-desc">{item.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty-text">Aucune table de critères trouvée dans la feuille « Consignes ».</p>
          )}
        </div>
      </div>
    </div>
  );
}
