import { validTaskDate } from './task-date.js';

export const intervalUnits = ['day', 'week', 'month', 'year'] as const;
export type IntervalUnit = typeof intervalUnits[number];
export type HolidayPolicy = 'none' | 'previous' | 'next';

export type RepeatRule =
  | { kind: 'interval'; every: number; unit: IntervalUnit }
  | { kind: 'monthly'; day: number | 'last'; holidays: HolidayPolicy };

export interface TaskRecurrence {
  rule: RepeatRule;
  planFrom: string;
  records: string[];
  dueOverride?: string;
}

export type HolidayCalendar = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface RepeatOccurrence {
  nominal: string;
  due: string;
  missingHolidayYear?: string;
}

function checkedDay(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && validTaskDate(value);
}

export function checkTaskRecurrence(value: TaskRecurrence): TaskRecurrence {
  if (!value || !value.rule || typeof value.planFrom !== 'string' || !validTaskDate(value.planFrom) ||
      (value.dueOverride !== undefined && (!value.planFrom || !checkedDay(value.dueOverride))) || !Array.isArray(value.records) ||
      value.records.some((day, i) => !checkedDay(day) || (i > 0 && value.records[i - 1]! >= day))) {
    throw new Error('반복 일정의 기준일과 수행 기록을 확인해 주세요.');
  }
  const { rule, planFrom, records, dueOverride } = value;
  const dates = { planFrom, records: [...records], ...(dueOverride ? { dueOverride } : {}) };
  if (rule.kind === 'interval' && intervalUnits.includes(rule.unit) &&
      Number.isSafeInteger(rule.every) && rule.every > 0) {
    return { rule: { kind: rule.kind, every: rule.every, unit: rule.unit }, ...dates };
  }
  if (rule.kind === 'monthly' && ['none', 'previous', 'next'].includes(rule.holidays) &&
      (rule.day === 'last' || (Number.isInteger(rule.day) && rule.day >= 1 && rule.day <= 31))) {
    return { rule: { kind: rule.kind, day: rule.day, holidays: rule.holidays }, ...dates };
  }
  throw new Error('반복 주기를 확인해 주세요.');
}

function dateResult(date: Date): string {
  const day = date.toISOString().split('T')[0]!;
  if (!checkedDay(day)) throw new Error('다음 차례가 지원하는 날짜 범위를 벗어났어요.');
  return day;
}

function addDays(day: string, amount: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return dateResult(date);
}

function monthDay(day: string, monthOffset: number, target: number | 'last') {
  const date = new Date(day.slice(0, 7) + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + monthOffset + 1, 0);
  if (target !== 'last') date.setUTCDate(Math.min(target, date.getUTCDate()));
  return dateResult(date);
}

function intervalAfter(day: string, rule: Extract<RepeatRule, { kind: 'interval' }>) {
  if (rule.unit === 'month' || rule.unit === 'year') {
    const amount = rule.unit === 'year' ? rule.every * 12 : rule.every;
    return monthDay(day, amount, Number(day.slice(8)));
  }
  return addDays(day, rule.every * (rule.unit === 'week' ? 7 : 1));
}

export function updateTaskRepeatRule(repeat: TaskRecurrence, rule: RepeatRule): TaskRecurrence {
  const last = repeat.records.at(-1);
  if (!last) return { ...repeat, rule, dueOverride: undefined };
  if (rule.kind === 'interval') {
    return { ...repeat, rule, planFrom: intervalAfter(last, rule), dueOverride: undefined };
  }
  const sameDay = repeat.rule.kind === 'monthly' && repeat.rule.day === rule.day;
  return { ...repeat, rule, planFrom: sameDay ? repeat.planFrom : addDays(last, 1), dueOverride: undefined };
}

export function nextRepeatOccurrence(repeat: TaskRecurrence, calendar: HolidayCalendar): RepeatOccurrence {
  const { rule, planFrom } = repeat;
  if (!planFrom || rule.kind === 'interval') return { nominal: planFrom, due: repeat.dueOverride ?? planFrom };
  const last = repeat.records.at(-1);
  const start = last && planFrom <= last ? addDays(last, 1) : planFrom;
  let nominal = monthDay(start, 0, rule.day);
  if (nominal < start) nominal = monthDay(start, 1, rule.day);
  if (repeat.dueOverride) return { nominal, due: repeat.dueOverride };
  if (rule.holidays === 'none') return { nominal, due: nominal };

  // Keep the nominal month when a holiday moves the visible due date into another month.
  for (let month = 0; month < 12; month++) {
    let due = nominal;
    for (let step = 0; step < 40; step++) {
      const year = due.slice(0, 4);
      const holidays = calendar[year];
      if (!holidays) return { nominal, due: '', missingHolidayYear: year };
      const weekday = new Date(due + 'T00:00:00Z').getUTCDay();
      if (weekday !== 0 && weekday !== 6 && !holidays[due]) {
        if (!last || due > last) return { nominal, due };
        break;
      }
      due = addDays(due, rule.holidays === 'previous' ? -1 : 1);
    }
    nominal = monthDay(nominal, 1, rule.day);
  }
  throw new Error('다음 영업일을 확인할 수 없어요.');
}

export function recordTaskPerformance(repeat: TaskRecurrence, day: string, today: string, calendar: HolidayCalendar): TaskRecurrence {
  checkTaskRecurrence(repeat);
  if (!checkedDay(day) || day > today) throw new Error('오늘까지의 수행일을 선택해 주세요.');
  const last = repeat.records.at(-1);
  if (last === day) throw new Error('이 날짜에 이미 수행 기록이 있어요.');
  if (last && day < last) throw new Error('마지막 수행일보다 나중 날짜를 선택해 주세요.');
  const { rule } = repeat;
  const records = [...repeat.records, day];
  if (rule.kind === 'monthly') {
    const occurrence = nextRepeatOccurrence(repeat, calendar);
    const nextMonth = monthDay(occurrence.nominal || day, 1, rule.day);
    return { rule, records, planFrom: nextMonth > day ? nextMonth : addDays(day, 1) };
  }
  return { rule, records, planFrom: intervalAfter(day, rule) };
}
