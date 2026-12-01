interface OpenFilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FileSystemFileHandle[]>;
}

export function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire le fichier en mémoire.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Erreur lors de la lecture du fichier.'));
    };
    reader.readAsArrayBuffer(file);
  });
}

export function hasFileSystemAccessPicker(): boolean {
  return typeof (window as OpenFilePickerWindow).showOpenFilePicker === 'function';
}

export async function pickFileWithSystemAccess(): Promise<File | null> {
  const picker = (window as OpenFilePickerWindow).showOpenFilePicker;
  if (!picker) return null;

  const handles = await picker({
    multiple: false,
    types: [
      {
        description: 'Feuille d’annotation Excel (.xlsx)',
        accept: {
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
        },
      },
    ],
  });

  const handle = handles[0];
  if (!handle) return null;
  return handle.getFile();
}

export function downloadWorkbookBytes(bytes: Uint8Array, fileName: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
