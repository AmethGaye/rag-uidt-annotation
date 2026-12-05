import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Lock,
  Moon,
  Sun,
} from 'lucide-react';
import { ConsignesModal } from './components/ConsignesModal';
import { ContentComparisonPane } from './components/ContentComparisonPane';
import { FileDropScreen } from './components/FileDropScreen';
import { ResponseSidebar } from './components/ResponseSidebar';
import { ScoringPanel } from './components/ScoringPanel';
import {
  createEmptyAnnotationValues,
  getRowCompletionStatus,
  isWorkbookDirty,
  validateUploadedFile,
} from './lib/annotationSchema';
import { downloadWorkbookBytes, readFileAsArrayBuffer } from './lib/fileIo';
import {
  exportAnnotationWorkbook,
  loadAnnotationWorkbook,
} from './lib/xlsxWorkbook';
import type {
  AnnotationColumnKey,
  AnnotationRow,
  LoadedWorkbook,
} from './types/annotation';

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

  const [workbook, setWorkbook] = useState<LoadedWorkbook | null>(null);
  const [rows, setRows] = useState<AnnotationRow[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showConsignes, setShowConsignes] = useState(false);
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(null);

  const isDirty = useMemo(() => isWorkbookDirty(rows), [rows]);

  const completeCount = useMemo(
    () => rows.filter((r) => getRowCompletionStatus(r) === 'complete').length,
    [rows],
  );

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!workbook || showConsignes) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((idx) => Math.min(rows.length - 1, idx + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [workbook, showConsignes, rows.length]);

  const handleFileSelected = useCallback(async (file: File) => {
    setErrorMessage(null);
    const validationError = validateUploadedFile(file);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsLoading(true);
    try {
      const buffer = await readFileAsArrayBuffer(file);
      const loaded = await loadAnnotationWorkbook(file.name, buffer);
      setWorkbook(loaded);
      setRows(loaded.rows);
      const firstIncomplete = loaded.rows.findIndex(
        (r) => getRowCompletionStatus(r) !== 'complete',
      );
      setSelectedIndex(firstIncomplete >= 0 ? firstIncomplete : 0);
      setLastExportedAt(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible de lire ce classeur Excel.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleChangeValue = useCallback(
    (key: AnnotationColumnKey, value: string | number | null) => {
      setRows((prev) =>
        prev.map((row, idx) =>
          idx === selectedIndex
            ? {
                ...row,
                values: {
                  ...row.values,
                  [key]: value,
                },
              }
            : row,
        ),
      );
    },
    [selectedIndex],
  );

  const handleClearCurrentRow = useCallback(() => {
    setRows((prev) =>
      prev.map((row, idx) =>
        idx === selectedIndex
          ? {
              ...row,
              values: createEmptyAnnotationValues(),
            }
          : row,
      ),
    );
  }, [selectedIndex]);

  const handleExport = useCallback(async () => {
    if (!workbook || isExporting) return;
    setIsExporting(true);
    setErrorMessage(null);
    try {
      const bytes = await exportAnnotationWorkbook(workbook, rows);
      downloadWorkbookBytes(bytes, workbook.fileName);

      const exportedBuffer = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;

      const updatedRows = rows.map((row) => ({
        ...row,
        initialValues: { ...row.values },
      }));

      setWorkbook({
        ...workbook,
        rawBuffer: exportedBuffer,
        rows: updatedRows,
      });
      setRows(updatedRows);
      setLastExportedAt(
        new Date().toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Erreur lors de la génération du fichier .xlsx.';
      setErrorMessage(message);
    } finally {
      setIsExporting(false);
    }
  }, [workbook, rows, isExporting]);

  const handleCloseWorkbook = useCallback(() => {
    if (
      isDirty &&
      !window.confirm(
        'Vous avez des notes non exportées. Voulez-vous vraiment fermer ce classeur sans télécharger le .xlsx ?',
      )
    ) {
      return;
    }
    setWorkbook(null);
    setRows([]);
    setSelectedIndex(0);
    setErrorMessage(null);
    setLastExportedAt(null);
  }, [isDirty]);

  const nextIncompleteIndex = useMemo(() => {
    if (rows.length === 0) return -1;
    for (let offset = 1; offset <= rows.length; offset++) {
      const candidateIdx = (selectedIndex + offset) % rows.length;
      const candidate = rows[candidateIdx];
      if (candidate && getRowCompletionStatus(candidate) !== 'complete') {
        return candidateIdx;
      }
    }
    return -1;
  }, [rows, selectedIndex]);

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

  if (!workbook) {
    return (
      <FileDropScreen
        onFileSelected={(file) => void handleFileSelected(file)}
        errorMessage={errorMessage}
        isLoading={isLoading}
        themeButton={themeButton}
      />
    );
  }

  const currentRow = rows[selectedIndex];
  if (!currentRow) {
    return null;
  }

  const progressPct =
    rows.length > 0 ? Math.round((completeCount / rows.length) * 100) : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="file-title">
            <FileSpreadsheet size={18} color="var(--accent)" />
            <span className="file-name" title={workbook.fileName}>
              {workbook.fileName}
            </span>
          </div>

          <div className="meta-badges">
            <span className="badge badge-accent" title="Traitement local uniquement">
              <Lock size={11} /> Local
            </span>
            {workbook.meta.campagne && (
              <span className="badge">Campagne : {workbook.meta.campagne}</span>
            )}
            {workbook.meta.passe && (
              <span className="badge">Passe {workbook.meta.passe}</span>
            )}
            {workbook.meta.evaluateur && (
              <span className="badge">Évaluateur {workbook.meta.evaluateur}</span>
            )}
            {workbook.meta.calibration && (
              <span className="badge">Calibration {workbook.meta.calibration}</span>
            )}
            {isDirty ? (
              <span className="badge badge-warning">Non exporté</span>
            ) : lastExportedAt ? (
              <span className="badge badge-success">Exporté à {lastExportedAt}</span>
            ) : null}
          </div>
        </div>

        <div className="topbar-right">
          <div className="progress-box" aria-label="Progression de l’annotation">
            <span>
              <strong>{completeCount}</strong> / {rows.length} complètes
            </span>
            <div className="progress-track" aria-hidden="true">
              <div
                className="progress-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowConsignes(true)}
          >
            <BookOpen size={14} /> Consignes &amp; barème
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={handleCloseWorkbook}
          >
            <FolderOpen size={14} /> Changer de fichier
          </button>

          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={isExporting}
            onClick={() => void handleExport()}
          >
            <Download size={14} />
            {isExporting ? 'Export en cours…' : 'Télécharger .xlsx'}
          </button>
          {themeButton}
        </div>
      </header>

      {errorMessage && (
        <div
          className="alert alert-danger"
          role="alert"
          style={{ margin: '10px 18px 0' }}
        >
          {errorMessage}
        </div>
      )}

      <main className="workspace-body">
        <ResponseSidebar
          rows={rows}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
        />

        <ContentComparisonPane
          row={currentRow}
          index={selectedIndex}
          total={rows.length}
        >
          <ScoringPanel
            row={currentRow}
            fieldSpecs={workbook.fieldSpecs}
            criteria={workbook.guidelines.criteria}
            canGoPrev={selectedIndex > 0}
            canGoNext={selectedIndex < rows.length - 1}
            hasNextIncomplete={
              nextIncompleteIndex >= 0 && nextIncompleteIndex !== selectedIndex
            }
            onChangeValue={handleChangeValue}
            onClearRow={handleClearCurrentRow}
            onPrev={() => setSelectedIndex((idx) => Math.max(0, idx - 1))}
            onNext={() =>
              setSelectedIndex((idx) => Math.min(rows.length - 1, idx + 1))
            }
            onNextIncomplete={() => {
              if (nextIncompleteIndex >= 0) {
                setSelectedIndex(nextIncompleteIndex);
              }
            }}
          />
        </ContentComparisonPane>
      </main>

      {showConsignes && (
        <ConsignesModal
          guidelines={workbook.guidelines}
          onClose={() => setShowConsignes(false)}
        />
      )}
    </div>
  );
}

export default App;
