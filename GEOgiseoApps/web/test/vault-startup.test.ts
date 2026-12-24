import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseNote } from '@geogiseo/core';
import { NoteScan } from '../src/notes.js';
import { pickVault, restoreVault } from '../src/vault.js';

const plugin = vi.hoisted(() => ({
  pickFolder: vi.fn(), checkFolder: vi.fn(), readNotes: vi.fn(), writeNote: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true }, registerPlugin: () => plugin,
}));

describe('iPhone 보관함 복원', () => {
  beforeEach(() => {
    const store = new Map([['geogiseo.vault.bookmark', 'old'], ['geogiseo.vault.name', '개인']]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

  it('전체 목록 없이 권한을 확인하고 갱신한 북마크를 사용한다', async () => {
    const vault = restoreVault()!;
    plugin.checkFolder.mockResolvedValue({ bookmark: 'updated' });
    await vault.connect();
    expect(plugin.readNotes).not.toHaveBeenCalled();
    plugin.readNotes.mockResolvedValue({ notes: [], skippedNoteCount: 2 });
    expect(await restoreVault()!.readAll(false)).toEqual({ notes: [], skipped: 2 });
    expect(plugin.readNotes).toHaveBeenCalledWith({ bookmark: 'updated', useCache: true });
    await vault.readAll(true);
    expect(plugin.readNotes).toHaveBeenLastCalledWith({ bookmark: 'updated', useCache: false });
  });

  it('접근할 수 없는 폴더를 선택해도 이전 연결은 유지한다', async () => {
    plugin.pickFolder.mockResolvedValue({ bookmark: 'denied', name: '다른 폴더' });
    plugin.checkFolder.mockRejectedValueOnce(new Error('권한 없음')).mockResolvedValue({});
    const target = await pickVault();
    await expect(target.connect()).rejects.toThrow('권한 없음');
    const old = restoreVault()!;
    expect(old.name).toBe('개인');
    await old.connect();
    expect(plugin.checkFolder).toHaveBeenLastCalledWith({ bookmark: 'old' });
  });

  it('목록보다 먼저 저장해도 동명 파일을 보호하고 실제 생성된 경로를 편집한다', async () => {
    const vault = restoreVault()!;
    let finish!: (value: unknown) => void;
    plugin.readNotes.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const reading = vault.readAll(false);
    const note = parseNote('새 메모', '집.md');
    plugin.writeNote.mockResolvedValueOnce({ filename: '집-2.md' }).mockResolvedValueOnce({});
    const path = await vault.write(note, true);
    expect(plugin.writeNote).toHaveBeenCalledWith(expect.objectContaining({ keepBoth: true, path: '집.md' }));
    expect(path).toBe('집-2.md');
    const scan = new NoteScan(p => p.normalize('NFC'));
    scan.record(path, { ...note, path });
    const edit = parseNote('편집', path);
    await vault.write(edit, false);
    expect(plugin.writeNote.mock.lastCall![0]).not.toHaveProperty('keepBoth');
    expect(plugin.writeNote.mock.lastCall![0].path).toBe(path);
    scan.record(path, edit);
    finish({ notes: [{ path: '집.md', content: '원본' }, { path: path.normalize('NFD'), content: '이전' }] });
    const merged = scan.merge((await reading).notes);
    expect(merged.map(n => n.body)).toEqual(['원본', '편집']);
    expect(merged[1]?.path).toBe(path.normalize('NFD'));
  });

  it('느리게 도착한 빈 목록도 새 저장을 지우지 않고 삭제된 항목을 되살리지 않는다', () => {
    const scan = new NoteScan(p => p.normalize('NFC'));
    const note = parseNote('신규', '신규.md');
    scan.record('신규.md', note);
    expect(scan.merge([])).toEqual([note]);
    scan.record('삭제.md', null);
    const old = [parseNote('삭제', '삭제.md'.normalize('NFD')), parseNote('대기', '대기.md')];
    expect(scan.merge(old, '대기.md')).toEqual([note]);
    scan.record('신규.md', null);
    expect(scan.merge([note])).toEqual([]);
  });
});
