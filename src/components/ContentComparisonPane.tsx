import type { AnnotationRow } from '../types/annotation';
import { ExpectedElementsList } from './ExpectedElementsList';
import { SafeMarkdown } from './SafeMarkdown';

interface ContentComparisonPaneProps {
  row: AnnotationRow;
  index: number;
  total: number;
}

export function ContentComparisonPane({
  row,
  index,
  total,
}: ContentComparisonPaneProps) {
  const hasExpectedBehavior = row.expectedBehavior.trim() !== '';
  const hasContext = row.context.trim() !== '';
  const hasMissingCorpusPart = row.missingCorpusPart.trim() !== '';

  return (
    <section className="content-pane" aria-label="Contenu de la réponse à annoter">
      <div className="item-header-bar">
        <div className="item-header-meta">
          <span className="item-index">
            Réponse {index + 1} / {total}
          </span>
          {row.questionId && (
            <span className="badge badge-accent">Question : {row.questionId}</span>
          )}
          {row.role && <span className="badge">Rôle : {row.role}</span>}
        </div>
        <span className="blind-note">
          Critères absolus contre la référence (pas de classement entre réponses)
        </span>
      </div>

      {/* 1. Question */}
      <article className="panel-card" aria-label="Question">
        <div className="panel-card-header">
          <h2 className="panel-card-label">Question</h2>
          {hasExpectedBehavior && (
            <span className="badge badge-accent">
              Comportement attendu : {row.expectedBehavior.trim()}
            </span>
          )}
        </div>
        <SafeMarkdown content={row.questionText} />
      </article>

      {/* 2. Réponse à noter (venant de l'IA) */}
      <article
        className="panel-card panel-card-llm"
        aria-label="Réponse à noter (venant de l'IA)"
      >
        <div className="panel-card-header">
          <h2 className="panel-card-label">Réponse à noter (venant de l'IA)</h2>
        </div>
        <SafeMarkdown
          content={row.llmAnswer}
          emptyPlaceholder="Réponse vide."
        />
      </article>

      {/* 3. Éléments attendus */}
      <article className="panel-card panel-card-expected" aria-label="Éléments attendus">
        <div className="panel-card-header">
          <h2 className="panel-card-label">Éléments attendus</h2>
          {row.expectedElementsCount !== null && (
            <span className="badge badge-accent">
              Attendus : {row.expectedElementsCount}
            </span>
          )}
        </div>
        <ExpectedElementsList content={row.expectedElements} />
      </article>

      {hasMissingCorpusPart && (
        <article
          className="panel-card"
          aria-label="Partie absente du corpus"
          style={{ borderColor: 'var(--warning-border)' }}
        >
          <div className="panel-card-header">
            <h2 className="panel-card-label" style={{ color: 'var(--warning)' }}>
              Partie absente du corpus
            </h2>
          </div>
          <SafeMarkdown content={row.missingCorpusPart} />
        </article>
      )}

      {/* 4. Réponse de référence (dernière position) */}
      <article className="panel-card" aria-label="Réponse de référence">
        <div className="panel-card-header">
          <h2 className="panel-card-label">Réponse de référence</h2>
        </div>
        <SafeMarkdown
          content={row.referenceAnswer}
          emptyPlaceholder="Aucune référence renseignée."
        />
        {hasContext && (
          <div className="reference-context">
            <SafeMarkdown content={row.context} />
          </div>
        )}
      </article>
    </section>
  );
}
