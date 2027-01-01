/**
 * vault 추상화 — 웹/네이티브 공통 인터페이스.
 *
 * - 데스크톱 웹: File System Access API(`vault-fs.ts`)로 사용자가 고른 로컬 폴더에 저장.
 * - iOS 네이티브: 커스텀 플러그인 `VaultAccess`로 문서 피커에서 고른 폴더
 *   (예: iCloud Drive의 옵시디언 vault)에 보안 스코프 북마크로 접근해 저장.
 *
 * 호출부(App)는 어느 플랫폼인지 몰라도 `Vault`만 쓰면 된다.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { parseNote, serializeNote, type LocationNote } from '@geogiseo/core';
import {
  isFsAccessSupported,
  pickVault as pickWebVault,
  readAllNotes as readWebNotes,
  writeNote as writeWebNote,
  deleteNote as deleteWebNote,
  readPlaces as readWebPlaces,
  writePlaces as writeWebPlaces,
} from './vault-fs.js';
import type { PlacesFile } from './places.js';

export interface Vault extends PlacesFile {
  name: string;
  connect(): Promise<void>;
  readAll(force: boolean): Promise<{ notes: LocationNote[]; skipped: number }>;
  write(note: LocationNote, create: boolean): Promise<string>;
  delete(path: string): Promise<void>;
}

// --- 네이티브(iOS) 플러그인 브릿지 ---
type NoteWrite = { bookmark: string; path: string; content: string };

interface VaultAccessPlugin {
  pickFolder(): Promise<{ bookmark: string; name: string }>;
  checkFolder(options: { bookmark: string }): Promise<{ bookmark?: string }>;
  readNotes(options: { bookmark: string; useCache?: boolean; tasks?: boolean }): Promise<{
    skippedNoteCount?: number;
    notes: { path: string; content: string }[];
    bookmark?: string;
  }>;
  writeNote(options: NoteWrite & { keepBoth: true; tasks?: boolean; exclusive?: boolean }): Promise<{ bookmark?: string; filename: string }>;
  writeNote(options: NoteWrite): Promise<{ bookmark?: string }>;
  replaceWeekly(options: NoteWrite & { expected: string }): Promise<{ bookmark?: string }>;
  replaceTask(options: NoteWrite & { expected: string }): Promise<{ bookmark?: string }>;
  exportNote(file: { filename: string; content: string }): Promise<{ filename: string }>;
  deleteNote(options: { bookmark: string; path: string }): Promise<{ bookmark?: string }>;
  readPlaces(options: { bookmark: string }): Promise<{ content: string | null; bookmark?: string }>;
  readDPlusDay(options: { bookmark: string }): Promise<{ content: string; bookmark?: string }>;
  writePlaces(options: { bookmark: string; content: string }): Promise<{ bookmark?: string }>;
}

export const VaultAccess = registerPlugin<VaultAccessPlugin>('VaultAccess');

const BOOKMARK_KEY = 'geogiseo.vault.bookmark';
const NAME_KEY = 'geogiseo.vault.name';

/** 네이티브 백엔드. 북마크가 갱신되면 localStorage에 다시 저장한다. */
function nativeVault(initialBookmark: string, name: string): Vault {
  let bookmark = initialBookmark;
  const remember = (refreshed?: string) => {
    if (refreshed) {
      if (localStorage.getItem(BOOKMARK_KEY) === bookmark) localStorage.setItem(BOOKMARK_KEY, refreshed);
      bookmark = refreshed;
    }
  };
  return {
    name,
    async connect() {
      // 폴더 변경에 실패하면 이전 보관함의 재실행 경로를 유지한다.
      const res = await VaultAccess.checkFolder({ bookmark });
      bookmark = res.bookmark ?? bookmark;
      localStorage.setItem(BOOKMARK_KEY, bookmark);
      localStorage.setItem(NAME_KEY, name);
    },
    async readPlaces() {
      const res = await VaultAccess.readPlaces({ bookmark });
      remember(res.bookmark);
      return res.content;
    },
    async writePlaces(content) {
      const res = await VaultAccess.writePlaces({ bookmark, content });
      remember(res.bookmark);
    },
    async readAll(force) {
      const res = await VaultAccess.readNotes({ bookmark, useCache: !force });
      remember(res.bookmark);
      // frontmatter가 깨진 파일(비-GEOgiseo 노트 등)은 건너뛰고 나머지를 반환한다.
      let skipped = res.skippedNoteCount ?? 0;
      const notes = res.notes.flatMap((n) => {
        try {
          return [parseNote(n.content, n.path)];
        } catch (e) {
          skipped++;
          console.warn(`노트 파싱 실패, 건너뜀: ${n.path}`, e);
          return [];
        }
      });
      return { notes, skipped };
    },
    async write(note, create) {
      if (!note.path) throw new Error('note.path is required');
      const request = { bookmark, path: note.path, content: serializeNote(note) };
      // 목록을 읽는 중에도 디스크에서 충돌을 검사하고 실제 생성된 이름을 사용한다.
      if (create) {
        const res = await VaultAccess.writeNote({ ...request, keepBoth: true });
        remember(res.bookmark);
        return res.filename;
      }
      const res = await VaultAccess.writeNote(request);
      remember(res.bookmark);
      return note.path;
    },
    async delete(path) {
      const res = await VaultAccess.deleteNote({ bookmark, path });
      remember(res.bookmark);
    },
  };
}

/** 웹(File System Access API) 백엔드. */
function webVault(dir: Awaited<ReturnType<typeof pickWebVault>>, name: string): Vault {
  return {
    name,
    readPlaces: () => readWebPlaces(dir),
    writePlaces: (content) => writeWebPlaces(dir, content),
    async connect() {},
    readAll: async () => ({ notes: await readWebNotes(dir), skipped: 0 }),
    async write(note) {
      if (!note.path) throw new Error('note.path is required');
      await writeWebNote(dir, note);
      return note.path;
    },
    delete: (path) => deleteWebNote(dir, path),
  };
}

/** 현재 플랫폼에서 폴더 저장(vault)을 지원하는지. */
export function isVaultSupported(): boolean {
  return Capacitor.isNativePlatform() || isFsAccessSupported();
}

/** 폴더 선택 대화상자를 띄워 vault 핸들을 얻는다. (사용자 제스처 필요) */
export async function pickVault(): Promise<Vault> {
  if (Capacitor.isNativePlatform()) {
    const { bookmark, name } = await VaultAccess.pickFolder();
    return nativeVault(bookmark, name);
  }
  const dir = await pickWebVault();
  return webVault(dir, dir.name);
}

/**
 * 앱 재실행 시 저장해 둔 폴더를 자동 복원한다(네이티브 전용).
 * 웹은 File System Access 핸들을 영속화할 수 없어 항상 null.
 */
export function restoreVault(): Vault | null {
  if (!Capacitor.isNativePlatform()) return null;
  const bookmark = localStorage.getItem(BOOKMARK_KEY);
  if (!bookmark) return null;
  return nativeVault(bookmark, localStorage.getItem(NAME_KEY) ?? '폴더');
}
