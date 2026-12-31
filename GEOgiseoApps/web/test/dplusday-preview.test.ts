import { describe, expect, it } from 'vitest';
import { groupDPlusDay, parseDPlusDay, performedIntervals } from '../src/dplusday-preview.js';

const drive = (activities: object[], version = 4) =>
  JSON.stringify({ format: 'dplusday-drive-sync', version, savedAt: 0, snapshot: { activities } });
const today = '2026-12-31';

describe('D+Day 오늘 보기', () => {
  it('Drive 파일에 들어 있는 예정일로 오늘 카드에 올리고 수행 사이의 간격만 계산한다', () => {
    const { activities, savedAt } = parseDPlusDay(drive([
      { id: 'a', name: '교체', cycleUnitRaw: 'week', pendingDueDayISO: '2027-01-07',
        records: [{ dayISO: '2026-12-30' }, { dayISO: '2026-12-14' }, { dayISO: '2026-12-19' }] },
      { id: 'b', name: '청소', pendingDueDayISO: '2026-12-29', records: [{ dayISO: today }] },
      { id: 'c', name: '세탁', pendingDueDayISO: '2027-01-08' },
      { id: 'd', name: '예약', unconfirmedOccurrenceID: 'occurrence' },
      { id: 'e', name: '첫 기록' },
    ]));
    expect(savedAt?.toISOString()).toBe('2001-01-01T00:00:00.000Z');
    const groups = groupDPlusDay(activities, today);
    expect(groups['챙길 때가 된 일'].map(item => item.id)).toEqual(['a']);
    expect(groups['오늘 남긴 기록'].map(item => item.id)).toEqual(['b']);
    expect(groups['다른 활동'].map(item => item.id)).toEqual(['c']);
    expect(groups['확인 필요'].map(item => item.id)).toEqual(['d']);
    expect(groups['첫 기록 대기'].map(item => item.id)).toEqual(['e']);
    expect(performedIntervals(activities[0]!.records, today).map(interval => interval.days)).toEqual([5, 11]);
  });

  it('내보낸 JSON에서 다음 날짜를 추정하지 않고 기록만 읽는다', () => {
    const { activities } = parseDPlusDay(JSON.stringify({
      format: 'dplusday-archive', version: 1, activities: [
        { name: '기록', records: ['2026-10-20', '2026-10-29', '2026-11-11'] },
        { name: '반복', cycle: { value: 1, unit: 'month' }, records: ['2026-12-25'] },
        { name: '처음', firstDueDay: '2027-01-02', records: [] },
      ],
    }));
    expect(activities.map(item => item.due)).toEqual(['', '', '2027-01-02']);
    expect(groupDPlusDay(activities, today)['오랜만에 살펴볼 일'][0]?.name).toBe('기록');
  });

  it('건강 앱에서 나온 기기 전용 활동을 숨기고 잘못된 버전과 날짜를 거부한다', () => {
    const { activities } = parseDPlusDay(drive([
      { id: 'a', name: '건강', records: [{ dayISO: today, sourceRaw: 'health' }] },
      { id: 'b', name: '운동', healthDataIsLocalOnly: true },
      { id: 'c', name: '일반' },
    ], 2));
    expect(activities.map(item => item.id)).toEqual(['c']);
    expect(() => parseDPlusDay(drive([], 99))).toThrow();
    expect(() => parseDPlusDay(drive([{ id: 'd', name: '오류', pendingDueDayISO: '2027-02-30' }]))).toThrow();
  });
});
