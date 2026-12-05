import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { BookOpen, Clock3, Download, FileSpreadsheet, FolderOpen, Lock } from 'lucide-react';
import { ConsignesModal } from './ConsignesModal';
import { ContentComparisonPane } from './ContentComparisonPane';
import { FileDropScreen } from './FileDropScreen';
import { ReferenceReviewPane } from './ReferenceReviewPane';
import { ResponseSidebar } from './ResponseSidebar';
import { RowNavigation } from './RowNavigation';
import { ScoringPanel } from './ScoringPanel';
import {
  clearRowValues,
  getFieldLockReason,
  getRowCompletionStatus,
  getRowWarnings,
  isWorkbookDirty,
  validateUploadedFile,
} from '../lib/annotationSchema';
import { downloadWorkbookBytes, readFileAsArrayBuffer } from '../lib/fileIo';
import { exportAnnotationWorkbook, loadAnnotationWorkbook } from '../lib/xlsxWorkbook';
import { readLocal, restoreDraft, saveDraft, workbookDraftKey, writeLocal } from '../lib/workspaceDraft';
import { clearOpenWorkbook, readOpenWorkbook, saveOpenWorkbook } from '../lib/workspaceWorkbook';
import type { FieldValue, LoadedWorkbook, WorkbookRow, WorkbookSchemaId } from '../types/annotation';

export interface PreparedWorkbook {
  workbook: LoadedWorkbook;
  draftKey: string;
}

interface WorkbookWorkspaceProps {
  schemaId: WorkbookSchemaId;
  active: boolean;
  themeButton: ReactNode;
  incoming: PreparedWorkbook | null;
  onTransfer: (prepared: PreparedWorkbook) => void;
  onTransferHandled: () => void;
}

function formatElapsed(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');
}

