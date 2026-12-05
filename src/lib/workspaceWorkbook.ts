import type { WorkbookSchemaId } from '../types/annotation';

interface StoredWorkbook {
  fileName: string;
  rawBuffer: ArrayBuffer;
  draftKey: string;
}

const DATABASE = 'uidt-annotation';
const STORE = 'workbooks';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runStoreTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export async function readOpenWorkbook(schema: WorkbookSchemaId): Promise<StoredWorkbook | undefined> {
  if (!globalThis.indexedDB) return undefined;
  return runStoreTransaction('readonly', (store) => store.get(schema));
}

export async function saveOpenWorkbook(schema: WorkbookSchemaId, workbook: StoredWorkbook): Promise<void> {
  await runStoreTransaction('readwrite', (store) => store.put(workbook, schema));
}

export async function clearOpenWorkbook(schema: WorkbookSchemaId, draftKey: string): Promise<void> {
  await runStoreTransaction('readwrite', (store) => {
    const request: IDBRequest<StoredWorkbook | undefined> = store.get(schema);
    request.onsuccess = () => {
      if (request.result?.draftKey === draftKey) store.delete(schema);
    };
    return request;
  });
}
