import { beforeEach, describe, expect, it, vi } from 'vitest';
import { companyMarkdown, exportMemoToFiles, pickCompanyFolder, restoreCompanyFolder, writeCompanyMemo } from '../src/company-export.js';

const { plugin, getPlatform } = vi.hoisted(() => ({
  plugin: { pickFolder: vi.fn(), writeNote: vi.fn(), exportNote: vi.fn() },
  getPlatform: vi.fn(() => 'ios'),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform }, registerPlugin: () => plugin }));

const saved = new Map<string, string>();
const testFile = { filename: '테스트.md', content: '테스트\n' };

beforeEach(() => {
  vi.resetAllMocks();
  getPlatform.mockReturnValue('ios');
  saved.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

describe('회사 메모 Markdown', () => {
  it('제목 없는 메모는 첫 줄로 파일명을 만들고 Markdown 본문을 보존한다', () => {
    const body = '테스트\n\n- [ ] 확인\n    추가 내용';
    expect(companyMarkdown('', body)).toEqual({ filename: '테스트.md', content: body + '\n' });
  });

  it('별도 제목을 Markdown 제목으로 추가하고 이미 본문에 있으면 중복시키지 않는다', () => {
    expect(companyMarkdown('회의 #1', '결정 사항').content).toBe('# 회의 \\#1\n\n결정 사항\n');
    expect(companyMarkdown('회의 #1', '# 회의 #1\n\n결정 사항').content).toBe('# 회의 #1\n\n결정 사항\n');
  });

  it('Windows 예약 이름과 분해된 한글 파일명을 처리한다', () => {
    expect(companyMarkdown('CON', '내용').filename).toBe('memo-con.md');
    expect(companyMarkdown('', '테스트'.normalize('NFD')).filename).toBe('테스트.md');
  });
});

describe('회사 폴더의 별도 저장 권한', () => {
  it('선택과 갱신 뒤에도 개인 및 문서 폴더를 건드리지 않고 회사 폴더를 복원한다', async () => {
    saved.set('geogiseo.vault.bookmark', 'personal');
    saved.set('geogiseo.reader.bookmark', 'reader');
    plugin.pickFolder.mockResolvedValue({ name: '업무 인박스', bookmark: 'company' });
    await pickCompanyFolder();
    const restored = restoreCompanyFolder();
    expect(restored).toEqual({ name: '업무 인박스', bookmark: 'company' });
    if (!restored) throw new Error('회사 폴더 복원 실패');

    plugin.writeNote.mockResolvedValue({ filename: '테스트-2.md', bookmark: 'updated' });
    await expect(writeCompanyMemo(restored, testFile)).resolves.toBe('테스트-2.md');
    expect(plugin.writeNote).toHaveBeenCalledWith({
      bookmark: 'company', path: '테스트.md', content: '테스트\n', keepBoth: true,
    });
    expect(restoreCompanyFolder()).toEqual({ name: '업무 인박스', bookmark: 'updated' });
    expect(saved.get('geogiseo.vault.bookmark')).toBe('personal');
    expect(saved.get('geogiseo.reader.bookmark')).toBe('reader');
  });

  it('파일 앱으로 건별 내보내기를 해도 저장된 폴더를 바꾸지 않는다', async () => {
    plugin.exportNote.mockResolvedValue({ filename: '테스트.md' });
    await expect(exportMemoToFiles(testFile)).resolves.toBe('테스트.md');
    expect(plugin.exportNote).toHaveBeenCalledWith(testFile);
    expect(saved.size).toBe(0);
  });
});