export function WorkbookWorkspace({
  schemaId, active, themeButton, incoming, onTransfer, onTransferHandled,
}: WorkbookWorkspaceProps) {
  const [workbook, setWorkbook] = useState<LoadedWorkbook | null>(null);
  const [rows, setRows] = useState<WorkbookRow[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isRestoring, setIsRestoring] = useState(Boolean(globalThis.indexedDB));
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showConsignes, setShowConsignes] = useState(false);
  const [lastExportedAt, setLastExportedAt] = useState<string | null>(null);
  const [isRemembered, setIsRemembered] = useState(false);
  const [draftStored, setDraftStored] = useState(false);

  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [mismatched, setMismatched] = useState<PreparedWorkbook | null>(null);

  const isDirty = useMemo(() => isWorkbookDirty(rows), [rows]);

  const completeCount = useMemo(
    () => rows.filter((r) => getRowCompletionStatus(r) === 'complete').length,
    [rows],
  );

  useEffect(() => {
    if (!isDirty || (isRemembered && draftStored)) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, isRemembered, draftStored]);

  useEffect(() => {
    if (!active || !workbook || showConsignes) return;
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
  }, [active, workbook, showConsignes, rows.length]);

  const acceptWorkbook = useCallback(({ workbook, draftKey }: PreparedWorkbook, remembered: boolean) => {
    const draft = restoreDraft(draftKey, workbook);
    const firstIncomplete = draft.rows.findIndex((row) => getRowCompletionStatus(row) !== 'complete');
    const storedElapsed = Number(readLocal(draftKey + ':elapsed'));
    setWorkbook(workbook);
    setRows(draft.rows);
    setDraftKey(draftKey);
    setElapsed(Number.isSafeInteger(storedElapsed) && storedElapsed > 0 ? storedElapsed : 0);
    setSelectedIndex(draft.index ?? Math.max(firstIncomplete, 0));
    setLastExportedAt(draft.lastExportedAt);
    setIsRemembered(remembered);
    setErrorMessage(null);
    setMismatched(null);
    setShowConsignes(false);
  }, []);

  useEffect(() => {
    if (!globalThis.indexedDB) return;
    let cancelled = false;
    const restore = async () => {
      try {
        const stored = await readOpenWorkbook(schemaId);
        if (!stored || cancelled) return;
        const workbook = await loadAnnotationWorkbook(stored.fileName, stored.rawBuffer);
        if (cancelled) return;
        if (workbook.schema.id !== schemaId) throw new Error('Classeur enregistré dans un autre onglet.');
        acceptWorkbook({ workbook, draftKey: stored.draftKey }, true);
      } catch {
        if (!cancelled) {
          setErrorMessage('Impossible de restaurer le classeur enregistré. Rouvrez votre fichier pour retrouver le brouillon local.');
        }
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    };
    void restore();
    return () => { cancelled = true; };
  }, [acceptWorkbook, schemaId]);

  const openPreparedWorkbook = useCallback(async (prepared: PreparedWorkbook) => {
    const { workbook, draftKey } = prepared;
    try {
      await saveOpenWorkbook(schemaId, { fileName: workbook.fileName, rawBuffer: workbook.rawBuffer, draftKey });
    } catch {
      if (isRemembered) {
        setErrorMessage('Le stockage local est indisponible. Le classeur déjà ouvert dans cet onglet est conservé.');
      } else {
        acceptWorkbook(prepared, false);
      }
      return;
    }
    acceptWorkbook(prepared, true);
  }, [acceptWorkbook, isRemembered, schemaId]);

  useEffect(() => {
    if (!incoming || isRestoring || isLoading || isExporting) return;
    setIsLoading(true);
    void openPreparedWorkbook(incoming).finally(() => {
      onTransferHandled();
      setIsLoading(false);
    });
  }, [incoming, isRestoring, isLoading, isExporting, openPreparedWorkbook, onTransferHandled]);

  useLayoutEffect(() => {
    if (draftKey && workbook) {
      setDraftStored(saveDraft(draftKey, workbook, rows, selectedIndex, lastExportedAt));
    }
  }, [draftKey, workbook, rows, selectedIndex, lastExportedAt]);

  useEffect(() => {
    if (draftKey) writeLocal(draftKey + ':elapsed', String(elapsed));
  }, [draftKey, elapsed]);

  useEffect(() => {
    if (!active || !draftKey) return;
    const started = Date.now();
    let previousSeconds = 0;
    const tick = () => {
      const seconds = Math.floor(Math.max(0, Date.now() - started) / 1000);
      if (seconds <= previousSeconds) return;
      const delta = seconds - previousSeconds;
      previousSeconds = seconds;
      setElapsed((total) => total + delta);
    };
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [active, draftKey]);

  const handleFileSelected = useCallback(async (file: File) => {
    if (isRestoring || isLoading) return;
    setErrorMessage(null);
    setMismatched(null);
    const validationError = validateUploadedFile(file);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsLoading(true);
    try {
      const buffer = await readFileAsArrayBuffer(file);
      const workbook = await loadAnnotationWorkbook(file.name, buffer);
      const prepared = { workbook, draftKey: await workbookDraftKey(workbook) };
      if (workbook.schema.id === schemaId) await openPreparedWorkbook(prepared);
      else setMismatched(prepared);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossible de lire ce classeur Excel.');
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, isRestoring, openPreparedWorkbook, schemaId]);

  const handleChangeValue = useCallback(
    (key: string, value: FieldValue) => {
      setRows((prev) =>
        prev.map((row, idx) =>
          idx === selectedIndex && !getFieldLockReason(row, key)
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
              values: clearRowValues(row),
            }
          : row,
      ),
    );
  }, [selectedIndex]);

  const handleExport = useCallback(async () => {
    if (!workbook || isExporting) return;
    if (workbook.schema.id === 'relecture') {
      const toComplete = rows.length - completeCount;
      const missingReasons = rows.filter((row) => getRowWarnings(row).length > 0).length;
      const questions = workbook.schema.volet === 'questions';
      const summary = [
        'Récapitulatif de la relecture',
        completeCount + ' sur ' + rows.length + (questions ? ' questions complètes.' : ' éléments complets.'),
        toComplete + ' à compléter, dont ' + missingReasons + (questions ? ' avec une correction attendue.' : ' avec une remarque attendue.'),
        'Télécharger le classeur ?',
      ].join('\n');
      if (!window.confirm(summary)) return;
    }
    setIsExporting(true);
    setErrorMessage(null);
    try {
      // Le classeur conservé dans le navigateur reste la base de chaque export.
      const rowsForExport = rows.map((row, index) => ({
        ...row,
        initialValues: workbook.rows[index]?.initialValues ?? row.initialValues,
      }));
      const bytes = await exportAnnotationWorkbook(workbook, rowsForExport);
      downloadWorkbookBytes(bytes, workbook.fileName);

      setRows((current) => current.map((row, index) => ({
        ...row,
        initialValues: { ...(rows[index]?.values ?? row.initialValues) },
      })));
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
  }, [workbook, rows, isExporting, completeCount]);

  const handleCloseWorkbook = useCallback(async () => {
    if (isLoading || isExporting) return;
    if (
      isDirty &&
      !window.confirm(
        draftStored
          ? 'Fermer le classeur ? Vous retrouverez vos notes non exportées en rouvrant le même fichier.'
          : 'Vous avez des notes non exportées. Voulez-vous vraiment fermer ce classeur sans télécharger le .xlsx ?',
      )
    ) {
      return;
    }
    setIsLoading(true);
    try {
      if (isRemembered && draftKey) await clearOpenWorkbook(schemaId, draftKey);
    } catch {
      setErrorMessage('Impossible de retirer ce classeur de la sauvegarde locale. Réessayez de le fermer.');
      return;
    } finally {
      setIsLoading(false);
    }
    setWorkbook(null);
    setDraftKey(null);
    setRows([]);
    setSelectedIndex(0);
    setErrorMessage(null);
    setLastExportedAt(null);
    setIsRemembered(false);
    setDraftStored(false);
  }, [draftKey, draftStored, isDirty, isExporting, isLoading, isRemembered, schemaId]);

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

  if (!workbook || !draftKey) {
    return (
      <FileDropScreen
        onFileSelected={(file) => void handleFileSelected(file)}
        errorMessage={errorMessage}
        isLoading={isLoading || isRestoring}
        themeButton={themeButton}
        schemaId={schemaId}
        mismatch={mismatched?.workbook.schema ?? null}
        onOpenInOtherTab={() => {
          if (!mismatched) return;
          onTransfer(mismatched);
          setMismatched(null);
        }}
      />
    );
  }

  const currentRow = rows[selectedIndex];
  if (!currentRow) {
    return null;
  }

  const progressPct =
    rows.length > 0 ? Math.round((completeCount / rows.length) * 100) : 0;

  const scoringProps = {
    fieldSpecs: workbook.fieldSpecs,
    criteria: workbook.guidelines.criteria,
    onChangeValue: handleChangeValue,
    onClearRow: handleClearCurrentRow,
  };

  const navigation = (
    <RowNavigation
      canGoPrev={selectedIndex > 0}
      canGoNext={selectedIndex < rows.length - 1}
      hasNextIncomplete={
        nextIncompleteIndex >= 0 && nextIncompleteIndex !== selectedIndex
      }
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
  );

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
            {workbook.schema.volet && (
              <span className="badge badge-accent">Volet : {workbook.schema.volet === 'questions' ? 'Questions' : 'Éléments'}</span>
            )}
            {workbook.meta.campagne && (
              <span className="badge">Campagne : {workbook.meta.campagne}</span>
            )}
            {workbook.meta.passe && workbook.schema.id === 'annotation' && (
              <span className="badge">Passe {workbook.meta.passe}</span>
            )}
            {workbook.meta.evaluateur && (
              <span className="badge">Évaluateur {workbook.meta.evaluateur}</span>
            )}
            {workbook.meta.calibration && (
              <span className="badge">Calibration {workbook.meta.calibration}</span>
            )}
            {workbook.schema.id === 'relecture' && <>
              {workbook.meta.graine && <span className="badge">Graine : {workbook.meta.graine}</span>}
              {workbook.meta.nb_lignes && <span className="badge">Lignes : {workbook.meta.nb_lignes}</span>}
              {workbook.meta.jeu_sha256 && (
                <span className="badge" title={workbook.meta.jeu_sha256}>
                  SHA-256 : <span className="meta-hash">{workbook.meta.jeu_sha256}</span>
                </span>
              )}
            </>}
            {isDirty ? (
              <span className="badge badge-warning">Non exporté</span>
            ) : lastExportedAt ? (
              <span className="badge badge-success">Exporté à {lastExportedAt}</span>
            ) : null}
          </div>
        </div>

        <div className="topbar-right">
          <span className="badge" title="Temps de travail dans cet onglet">
            <Clock3 size={13} aria-hidden="true" /> {formatElapsed(elapsed)}
          </span>
          <div className="progress-box" aria-label={workbook.schema.id === 'relecture' ? 'Progression de la relecture' : 'Progression de l’annotation'}>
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
            disabled={isLoading || isExporting}
            onClick={() => void handleCloseWorkbook()}
          >
            <FolderOpen size={14} /> Changer de fichier
          </button>

          <button
            type="button"
            className="btn btn-success btn-sm"
            disabled={isLoading || isExporting}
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

      {(!isRemembered || !draftStored) && (
        <div className="alert alert-warning" role="status" style={{ margin: '10px 18px 0' }}>
          La sauvegarde locale est indisponible. Téléchargez le classeur avant de quitter cette page.
        </div>
      )}

      <main className="workspace-body" data-layout={workbook.schema.layout}>
        <ResponseSidebar
          key={`sidebar-${draftKey}`}
          draftKey={draftKey}
          rows={rows}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
        />

        {currentRow.schemaId === 'relecture' ? (
          <ReferenceReviewPane
            key={`review-${draftKey}`}
            draftKey={draftKey}
            row={currentRow}
            scoringProps={scoringProps}
            navigation={navigation}
          />
        ) : (
          <ContentComparisonPane row={currentRow} index={selectedIndex} total={rows.length}>
            <aside className="scoring-pane" aria-label="Grille de notation">
              <ScoringPanel row={currentRow} {...scoringProps} />
              {navigation}
            </aside>
          </ContentComparisonPane>
        )}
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
