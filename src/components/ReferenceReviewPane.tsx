import { useState, type ReactNode } from 'react';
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
    <section className="review-pane" aria-label="Contenu de la relecture">
      <div className="item-header-bar">
        <span className="item-index">
          {row.questionId ? 'Question ' + row.questionId + ' — élément ' : 'Élément '}
          {row.elementIndex} sur {row.elementTotal}
        </span>
        {row.code && <span className="badge">{row.code}</span>}
      </div>

      <div className="review-columns">
        <div className="review-reference">
          <article className="panel-card" aria-label="Question">
            <h2 className="panel-card-label">Question</h2>
            <SafeMarkdown content={row.questionText} />
            {behaviors.length > 0 && (
              <p className="review-behavior">
                <strong>Comportement attendu</strong><br />
                {behaviors.map((code) => BEHAVIORS.get(code) ?? code).join(', ')}
              </p>
            )}
          </article>

          <article className="panel-card" aria-label="Réponse de référence">
            <h2 className="panel-card-label">Réponse de référence</h2>
            <SafeMarkdown content={row.referenceAnswer} />
          </article>

          <article className="panel-card panel-card-expected" aria-label="Éléments attendus">
            <div className="panel-card-header"><h2 className="panel-card-label">Éléments attendus</h2></div>
            <ExpectedElementsList content={row.expectedElements} />
          </article>

          {row.missingCorpusPart.trim() && (
            <article className="panel-card" aria-label="Partie absente du corpus">
              <h2 className="panel-card-label">Partie absente du corpus</h2>
              <SafeMarkdown content={row.missingCorpusPart} />
            </article>
          )}

          {row.context.trim() && (
            <article className="panel-card" aria-label="Contexte">
              <h2 className="panel-card-label">Contexte</h2>
              <SafeMarkdown content={row.context} />
            </article>
          )}
        </div>

        <article className="panel-card panel-card-llm review-source" aria-label="Élément à vérifier">
          <div className="panel-card-header">
            <h2 className="panel-card-label">Élément à vérifier</h2>
            {elementType && (
              <span className={elementType === 'critique' ? 'badge badge-danger' : 'badge badge-warning'}>
                {elementType}
              </span>
            )}
          </div>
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
        </article>
      </div>
      {children}
    </section>
  );
}
