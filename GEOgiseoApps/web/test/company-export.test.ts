import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  companyFileMarkdown, exportMemoToFiles, loadCompanyFileHistory, recordCompanyFile,
} from '../src/company-export.js';

const plugin = vi.hoisted(() => ({ exportNote: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin }));

const saved = new Map<string, string>();
const savedAt = new Date(2026, 11, 9, 14, 4, 5, 123);
const suffix = ' 1209-140405-123.md';
const filename = '테스트' + suffix;
const testFile = companyFileMarkdown('', '테스트', savedAt);
const defaultHeader = '---\n상태: 새로 들어옴\n---\n';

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
    const body = '\n# 매출검수 화면 수정 메모\n\n- [ ] 확인\n    추가 내용';
    expect(companyFileMarkdown('', body, savedAt)).toEqual({
      filename: '매출검수 화면 수정 메모' + suffix,
      content: defaultHeader + body + '\n',
    });
  });

  it('별도 제목은 파일명에 쓰고 본문에는 머리말을 붙인다', () => {
    expect(companyFileMarkdown('회의 #1', '결정 사항', savedAt)).toEqual({
      filename: '회의 1' + suffix,
      content: defaultHeader + '결정 사항\n',
    });
  });

  it('한글 파일명을 NFC로 정규화하고 금지 문자와 예약 이름을 처리한다', () => {
    const title = '매출검수 [회의] #1 / ^ \\ : * ? " < > |';
    expect(companyFileMarkdown(title.normalize('NFD'), '본문', savedAt).filename).toBe('매출검수 회의 1' + suffix);
    expect(companyFileMarkdown('Meeting Notes', '본문', savedAt).filename).toBe('Meeting Notes' + suffix);
    expect(companyFileMarkdown('CON', '본문', savedAt).filename).toBe('memo-CON' + suffix);
    expect(companyFileMarkdown('?. ', '본문', savedAt).filename).toBe('메모' + suffix);
    expect(companyFileMarkdown('메'.repeat(100), '본문', savedAt).filename).toBe('메'.repeat(78) + suffix);
  });

  it('같은 제목의 카드를 같은 초에 저장해도 저장 시각을 구분한다', () => {
    const next = new Date(savedAt.getTime() + 1);
    expect(companyFileMarkdown('테스트', '다른 내용', next).filename).toBe('테스트 1209-140405-124.md');
  });

  it.each(['새로 들어옴', '오늘', '나중에', '답 기다림'])('붙여 넣은 %s 상태와 선택 속성을 반영한다', status => {
    const body = `\r\n---\r\n상태: ${status}\r\n상대: 담당자\r\n기한: 2026-12-12\r\n---\r\n- 검수 화면 수정\r\n`;
    expect(companyFileMarkdown('', body, savedAt)).toEqual({
      filename: '검수 화면 수정' + suffix,
      content: `---\n상태: ${status}\n상대: 담당자\n기한: 2026-12-12\n---\n- 검수 화면 수정\r\n`,
    });
  });

  it('카드 머리말이 아닌 Markdown 구분선은 본문에 보존한다', () => {
    const body = '---\n회의 내용\n---\n- 확인\n';
    expect(companyFileMarkdown('회의', body).content).toBe(defaultHeader + body);
  });

  it('잘못 적은 상태나 기한이 포함된 카드는 내보내기 전에 오류를 표시한다', () => {
    expect(() => companyFileMarkdown('', '---\n상태: 오늘 할 일\n---\n본문')).toThrow('상태는');
    expect(() => companyFileMarkdown('', '---\n상태: 오늘\n기한: 12/12\n---\n본문')).toThrow('기한은');
    expect(() => companyFileMarkdown('', '---\n상태: 오늘\n본문')).toThrow('머리말을');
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
