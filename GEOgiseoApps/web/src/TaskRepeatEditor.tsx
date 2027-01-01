import { useState } from 'react';
import { checkTaskRecurrence, intervalUnits, nextRepeatOccurrence, updateTaskRepeatRule, type HolidayPolicy, type IntervalUnit,
  type RepeatRule, type TaskCard, type TaskRecurrence } from '@geogiseo/core';
import { taskHolidays } from './task-holidays.js';
import { PerformedIntervals } from './DPlusDayToday.js';

const unitNames: Record<IntervalUnit, string> = { day: '일', week: '주', month: '개월', year: '년' };

export function taskSchedule(card: TaskCard) {
  if (!card.repeat) return { due: card.due, notice: '' };
  try {
    const next = nextRepeatOccurrence(checkTaskRecurrence(card.repeat), taskHolidays);
    return { due: next.due, notice: next.missingHolidayYear ? `${next.missingHolidayYear}년 공휴일 자료 확인 필요` : '',
      nominal: next.nominal };
  } catch (e) {
    return { due: '', notice: e instanceof Error ? e.message : '반복 일정을 확인해 주세요.' };
  }
}

export function repeatLabel(rule: RepeatRule) {
  if (rule.kind === 'interval') return `${rule.every}${unitNames[rule.unit]}마다`;
  return rule.day === 'last' ? '매월 말일' : `매월 ${rule.day}일`;
}

export function TaskRepeatEditor({ card, today, change, record }: {
  card: TaskCard;
  today: string;
  change: (values: Partial<TaskCard>) => void;
  record: (day: string) => void;
}) {
  const [performedDay, setPerformedDay] = useState(today);
  const repeat = card.repeat;
  const rule = repeat?.rule;
  const schedule = repeat && taskSchedule(card);
  const last = repeat?.records.at(-1);
  function assign(plan: Partial<TaskRecurrence>) {
    if (repeat) change({ repeat: { ...repeat, ...plan } });
  }
  function changeRule(rule: RepeatRule) {
    if (!repeat) return;
    if (rule.kind === 'interval' && !rule.every) {
      assign({ rule });
      return;
    }
    try { change({ repeat: updateTaskRepeatRule(repeat, rule) }); }
    catch { assign({ rule, planFrom: '' }); }
  }
  function choose(kind: string) {
    if (kind === 'none') {
      change({ repeat: undefined, due: repeat?.planFrom ?? card.due });
      return;
    }
    const planFrom = repeat?.planFrom || card.due || today;
    const nextRule: RepeatRule = kind === 'monthly'
      ? { kind, day: Number(planFrom.slice(8)) || 1, holidays: 'none' }
      : { kind: 'interval', every: 7, unit: 'day' };
    if (repeat) changeRule(nextRule);
    else change({ repeat: { rule: nextRule, planFrom, records: [] }, due: '' });
  }
  return <>
    <label>반복<select value={rule?.kind ?? 'none'} onChange={e => choose(e.target.value)}>
      {!last && !card.repeatLink && !card.dplus && <option value="none">없음</option>}
      <option value="interval">수행일부터</option>
      <option value="monthly">매월 고정일</option>
    </select></label>
    {rule?.kind === 'interval' && <>
      <label>간격<input type="number" inputMode="numeric" min={1}
        value={rule.every || ''} onChange={e => changeRule({ ...rule, every: Number(e.target.value) })} /></label>
      <label>단위<select value={rule.unit} onChange={e => changeRule({ ...rule, unit: e.target.value as IntervalUnit })}>
        {intervalUnits.map(unit => <option value={unit} key={unit}>{unitNames[unit]}</option>)}
      </select></label>
    </>}
    {rule?.kind === 'monthly' && <>
      <label>매월 날짜<select value={rule.day} onChange={e => changeRule({
        ...rule, day: e.target.value === 'last' ? 'last' : Number(e.target.value),
      })}>
        {Array.from({ length: 31 }, (_, index) => index + 1).map(day => <option value={day} key={day}>{day}일</option>)}
        <option value="last">말일</option>
      </select></label>
      <label>휴일이면<select value={rule.holidays} onChange={e => changeRule({ ...rule, holidays: e.target.value as HolidayPolicy })}>
        <option value="none">그대로</option>
        <option value="previous">이전 영업일</option>
        <option value="next">다음 영업일</option>
      </select></label>
    </>}
    {repeat && schedule && <>
      <label>{rule?.kind === 'monthly' ? '기준일' : '다음 예정일'}
        <input type="date" value={repeat.planFrom} onChange={e => assign({ planFrom: e.target.value, dueOverride: undefined })} />
      </label>
      {schedule.notice && <p className="task-info">{schedule.notice}</p>}
      {rule?.kind === 'monthly' && schedule.due && <p className="task-info">다음 예정일 {schedule.due}</p>}
      <div className="task-repeat-history">
        {last && <p className="task-info">최근 수행 {last} · {repeat.records.length}회</p>}
        <PerformedIntervals records={repeat.records} today={today} />
        {card.status !== '완료' && <>
          <label>수행일<input type="date" value={performedDay} max={today} onChange={e => setPerformedDay(e.target.value)} /></label>
          <button type="button" className="link" disabled={!card.title.trim() || !performedDay || performedDay > today || performedDay === last}
            onClick={() => record(performedDay)}>수행 기록 저장</button>
        </>}
      </div>
    </>}
  </>;
}
