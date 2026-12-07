import { useId, useState, type ReactNode } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import type { ElementReviewRow, QuestionReviewRow, ReferenceReviewRow } from '../types/annotation';
import { ExpectedElementsList } from './ExpectedElementsList';
import { SafeMarkdown } from './SafeMarkdown';
import type { ScoringPanelProps } from './ScoringPanel';
import { ScoringTabs } from './ScoringTabs';
import { ReviewCitation } from './ReviewCitation';

const BEHAVIORS = new Map([
  ['repondre', 'Répondre'],
  ['clarifier', 'Demander une précision'],
  ['repondre_en_partie', 'Répondre en partie'],
  ['s_abstenir', 'S’abstenir'],
  ['signaler_conflit', 'Signaler un conflit'],
  ['dater', 'Dater l’information'],
  ['orienter', 'Orienter vers le bon service'],
]);

interface ReferenceReviewPaneProps {
  draftKey: string;
  row: ReferenceReviewRow;
  scoringProps: Omit<ScoringPanelProps, 'row' | 'children'>;
  navigation: ReactNode;
}

export function ReferenceReviewPane({ draftKey, row, scoringProps, navigation }: ReferenceReviewPaneProps) {
  const isQuestion = row.volet === 'questions';
  const questionBadge = isQuestion ? row.questionId : row.code || row.questionId;
  const questionTitleId = useId();
  const behaviors = row.expectedBehavior.split(',').map((code) => code.trim()).filter(Boolean);

  const expectedCard = (
    <article className="panel-card panel-card-expected" aria-label="Éléments attendus">
      <div className="panel-card-header"><h2 className="panel-card-label">Éléments attendus</h2></div>
      <ExpectedElementsList content={row.expectedElements} />
    </article>
  );
  return (
    <section className="content-pane" aria-label="Contenu de la relecture">
      <div className="pinned-content" key={`pinned-${row.rowNumber}`}>
        <article className="panel-card" aria-labelledby={questionTitleId}>
          <div className="panel-card-header question-card-header">
            <div className="item-header-meta">
              <h2 className="panel-card-label" id={questionTitleId}>Question</h2>
              {questionBadge && <span className="badge">{questionBadge}</span>}
              {isQuestion && row.caseType && <span className="badge">Type de cas : {row.caseType}</span>}
            </div>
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
      </div>

      <div className="reference-panels" key={`reference-${row.rowNumber}`}>
        {isQuestion && expectedCard}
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

        {!isQuestion && expectedCard}

        {row.missingCorpusPart.trim() && (
          <article className="panel-card" aria-label="Partie absente du corpus">
            <div className="panel-card-header"><h2 className="panel-card-label">Partie absente du corpus</h2></div>
            <SafeMarkdown content={row.missingCorpusPart} />
          </article>
        )}
      </div>
      <ScoringTabs
        storageKey={draftKey + ':review-tab'}
        label="Panneau de relecture"
        tabsLabel="Outils de relecture"
        detail={isQuestion
          ? { id: 'motif', label: 'Pourquoi cette question', content: <QuestionSelection row={row} /> }
          : { id: 'element', label: 'Élément à vérifier', content: <ReviewSource row={row} /> }}
        scoring={{ row, ...scoringProps }}
        scoringIntro={row.volet === 'elements' && <ReviewCitation key={row.rowNumber} row={row} />}
        navigation={navigation}
      />
    </section>
  );
}

function QuestionSelection({ row }: { row: QuestionReviewRow }) {
  const titleId = useId();
  return (
    <article className="panel-card" aria-labelledby={titleId}>
      <div className="panel-card-header"><h2 id={titleId} className="panel-card-label">Pourquoi cette question</h2></div>
      <dl className="review-source-details">
        <div><dt>Motif de sélection</dt><dd>{row.selectionReasons.join(', ') || 'Non renseigné'}</dd></div>
        {row.anomaly && <div className="review-anomaly"><dt>Anomalie signalée</dt><dd>{row.anomaly}</dd></div>}
      </dl>
    </article>
  );
}

function publicationLabel(value: string): string {
  if (!value) return '';
  const iso = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T[\d:.]+Z)?)?)?$/.exec(value);
  if (!iso) return `publié le ${value}`;
  const [, year, month, day] = iso;
  const date = [day, month, year].filter(Boolean).join('/');
  return day ? `publié le ${date}` : `publié en ${date}`;
}

function formatDocumentMetadata(row: ElementReviewRow): string {
  if (row.volet !== 'elements') return '';
  const period = row.applicationPeriod;
  const academicYear = /^\d{4}(?:\s*[-–/]\s*\d{4})?$/.test(period);
  return [
    row.documentStatus.replaceAll('_', ' '),
    publicationLabel(row.publicationDate),
    period && (academicYear ? `s’applique en ${period}` : `période d’application : ${period}`),
    row.targetYear && `année visée : ${row.targetYear}`,
  ].filter(Boolean).join(' · ');
}

function ReviewSource({ row }: { row: ElementReviewRow }) {
  const [copyMessage, setCopyMessage] = useState('');
  const sourceTitleId = useId();
  const link = row.link.trim();
  const elementType = row.elementType.trim().toLowerCase();
  const documentMetadata = formatDocumentMetadata(row);

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(row.filePath);
      setCopyMessage('Chemin copié.');
    } catch {
      setCopyMessage('Copie indisponible. Sélectionnez le chemin pour le copier.');
    }
  };

  return (
    <article className="panel-card panel-card-llm" aria-labelledby={sourceTitleId}>
      <div className="panel-card-header">
        <h2 className="panel-card-label" id={sourceTitleId}>Élément à vérifier</h2>
        {elementType && (
          <span className={elementType === 'critique' ? 'badge badge-danger' : 'badge badge-warning'}>
            {elementType}
          </span>
        )}
      </div>
      <div className="review-source">
        <SafeMarkdown content={row.element} />
        <ReviewCitation row={row} />
        <dl className="review-source-details">
          {(row.document || documentMetadata) && (
            <div>
              <dt>Document</dt>
              {row.document && <dd>{row.document}</dd>}
              {documentMetadata && <dd className="document-metadata" title={documentMetadata}>{documentMetadata}</dd>}
            </div>
          )}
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
  );
}
