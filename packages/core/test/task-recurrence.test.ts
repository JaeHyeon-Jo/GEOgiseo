import { describe, expect, it } from 'vitest';
import { nextRepeatOccurrence, recordTaskPerformance, updateTaskRepeatRule, type HolidayCalendar, type TaskRecurrence } from '../src/task-recurrence.js';
import { readTask, writeTask } from '../src/task.js';

const calendar: HolidayCalendar = {
  '2026': { '2026-12-25': '성탄절' },
  '2027': { '2027-01-01': '신정', '2027-03-01': '삼일절' },
};

describe('반복 할 일', () => {
  it('실제로 한 날부터 일·주·월·년 단위로 다음 날짜를 계산한다', () => {
    for (const [unit, day, expected] of [
      ['day', '2027-01-31', '2027-02-01'],
      ['week', '2027-01-31', '2027-02-07'],
      ['month', '2027-01-31', '2027-02-28'],
      ['year', '2024-02-29', '2025-02-28'],
    ] as const) {
      const repeat: TaskRecurrence = { rule: { kind: 'interval', every: 1, unit }, planFrom: '2023-01-01', records: [] };
      const recorded = recordTaskPerformance(repeat, day, '2027-01-31', {});
      expect(recorded.records).toEqual([day]);
      expect(nextRepeatOccurrence(recorded, {}).due).toBe(expected);
    }
  });

  it('말일과 지정일을 짧은 달에 맞추고 윤일을 보존한다', () => {
    const repeat: TaskRecurrence = { rule: { kind: 'monthly', day: 31, holidays: 'none' }, planFrom: '2028-02-01', records: [] };
    expect(nextRepeatOccurrence(repeat, {}).due).toBe('2028-02-29');
    expect(nextRepeatOccurrence({ ...repeat, rule: { ...repeat.rule, day: 'last' }, planFrom: '2027-02-01' }, {}).due).toBe('2027-02-28');
  });

  it('휴일 날짜를 전후 영업일로 옮기고 연도가 바뀌어도 해당 월의 회차를 유지한다', () => {
    const repeat: TaskRecurrence = { rule: { kind: 'monthly', day: 1, holidays: 'previous' }, planFrom: '2027-01-01', records: [] };
    expect(nextRepeatOccurrence(repeat, calendar)).toEqual({ nominal: '2027-01-01', due: '2026-12-31' });
    const recorded = recordTaskPerformance(repeat, '2026-12-30', '2026-12-31', calendar);
    expect(nextRepeatOccurrence(recorded, calendar)).toEqual({ nominal: '2027-02-01', due: '2027-02-01' });
    expect(nextRepeatOccurrence({ ...repeat, rule: { ...repeat.rule, holidays: 'next' } }, calendar).due).toBe('2027-01-04');
    expect(nextRepeatOccurrence(repeat, { '2027': calendar['2027']! }))
      .toEqual({ nominal: '2027-01-01', due: '', missingHolidayYear: '2026' });
  });

  it('연체 후 이미 지났거나 수행일과 겹치는 차례는 건너뛰고 기록을 하나만 남긴다', () => {
    const repeat: TaskRecurrence = { rule: { kind: 'monthly', day: 1, holidays: 'previous' }, planFrom: '2026-12-01', records: [] };
    const recorded = recordTaskPerformance(repeat, '2027-02-26', '2027-03-01', calendar);
    // 3월 1일이 휴일이라 2월 26일로 당겨진 회차도 이미 한 날짜와 겹친다.
    expect(nextRepeatOccurrence(recorded, calendar).due).toBe('2027-04-01');
    expect(recorded.records).toEqual(['2027-02-26']);
    expect(() => recordTaskPerformance(recorded, '2027-02-26', '2027-03-01', calendar)).toThrow('이미');
    expect(() => recordTaskPerformance(recorded, '2027-02-24', '2027-03-01', calendar)).toThrow('마지막');
    expect(() => recordTaskPerformance(recorded, '2027-03-02', '2027-03-01', calendar)).toThrow('오늘');
  });

  it('Markdown 한 장에 반복 계획과 실제 수행을 저장하고 이전 앱에서도 파일 전용으로 남긴다', () => {
    const repeat: TaskRecurrence = { rule: { kind: 'interval', unit: 'week', every: 2 }, planFrom: '2027-01-15', records: ['2027-01-01'] };
    const raw = '---\n상태: 오늘\ntags: [생활]\n---\n기존 기록';
    const card = readTask('필터.md', raw).card;
    const content = writeTask(raw, { ...card, id: '12345678-1234-4567-8910-123456789abc', repeat });
    expect(content).toContain('유형: 반복');
    expect(content).toContain('tags: [생활]');
    expect(readTask('필터.md', content)).toMatchObject({ card: { repeat, body: '기존 기록' }, fileOnly: true });
    expect(nextRepeatOccurrence(readTask('필터.md', content).card.repeat!, {}).due).toBe('2027-01-15');
  });

  it('주기를 편집하면 기존 수행 기록을 기준으로 날짜를 다시 계산한다', () => {
    const repeat: TaskRecurrence = { rule: { kind: 'interval', unit: 'week', every: 2 }, planFrom: '2027-01-15', records: ['2027-01-01'] };
    const edited = updateTaskRepeatRule(repeat, { kind: 'interval', unit: 'day', every: 4 });
    expect(nextRepeatOccurrence(edited, {}).due).toBe('2027-01-05');
    expect(edited.records).toEqual(repeat.records);
  });
});
