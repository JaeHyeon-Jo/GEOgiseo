import { intervalUnits, validTaskDate, type DPlusDayOrigin, type IntervalUnit, type RepeatRule } from '@geogiseo/core';

export const maximumDPlusDaySize = 5 * 1024 * 1024;

export interface DPlusDayActivity {
  id: string;
  name: string;
  due: string;
  records: string[];
  attention: boolean;
  waiting: boolean;
  hasCycle: boolean;
  transfer: {
    origin: DPlusDayOrigin;
    rule?: RepeatRule;
    nominal: string;
    lastClosed: string;
    firstDue: string;
    notes: string;
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidFile();
  return value as Record<string, unknown>;
}

function invalidFile() {
  return new Error('D+Day Drive 동기화 파일 또는 D+Day에서 내보낸 JSON을 확인해 주세요.');
}

function day(value: unknown): string {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || !validTaskDate(value)) throw invalidFile();
  return value;
}

function uuid(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : undefined;
}

function repeatRule(unit: unknown, count: unknown, adjustment: unknown): RepeatRule | undefined {
  if (typeof count !== 'number' || count < 1 || !Number.isSafeInteger(count)) return undefined;
  if (unit === 'fixedMonth' && count <= 32) {
    if (adjustment != null && !['none', 'previous', 'next'].includes(String(adjustment))) return undefined;
    return { kind: 'monthly', day: count === 32 ? 'last' : count,
      holidays: adjustment === 'previous' || adjustment === 'next' ? adjustment : 'none' };
  }
  if (intervalUnits.includes(unit as IntervalUnit)) return { kind: 'interval', every: count, unit: unit as IntervalUnit };
  return undefined;
}

export function parseDPlusDay(content: string) {
  const document = object(JSON.parse(content.replace(/^\uFEFF/, '')));
  const drive = document.format === 'dplusday-drive-sync' &&
    typeof document.version === 'number' && [1, 2, 3, 4].includes(document.version);
  const archive = document.format === 'dplusday-archive' && document.version === 1;
  if (!drive && !archive) throw invalidFile();
  const rows = drive ? object(document.snapshot).activities : document.activities;
  if (!Array.isArray(rows)) throw invalidFile();
  const activities: DPlusDayActivity[] = [];
  const ids = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const item = object(row);
    const records = item.records ?? [];
    if (!Array.isArray(records) || typeof item.name !== 'string' || !item.name.trim()) throw invalidFile();
    const entries = drive ? records.map(object) : [];
    // Earlier backup formats could contain activities intended for this iPhone only.
    if (item.reminderRecoveryOnly === true || item.healthDataIsLocalOnly === true || item.workoutKindRaw != null ||
        item.workoutLinkedAt != null || (Array.isArray(item.handledWorkoutIDs) && item.handledWorkoutIDs.length > 0) ||
        (item.handledWorkouts != null && Object.keys(object(item.handledWorkouts)).length > 0) ||
        entries.some(record => record.sourceRaw === 'health' || record.healthWorkoutID != null || record.healthSourceName != null)) continue;
    const days = [...new Set((drive ? entries.map(record => record.dayISO) : records).map(day))].sort();
    if (days.includes('')) throw invalidFile();
    const id = String((drive ? item.id : item.activityID) ?? index);
    if (ids.has(id)) throw invalidFile();
    ids.add(id);
    // Read the dates recorded by D+Day. Its recurrence and holiday rules remain in that app.
    const firstDue = day(drive ? item.firstDueDayISO : item.firstDueDay);
    const due = day(item.pendingDueDayISO) || day(item.rescheduledDayISO) || (!days.length ? firstDue : '');
    const cycle = !drive && item.cycle != null ? object(item.cycle) : undefined;
    const rule = drive ? repeatRule(item.cycleUnitRaw, item.cycleValue, item.cycleHolidayAdjustmentRaw) :
      repeatRule(cycle?.unit, cycle?.value, cycle?.holidayAdjustment);
    const activityId = uuid(drive ? item.id : item.activityID);
    const last = days.at(-1);
    const closed = entries.find(record => record.dayISO === last && record.scheduledCycleValue === item.cycleValue);
    const archivedDays = item.scheduledDays && typeof item.scheduledDays === 'object' ? object(item.scheduledDays) : {};
    const origin: DPlusDayOrigin = {
      key: activityId ?? 'name:' + item.name.trim().normalize('NFC').toLowerCase(),
      activityId, occurrenceId: uuid(item.pendingOccurrenceID),
      itemId: typeof item.pendingReminderID === 'string' && item.pendingReminderID ? item.pendingReminderID : undefined,
      needsReview: drive && (item.unconfirmedOccurrenceID != null || item.pendingMissingSince != null) ? true : undefined,
      tags: Array.isArray(item.tags) ? item.tags.filter((tag): tag is string => typeof tag === 'string') : undefined,
    };
    activities.push({
      id, name: item.name, due, records: days,
      attention: drive && (item.unconfirmedOccurrenceID != null || item.pendingMissingSince != null),
      waiting: !days.length && !due, hasCycle: drive ? item.cycleUnitRaw != null : item.cycle != null,
      transfer: {
        origin, rule, firstDue, nominal: day(item.rescheduledBaseDayISO),
        lastClosed: day(drive ? closed?.scheduledDayISO : last && archivedDays[last]),
        notes: typeof item.notes === 'string' ? item.notes : '',
      },
    });
  }
  // Drive uses Foundation's default JSON coding for Date: seconds since 2001-01-01.
  const savedAt = drive && typeof document.savedAt === 'number' ? new Date((document.savedAt + 978307200) * 1000)
    : archive && typeof document.exportedAt === 'string' ? new Date(document.exportedAt) : null;
  return { activities, savedAt: savedAt && Number.isFinite(savedAt.getTime()) ? savedAt : null };
}

const dayMs = 86_400_000;

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

export function performedIntervals(records: string[], today: string) {
  const days = records.filter(value => value <= today).slice(-13);
  return days.slice(1).map((end, index) => {
    const start = days[index]!;
    return { start, end, days: daysBetween(start, end) };
  });
}

export type ActivityGroup = '확인 필요' | '챙길 때가 된 일' | '오랜만에 살펴볼 일' | '첫 기록 대기' | '오늘 남긴 기록' | '다른 활동';

export function groupDPlusDay(activities: DPlusDayActivity[], today: string) {
  const groups: Record<ActivityGroup, DPlusDayActivity[]> = {
    '확인 필요': [], '챙길 때가 된 일': [], '오랜만에 살펴볼 일': [], '첫 기록 대기': [], '오늘 남긴 기록': [], '다른 활동': [],
  };
  for (const activity of activities) {
    const last = activity.records.filter(value => value <= today).at(-1);
    if (activity.attention) groups['확인 필요'].push(activity);
    else if (last === today) groups['오늘 남긴 기록'].push(activity);
    else if (activity.due && daysBetween(today, activity.due) <= 7) groups['챙길 때가 된 일'].push(activity);
    else if (activity.waiting) groups['첫 기록 대기'].push(activity);
    else if (!activity.hasCycle && !activity.due && last) {
      const intervals = performedIntervals(activity.records, today).slice(-6);
      const revisit = intervals.length >= 2 ? Math.ceil(1.5 * intervals.reduce((sum, item) => sum + item.days, 0) / intervals.length) : 30;
      groups[daysBetween(last, today) >= revisit ? '오랜만에 살펴볼 일' : '다른 활동'].push(activity);
    } else groups['다른 활동'].push(activity);
  }
  groups['챙길 때가 된 일'].sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name, 'ko'));
  return groups;
}
