import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  companyFileMarkdown, exportMemoToFiles, loadCompanyFileHistory, recordCompanyFile,
} from '../src/company-export.js';

const plugin = vi.hoisted(() => ({ exportNote: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));

const saved = new Map<string, string>();
const savedAt = new Date('2026-12-03T08:17:00.123Z');
const filename = 'memo-2026-12-03T08-17-00-123Z.md';
const testFile = companyFileMarkdown('', '테스트', savedAt);

beforeEach(() => {
  vi.resetAllMocks();
  saved.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

describe('회사 메모 Markdown', () => {
  it('제목 없는 메모는 첫 줄로 파일명을 만들고 Markdown 본문을 보존한다', () => {
    const body = 'Meeting notes\n\n- [ ] 확인\n    추가 내용';
    expect(companyFileMarkdown('', body, savedAt)).toEqual({ filename: 'meeting-notes.md', content: body + '\n' });
  });

  it('별도 제목을 Markdown 제목으로 추가하고 이미 본문에 있으면 중복시키지 않는다', () => {
    expect(companyFileMarkdown('회의 #1', '결정 사항', savedAt).content).toBe('# 회의 \\#1\n\n결정 사항\n');
    expect(companyFileMarkdown('회의 #1', '# 회의 #1\n\n결정 사항', savedAt).content).toBe('# 회의 #1\n\n결정 사항\n');
  });

  it('회사 파일명은 한글 제목의 정규화 형태와 무관하고 제목과 본문을 보존한다', () => {
    const title = '회의 메모';
    const body = '결정 사항\n\n- [ ] 확인';
    for (const form of ['NFC', 'NFD'] as const) {
      const originalTitle = title.normalize(form);
      expect(companyFileMarkdown(originalTitle, body, savedAt)).toEqual({
        filename, content: `# ${originalTitle}\n\n${body}\n`,
      });
    }
    expect(testFile).toEqual({ filename, content: '테스트\n' });
  });

  it('이미 호환되는 파일명과 Windows 예약 이름 처리를 유지한다', () => {
    expect(companyFileMarkdown('Meeting Notes', '본문', savedAt).filename).toBe('meeting-notes.md');
    expect(companyFileMarkdown('CON', '본문', savedAt).filename).toBe('memo-con.md');
  });
});

describe('회사 파일의 건별 내보내기', () => {
  it('시스템 저장 화면에 한 파일을 보내고 실제 저장된 이름을 돌려받는다', async () => {
    const savedFilename = filename.replace(/\.md$/, '-2.md');
    plugin.exportNote.mockResolvedValue({ filename: savedFilename });
    await expect(exportMemoToFiles(testFile)).resolves.toBe(savedFilename);
    expect(plugin.exportNote).toHaveBeenCalledWith(testFile);
    expect(loadCompanyFileHistory()).toEqual([]);
    recordCompanyFile(savedFilename);
    expect(loadCompanyFileHistory()).toEqual([{ filename: savedFilename, savedAt: expect.any(Number) }]);
  });
});
