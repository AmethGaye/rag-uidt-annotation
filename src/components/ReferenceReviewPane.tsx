import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import type { ElementReviewRow, QuestionReviewRow, ReferenceReviewRow } from '../types/annotation';
import { ExpectedElementsList } from './ExpectedElementsList';
import { SafeMarkdown } from './SafeMarkdown';
import { ScoringPanel, type ScoringPanelProps } from './ScoringPanel';
import { ReviewCitation } from './ReviewCitation';
import { readLocal, writeLocal } from '../lib/workspaceDraft';

const BEHAVIORS = new Map([
  ['repondre', 'Répondre'],
  ['clarifier', 'Demander une précision'],
  ['repondre_en_partie', 'Répondre en partie'],
  ['s_abstenir', 'S’abstenir'],
  ['signaler_conflit', 'Signaler un conflit'],
  ['dater', 'Dater l’information'],
  ['orienter', 'Orienter vers le bon service'],
]);

type ReviewTab = 'notation' | 'element' | 'motif';

interface ReferenceReviewPaneProps {
  draftKey: string;
  row: ReferenceReviewRow;
  scoringProps: Omit<ScoringPanelProps, 'row' | 'children'>;
  navigation: ReactNode;
}

export function ReferenceReviewPane({ draftKey, row, scoringProps, navigation }: ReferenceReviewPaneProps) {
  const isQuestion = row.volet === 'questions';
  const questionBadge = isQuestion ? row.questionId : row.code || row.questionId;
  const detailTab = isQuestion ? 'motif' : 'element';
  const tabs = [
    { id: 'notation', label: 'Grille de notation' },
    { id: detailTab, label: isQuestion ? 'Pourquoi cette question' : 'Élément à vérifier' },
  ] as const;
  const tabKey = draftKey + ':review-tab';
  const [activeTab, setActiveTab] = useState<ReviewTab>(() =>
    readLocal(tabKey) === detailTab ? detailTab : 'notation',
  );
  const sourceVisible = activeTab === detailTab;
  const selectTab = (next: ReviewTab) => {
    setActiveTab(next);
    writeLocal(tabKey, next);
  };
  const questionTitleId = useId();
  const tabPrefix = useId();
  const behaviors = row.expectedBehavior.split(',').map((code) => code.trim()).filter(Boolean);

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>, tab: ReviewTab) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: ReviewTab;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        next = tab === 'notation' ? detailTab : 'notation';
        break;
      case 'Home':
        next = 'notation';
        break;
      case 'End':
        next = detailTab;
        break;
      default:
        return;
    }
    event.preventDefault();
    selectTab(next);
    document.getElementById(tabPrefix + '-tab-' + next)?.focus();
  };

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
          <div className="panel-card-header review-question-header">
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
      <aside className="scoring-pane" aria-label="Panneau de relecture">
        <div className="workspace-tabs review-tabs" role="tablist" aria-label="Outils de relecture">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              id={tabPrefix + '-tab-' + id}
              type="button"
              role="tab"
              className="workspace-tab"
              aria-selected={activeTab === id}
              aria-controls={tabPrefix + '-panel-' + id}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => selectTab(id)}
              onKeyDown={(event) => handleTabKey(event, id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="review-tabpanel review-scoring"
          id={tabPrefix + '-panel-notation'}
          role="tabpanel"
          aria-labelledby={tabPrefix + '-tab-notation'}
          hidden={activeTab !== 'notation'}
          tabIndex={0}
        >
          <ScoringPanel row={row} {...scoringProps}>
            {row.volet === 'elements' && !sourceVisible && <ReviewCitation key={row.rowNumber} row={row} />}
          </ScoringPanel>
        </div>
        <div
          key={row.rowNumber}
          className="review-tabpanel review-element"
          id={tabPrefix + '-panel-' + detailTab}
          role="tabpanel"
          aria-labelledby={tabPrefix + '-tab-' + detailTab}
          hidden={!sourceVisible}
          tabIndex={0}
        >
          {isQuestion ? <QuestionSelection row={row} /> : <ReviewSource row={row} />}
        </div>
        {navigation}
      </aside>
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
