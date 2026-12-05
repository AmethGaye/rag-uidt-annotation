import { useCallback, useEffect, useLayoutEffect, useState, type KeyboardEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { WorkbookWorkspace, type PreparedWorkbook } from './components/WorkbookWorkspace';
import { WORKBOOK_SCHEMAS } from './lib/annotationSchema';
import { readLocal, writeLocal } from './lib/workspaceDraft';
import type { WorkbookSchemaId } from './types/annotation';

const WORKSPACE_TABS: WorkbookSchemaId[] = ['annotation', 'relecture'];
const ACTIVE_TAB_KEY = 'uidt-annotation-active-tab';

type Theme = 'light' | 'dark';
const THEME_KEY = 'uidt-annotation-theme';
const DARK_THEME_QUERY = '(prefers-color-scheme: dark)';

export function App() {
  const [themePreference, setThemePreference] = useState<Theme | null>(() => {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      return stored === 'light' || stored === 'dark' ? stored : null;
    } catch {
      return null;
    }
  });
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.(DARK_THEME_QUERY).matches ?? false,
  );
  const isDark = themePreference ? themePreference === 'dark' : systemDark;

  useEffect(() => {
    if (themePreference) return;
    const query = window.matchMedia?.(DARK_THEME_QUERY);
    if (!query) return;
    const update = () => setSystemDark(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [themePreference]);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [isDark]);

  const toggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setThemePreference(nextTheme);
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // Le thème reste actif pour la session si le stockage est indisponible.
    }
  };

  const [activeTab, setActiveTab] = useState<WorkbookSchemaId>(() =>
    readLocal(ACTIVE_TAB_KEY) === 'relecture' ? 'relecture' : 'annotation',
  );
  const [transfer, setTransfer] = useState<PreparedWorkbook | null>(null);
  const selectTab = useCallback((tab: WorkbookSchemaId) => {
    setActiveTab(tab);
    writeLocal(ACTIVE_TAB_KEY, tab);
  }, []);

  const openInOtherTab = useCallback((prepared: PreparedWorkbook) => {
    setTransfer(prepared);
    selectTab(prepared.workbook.schema.id);
  }, [selectTab]);

  const clearTransfer = useCallback(() => setTransfer(null), []);

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>, tab: WorkbookSchemaId) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let next: WorkbookSchemaId;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        next = tab === 'annotation' ? 'relecture' : 'annotation';
        break;
      case 'Home':
        next = 'annotation';
        break;
      case 'End':
        next = 'relecture';
        break;
      default:
        return;
    }
    event.preventDefault();
    selectTab(next);
    document.getElementById('tab-' + next)?.focus();
  };

  const themeButton = (
    <button
      type="button"
      className="btn theme-toggle"
      aria-label="Thème sombre"
      aria-pressed={isDark}
      title={isDark ? 'Passer au thème clair' : 'Passer au thème sombre'}
      onClick={toggleTheme}
    >
      {isDark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </button>
  );

  return (
    <div className="app-frame">
      <div className="workspace-tabs" role="tablist" aria-label="Type de classeur">
        {WORKSPACE_TABS.map((tab) => (
          <button
            key={tab}
            id={'tab-' + tab}
            type="button"
            role="tab"
            aria-controls={'panel-' + tab}
            aria-selected={activeTab === tab}
            tabIndex={activeTab === tab ? 0 : -1}
            className="workspace-tab"
            onClick={() => selectTab(tab)}
            onKeyDown={(event) => handleTabKey(event, tab)}
          >
            {WORKBOOK_SCHEMAS[tab].label}
          </button>
        ))}
      </div>
      {WORKSPACE_TABS.map((tab) => (
        <div
          key={tab}
          id={'panel-' + tab}
          className="workbook-tabpanel"
          role="tabpanel"
          aria-labelledby={'tab-' + tab}
          hidden={tab !== activeTab}
          tabIndex={0}
        >
          <WorkbookWorkspace
            schemaId={tab}
            active={tab === activeTab}
            themeButton={themeButton}
            incoming={transfer?.workbook.schema.id === tab ? transfer : null}
            onTransfer={openInOtherTab}
            onTransferHandled={clearTransfer}
          />
        </div>
      ))}
    </div>
  );
}

export default App;
