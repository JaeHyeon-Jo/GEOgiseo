import type { CompanyMarkdownFile } from './company-export.js';

export type SavedCompanyFile = {
  filename: string;
  savedAt: number;
  title?: string;
  content?: string;
};

const historyKey = 'geogiseo.company.files';
const storeName = 'files';

export function loadLegacyCompanyFileHistory(): SavedCompanyFile[] {
  try {
    const entries = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    return Array.isArray(entries) ? entries.filter(entry =>
      typeof entry?.filename === 'string' && Number.isFinite(entry.savedAt),
    ) : [];
  } catch {
    return [];
  }
}

function openCompanyHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(historyKey, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadCompanyFileHistory(): Promise<SavedCompanyFile[]> {
  const db = await openCompanyHistory();
  try {
    const entries = await new Promise<SavedCompanyFile[]>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return [...entries.reverse(), ...loadLegacyCompanyFileHistory()].sort((a, b) => b.savedAt - a.savedAt);
  } finally {
    db.close();
  }
}

export async function recordCompanyFile(file: CompanyMarkdownFile): Promise<void> {
  const entry = { ...file, savedAt: Date.now() };
  const db = await openCompanyHistory();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore(storeName).add(entry);
    });
  } finally {
    db.close();
  }
}
