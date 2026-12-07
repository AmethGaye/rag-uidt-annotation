import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { readLocal, writeLocal } from '../lib/workspaceDraft';
import { ScoringPanel, type ScoringPanelProps } from './ScoringPanel';

interface ScoringTabsProps {
  storageKey: string;
  label: string;
  tabsLabel: string;
  detail: { id: 'answer' | 'element' | 'motif'; label: string; content: ReactNode };
  scoring: Omit<ScoringPanelProps, 'children'>;
  scoringIntro?: ReactNode;
  navigation: ReactNode;
}

export function ScoringTabs({ storageKey, label, tabsLabel, detail, scoring, scoringIntro, navigation }: ScoringTabsProps) {
  type Tab = 'notation' | typeof detail.id;
  const prefix = useId();
  const tabs = [{ id: 'notation', label: 'Grille de notation' }, detail] as const;
  const [activeTab, setActiveTab] = useState<Tab>(() =>
    readLocal(storageKey) === detail.id ? detail.id : 'notation',
  );
  const showScoring = activeTab === 'notation';

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    writeLocal(storageKey, tab);
  };

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>, tab: Tab) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: Tab;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        next = tab === 'notation' ? detail.id : 'notation';
        break;
      case 'Home':
        next = 'notation';
        break;
      case 'End':
        next = detail.id;
        break;
      default:
        return;
    }
    event.preventDefault();
    selectTab(next);
    document.getElementById(prefix + '-tab-' + next)?.focus();
  };

  return (
    <aside className="scoring-pane" aria-label={label}>
      <div className="workspace-tabs scoring-tabs" role="tablist" aria-label={tabsLabel}>
        {tabs.map(({ id, label: tabLabel }) => (
          <button
            key={id}
            id={prefix + '-tab-' + id}
            type="button"
            role="tab"
            className="workspace-tab"
            aria-selected={activeTab === id}
            aria-controls={prefix + '-panel-' + id}
            tabIndex={activeTab === id ? 0 : -1}
            onClick={() => selectTab(id)}
            onKeyDown={(event) => handleTabKey(event, id)}
          >
            {tabLabel}
          </button>
        ))}
      </div>
      <div
        className="scoring-tabpanel scoring-form"
        id={prefix + '-panel-notation'}
        role="tabpanel"
        aria-labelledby={prefix + '-tab-notation'}
        hidden={!showScoring}
        tabIndex={0}
      >
        <ScoringPanel {...scoring}>{showScoring && scoringIntro}</ScoringPanel>
      </div>
      <div
        key={scoring.row.rowNumber}
        className="scoring-tabpanel scoring-detail"
        id={prefix + '-panel-' + detail.id}
        role="tabpanel"
        aria-labelledby={prefix + '-tab-' + detail.id}
        hidden={showScoring}
        tabIndex={0}
      >
        {detail.content}
      </div>
      {navigation}
    </aside>
  );
}
