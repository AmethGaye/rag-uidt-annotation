import { useId, type ReactNode } from 'react';
import type { AnnotationRow } from '../types/annotation';
import { ExpectedElementsList } from './ExpectedElementsList';
import { SafeMarkdown } from './SafeMarkdown';
import { ScoringPanel, type ScoringPanelProps } from './ScoringPanel';

interface AnnotationPaneProps {
  row: AnnotationRow;
  scoringProps: Omit<ScoringPanelProps, 'row' | 'children'>;
  navigation: ReactNode;
}

export function AnnotationPane({ row, scoringProps, navigation }: AnnotationPaneProps) {
  const questionTitleId = useId();
  const answerTitleId = useId();
  const behavior = row.expectedBehavior.trim();
  const evidence = row.pass2Evidence;
  const disagreement = row.disagreement;

  return (
    <section className="content-pane" aria-label="Contenu de la réponse à annoter">
      <div className="pinned-content" key={`pinned-${row.rowNumber}`}>
        <article className="panel-card" aria-labelledby={questionTitleId}>
          <div className="panel-card-header question-card-header">
            <div className="item-header-meta">
              <h2 className="panel-card-label" id={questionTitleId}>Question</h2>
              {row.questionId && <span className="badge">{row.questionId}</span>}
              {row.role && <span className="badge">Rôle : {row.role}</span>}
            </div>
            {behavior && <span className="badge badge-accent">Comportement attendu : {behavior}</span>}
          </div>
          <div className="pinned-text" role="group" aria-labelledby={questionTitleId} tabIndex={0}>
            <SafeMarkdown content={row.questionText} />
          </div>
        </article>
      </div>

      <div className="reference-panels" key={`reference-${row.rowNumber}`}>
        <article className="panel-card panel-card-llm" aria-labelledby={answerTitleId}>
          <div className="panel-card-header">
            <h2 className="panel-card-label" id={answerTitleId}>{disagreement ? 'Réponse notée' : 'Réponse à noter (venant de l’IA)'}</h2>
          </div>
          <SafeMarkdown content={row.llmAnswer} emptyPlaceholder="Réponse vide." />
        </article>

        {disagreement && (
          <article className="panel-card" aria-label="Désaccord">
            <div className="panel-card-header">
              <h2 className="panel-card-label">Désaccord sur {disagreement.field}</h2>
              {disagreement.code && <span className="badge">{disagreement.code}</span>}
            </div>
            <div className="item-header-meta">
              <span className="badge">Note de A : {disagreement.noteA || '—'}</span>
              <span className="badge">Note de B : {disagreement.noteB || '—'}</span>
            </div>
            <p>Résolution : {disagreement.resolution || '—'}</p>
          </article>
        )}

        {evidence ? (
          [
            { title: 'Marques → extraits', text: evidence.citationMap },
            { title: 'Extraits envoyés au modèle', text: evidence.excerpts },
          ].map(({ title, text }) => (
            <article className="panel-card" aria-label={title} key={title}>
              <div className="panel-card-header">
                <h2 className="panel-card-label">{title}</h2>
              </div>
              <div className="annotation-evidence">{text.trim() || 'Aucun contenu.'}</div>
            </article>
          ))
        ) : (
          <>
            <article className="panel-card" aria-label="Réponse de référence">
              <div className="panel-card-header">
                <h2 className="panel-card-label">Réponse de référence</h2>
              </div>
              <SafeMarkdown content={row.referenceAnswer} emptyPlaceholder="Aucune référence renseignée." />
              {row.context.trim() && (
                <div className="reference-context">
                  <h3 className="panel-card-label">Contexte</h3>
                  <SafeMarkdown content={row.context} />
                </div>
              )}
            </article>

            <article className="panel-card panel-card-expected" aria-label="Éléments attendus">
              <div className="panel-card-header">
                <h2 className="panel-card-label">Éléments attendus</h2>
                {row.expectedElementsCount !== null && (
                  <span className="badge badge-accent">Attendus : {row.expectedElementsCount}</span>
                )}
              </div>
              <ExpectedElementsList content={row.expectedElements} />
            </article>

            {row.missingCorpusPart.trim() && (
              <article
                className="panel-card"
                aria-label="Partie absente du corpus"
                style={{ borderColor: 'var(--warning-border)' }}
              >
                <div className="panel-card-header">
                  <h2 className="panel-card-label" style={{ color: 'var(--warning)' }}>Partie absente du corpus</h2>
                </div>
                <SafeMarkdown content={row.missingCorpusPart} />
              </article>
            )}
          </>
        )}
      </div>

      <aside className="scoring-pane" aria-label="Grille de notation">
        <ScoringPanel row={row} {...scoringProps} />
        {navigation}
      </aside>
    </section>
  );
}
