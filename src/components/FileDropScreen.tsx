import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertCircle, EyeOff, FileSpreadsheet, Lock, ShieldCheck, Upload } from 'lucide-react';
import { hasFileSystemAccessPicker, pickFileWithSystemAccess } from '../lib/fileIo';

interface FileDropScreenProps {
  onFileSelected: (file: File) => void;
  errorMessage: string | null;
  isLoading: boolean;
  themeButton: ReactNode;
}

export function FileDropScreen({
  onFileSelected,
  errorMessage,
  isLoading,
  themeButton,
}: FileDropScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleOpenClick = async () => {
    if (isLoading) return;
    if (hasFileSystemAccessPicker()) {
      try {
        const picked = await pickFileWithSystemAccess();
        if (picked) {
          onFileSelected(picked);
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fallback to standard file input if picker fails or is blocked
      }
    }
    inputRef.current?.click();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isLoading) return;
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      onFileSelected(droppedFile);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = '';
    if (selected) {
      onFileSelected(selected);
    }
  };

  return (
    <main className="welcome-page">
      <section className="welcome-card">
        <div className="welcome-top">
          <div className="welcome-badge">
            <Lock size={13} />
            Traitement 100 % local dans le navigateur
          </div>
          {themeButton}
        </div>
        <h1 className="welcome-title">UIDT RAG — Feuille d’annotation</h1>
        <p className="welcome-subtitle">
          Ouvrez un classeur <code>.xlsx</code> produit par <code>uidt-rag annotations</code>,
          saisissez vos évaluations dans une interface dédiée, puis exportez le classeur
          complété avec sa structure exacte d’origine.
        </p>

        <div
          className={`dropzone ${isDragOver ? 'is-dragover' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="Déposer ou sélectionner un fichier .xlsx"
          onClick={handleOpenClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void handleOpenClick();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="dropzone-icon">
            <FileSpreadsheet size={24} />
          </div>
          <p className="dropzone-title">
            {isLoading
              ? 'Lecture du classeur en cours…'
              : 'Glissez-déposez votre fichier .xlsx ici'}
          </p>
          <p className="dropzone-hint">
            Format accepté : classeur Excel <code>.xlsx</code> uniquement (à l’aveugle).
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isLoading}
            onClick={(e) => {
              e.stopPropagation();
              void handleOpenClick();
            }}
          >
            <Upload size={15} />
            Choisir un fichier .xlsx
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={handleInputChange}
          />
        </div>

        {errorMessage && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{errorMessage}</div>
          </div>
        )}

        <div className="guarantees-grid">
          <div className="guarantee-item">
            <strong>
              <Lock size={14} /> Aucune fuite réseau
            </strong>
            <p>Aucun serveur, aucune API, aucun suivi. Le fichier reste uniquement en mémoire.</p>
          </div>
          <div className="guarantee-item">
            <strong>
              <EyeOff size={14} /> Annotation à l’aveugle
            </strong>
            <p>Les fichiers <code>correspondance.json</code> et <code>.json</code> sont refusés.</p>
          </div>
          <div className="guarantee-item">
            <strong>
              <ShieldCheck size={14} /> Classeur intact
            </strong>
            <p>Feuille cachée <code>meta</code>, tableaux, validations et styles préservés à l’export.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
