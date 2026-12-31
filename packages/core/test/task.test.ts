import { describe, expect, it } from 'vitest';
import { readTask, validTaskDate, writeTask } from '../src/task.js';

const id = '12345678-1234-4567-8910-123456789abc';

describe('옵시디언 할 일 카드', () => {
  it('오늘 탭 형식의 파일명을 읽고 다른 속성, 줄바꿈과 본문은 보존한다', () => {
    const extra = '# 메모\r\ntags:\r\n  - 업무\r\ncustom: "보존" # 주석\r\n';
    const body = '\r\n# 자료\r\n[[회의록]]\r\n---\r\n- [ ] 확인';
    const original = '\uFEFF---\r\n상태: 답 기다림\r\n상대: 담당자\r\n기한: 2028-02-29\r\n' + extra + '---\r\n' + body;
    const { card, candidate } = readTask('작업/요청 1209-140405-123.md', original);
    expect(candidate).toBe(false);
    expect(card).toMatchObject({ title: '요청', status: '답 기다림', due: '2028-02-29', person: '담당자', body });
    const saved = writeTask(original, { ...card, id, status: '완료', due: '', person: '' });
    expect(saved.startsWith('\uFEFF---\r\n상태: 완료\r\n' + extra)).toBe(true);
    expect(saved.endsWith('---\r\n' + body)).toBe(true);
    expect(saved).not.toContain('기한:');
    expect(saved).not.toContain('상대:');
    expect(writeTask(saved, readTask('이동.md', saved).card)).toEqual(saved);
  });

  it('일반 메모에 상태를 붙이고 이름을 바꿔도 ID와 제목을 유지한다', () => {
    const original = '본문\n---\n내용\n---\n';
    const { card, candidate } = readTask('메모.md', original);
    expect(candidate).toBe(true);
    const title = '발표: #1 "자료" $&';
    const saved = writeTask(original, { ...card, title, id });
    expect(saved.startsWith('---\n상태: 새로 들어옴\n')).toBe(true);
    expect(readTask('변경.md', saved)).toMatchObject({ candidate: false, card: { title, id, body: original } });
  });

  it('속성을 바꿀 때 따옴표 안의 #과 뒤에 붙은 주석을 구분한다', () => {
    const source = '---\n상태: 오늘 # 단계\ntitle: "계획 #1" # 제목\n---\n';
    const saved = writeTask(source, { ...readTask('계획.md', source).card, id, title: '완성', status: '완료' });
    expect(saved).toContain('상태: 완료 # 단계\ntitle: 완성 # 제목\n');
  });

  it.each(['---\n상태: 오늘', '---\n상태: 검토중\n---', '---\n상태: 오늘\n기한: 2026-02-29\n---',
    '---\n상태: 오늘\ntask_id: 잘못된 값\n---', '---\n상태: 오늘\nreminder_sync: {}\n---',
    '---\n상태: 오늘\n상태: 완료\n---'])('불완전한 카드 거부 %s', raw => {
    expect(() => readTask('x.md', raw)).toThrow();
  });

  it('작업 기한은 날짜만 허용한다', () => {
    expect(validTaskDate('')).toBe(true);
    expect(validTaskDate('2026-12-01T00:00:00Z')).toBe(false);
    expect(validTaskDate('2026-04-31')).toBe(false);
    expect(validTaskDate('2028-02-29')).toBe(true);
  });
});
