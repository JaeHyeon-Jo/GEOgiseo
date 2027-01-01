import type { ReminderPair } from './task-reminders.js';
import { Capacitor } from '@capacitor/core';
import { readTask, writeTask, type TaskCard } from '@geogiseo/core';
import { cardFilename } from './company-export.js';
import { readMarkdown, replaceMarkdown, type ReadingDocument } from './reading-folder.js';
import { VaultAccess } from './vault.js';
import { pickVault } from './vault-fs.js';

export interface TaskFolder {
  pair?: ReminderPair;
  rememberPair?(pair: ReminderPair): void;
  name: string;
  read(): Promise<{ documents: ReadingDocument[]; skipped: number }>;
  create(path: string, content: string, exclusive?: boolean): Promise<string>;
  replace(path: string, expected: string, content: string): Promise<void>;
}

export interface TaskFile extends ReadingDocument {
  candidate: boolean;
  fileOnly: boolean;
  externalOwner: boolean;
  card: TaskCard;
}

export async function loadTasks(folder: TaskFolder) {
  const result = await folder.read();
  let skipped = result.skipped;
  const files: TaskFile[] = [];
  for (const doc of result.documents) {
    try { files.push({ ...doc, ...readTask(doc.path, doc.content) }); }
    catch { skipped++; }
  }
  return { files, skipped };
}

function taskId() {
  // iOS 15.0의 WebKit도 지원한다.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export async function saveTask(folder: TaskFolder, card: TaskCard, base?: TaskFile, fixedPath?: string): Promise<TaskFile> {
  const content = writeTask(base?.content ?? '', { ...card, id: card.id || taskId() });
  if (new Blob([content]).size > 5 * 1024 * 1024) throw new Error('파일은 5MB까지 저장할 수 있어요.');
  if (base && base.content !== content) await folder.replace(base.path, base.content, content);
  const path = base?.path ?? await folder.create(fixedPath ?? cardFilename(card.title, new Date(), true), content, !!fixedPath);
  return { path, content, ...readTask(path, content) };
}

const key = 'geogiseo.tasks.folder';

function nativeFolder(name: string, initial: string, pair?: ReminderPair): TaskFolder {
  let bookmark = initial;
  function remember(updated?: string) {
    bookmark = updated ?? bookmark;
    localStorage.setItem(key, JSON.stringify({ name, bookmark, pair }));
  }
  return {
    name,
    get pair() { return pair; },
    rememberPair(next) {
      localStorage.setItem(key, JSON.stringify({ name, bookmark, pair: next }));
      pair = next;
    },
    async read() {
      const result = await VaultAccess.readNotes({ bookmark, tasks: true });
      remember(result.bookmark);
      return { documents: result.notes, skipped: result.skippedNoteCount ?? 0 };
    },
    async replace(path, expected, content) {
      const result = await VaultAccess.replaceTask({ bookmark, path, expected, content });
      remember(result.bookmark);
    },
    async create(path, content, exclusive) {
      const result = await VaultAccess.writeNote({ bookmark, path, content, keepBoth: true, exclusive, tasks: true });
      remember(result.bookmark);
      return result.filename;
    },
  };
}

export function restoreTaskFolder(): TaskFolder | null {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (saved?.bookmark && saved.name) return nativeFolder(saved.name, saved.bookmark, saved.pair);
  } catch { /* 손상된 설정은 폴더를 다시 선택해 복구한다. */ }
  return null;
}

export async function pickTaskFolder(): Promise<TaskFolder> {
  if (Capacitor.isNativePlatform()) {
    const { name, bookmark } = await VaultAccess.pickFolder();
    return nativeFolder(name, bookmark);
  }
  const root = await pickVault();
  return {
    name: root.name,
    read: () => readMarkdown(root, false),
    replace: (path, expected, content) => replaceMarkdown(root, path, expected, content),
    async create(path, content) {
      try {
        await root.getFileHandle(path);
        throw new Error('같은 이름의 파일이 있어요. 다시 저장해 주세요.');
      } catch (e) {
        if ((e as Error).name !== 'NotFoundError') throw e;
      }
      const handle = await root.getFileHandle(path, { create: true });
      const stream = await handle.createWritable();
      try {
        if ((await handle.getFile()).size) throw new Error('파일이 이미 있어요. 다시 저장해 주세요.');
        await stream.write(content);
        await stream.close();
      } catch (error) { await stream.abort().catch(() => {}); throw error; }
      return path;
    },
  };
}
