import { useId, useState, type ReactNode } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import type { ReferenceReviewRow } from '../types/annotation';
import { ExpectedElementsList } from './ExpectedElementsList';
import { SafeMarkdown } from './SafeMarkdown';

const BEHAVIORS = new Map([
  ['repondre', 'Répondre'],
  ['clarifier', 'Demander une précision'],
  ['repondre_en_partie', 'Répondre en partie'],
  ['s_abstenir', 'S’abstenir'],
  ['signaler_conflit', 'Signaler un conflit'],
  ['dater', 'Dater l’information'],
  ['orienter', 'Orienter vers le bon service'],
]);

export function ReferenceReviewPane({ row, children }: { row: ReferenceReviewRow; children: ReactNode }) {
  const [copyMessage, setCopyMessage] = useState('');
  const questionTitleId = useId();
  const sourceTitleId = useId();
  const behaviors = row.expectedBehavior.split(',').map((code) => code.trim()).filter(Boolean);
  const link = row.link.trim();
  const elementType = row.elementType.trim().toLowerCase();

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(row.filePath);
      setCopyMessage('Chemin copié.');
    } catch {
      setCopyMessage('Copie indisponible. Sélectionnez le chemin pour le copier.');
    }
  };

  return (
    <section className="content-pane" aria-label="Contenu de la relecture">
      <div className="item-header-bar">
        <div className="item-header-meta">
          <span className="item-index">
            {row.questionId ? 'Question ' + row.questionId + ' — élément ' : 'Élément '}
            {row.elementIndex} sur {row.elementTotal}
          </span>
          {row.code && <span className="badge">{row.code}</span>}
        </div>
      </div>

      <div className="pinned-content">
        <article className="panel-card" aria-labelledby={questionTitleId}>
          <div className="panel-card-header">
            <h2 className="panel-card-label" id={questionTitleId}>Question</h2>
            {behaviors.length > 0 && (
              <span className="badge badge-accent">
                Comportement attendu :{' '}
                {behaviors.map((code) => BEHAVIORS.get(code) ?? code).join(', ')}
              </span>
            )}
          </div>
          <div className="pinned-text" role="group" aria-labelledby={questionTitleId} tabIndex={0}>
            <SafeMarkdown content={row.questionText} />
          </div>
        </article>

        <article className="panel-card panel-card-llm" aria-labelledby={sourceTitleId}>
          <div className="panel-card-header">
            <h2 className="panel-card-label" id={sourceTitleId}>Élément à vérifier</h2>
            {elementType && (
              <span className={elementType === 'critique' ? 'badge badge-danger' : 'badge badge-warning'}>
                {elementType}
              </span>
            )}
          </div>
          <div className="pinned-text review-source" role="group" aria-labelledby={sourceTitleId} tabIndex={0}>
            <SafeMarkdown content={row.element} />
            <h3 className="panel-card-label">Citation</h3>
            {row.quote.trim() ? <blockquote>« {row.quote.trim()} »</blockquote>
              : <p className="empty-text">Aucune citation renseignée.</p>}
            <dl className="review-source-details">
              {row.document && <div><dt>Document</dt><dd>{row.document}</dd></div>}
              {row.page && <div><dt>Page</dt><dd>{row.page}</dd></div>}
              {row.filePath && (
                <div>
                  <dt>Fichier</dt>
                  <dd><code>{row.filePath}</code></dd>
                  <dd>
                    <button type="button" className="btn btn-sm" onClick={() => void copyPath()}>
                      <Copy size={14} aria-hidden="true" /> Copier le chemin
                    </button>
                    {copyMessage && <p role="status">{copyMessage}</p>}
                  </dd>
                </div>
              )}
              {link && (
                <div>
                  <dt>Lien</dt>
                  <dd>
                    {/^https?:\/\//i.test(link)
                      ? <a href={link} target="_blank" rel="noopener noreferrer">Ouvrir le document <ExternalLink size={13} aria-hidden="true" /></a>
                      : link}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </article>
      </div>

      <div className="reference-panels">
        <article className="panel-card panel-card-expected" aria-label="Éléments attendus">
          <div className="panel-card-header"><h2 className="panel-card-label">Éléments attendus</h2></div>
          <ExpectedElementsList content={row.expectedElements} />
        </article>

        {row.missingCorpusPart.trim() && (
          <article className="panel-card" aria-label="Partie absente du corpus">
            <div className="panel-card-header"><h2 className="panel-card-label">Partie absente du corpus</h2></div>
            <SafeMarkdown content={row.missingCorpusPart} />
          </article>
        )}

        <article className="panel-card" aria-label="Réponse de référence">
          <div className="panel-card-header"><h2 className="panel-card-label">Réponse de référence</h2></div>
          <SafeMarkdown content={row.referenceAnswer} />
          {row.context.trim() && (
            <div className="reference-context">
              <h3 className="panel-card-label">Contexte</h3>
              <SafeMarkdown content={row.context} />
            </div>
          )}
        </article>
      </div>
      {children}
    </section>
  );
}
