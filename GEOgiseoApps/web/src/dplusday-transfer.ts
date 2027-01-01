import { checkTaskRecurrence, nextRepeatOccurrence, recordTaskPerformance, type TaskRecurrence } from '@geogiseo/core';
import { cardFilename } from './company-export.js';
import type { DPlusDayActivity } from './dplusday-preview.js';
import { loadTasks, saveTask, type TaskFolder } from './task-folder.js';
import { taskHolidays } from './task-holidays.js';

async function importedTaskId(key: string, activityId?: string) {
  if (activityId) return activityId;
  // Old archives did not include UUIDs. Give the same provenanced card the same ID on retry.
  if (!crypto.subtle) return '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('GEOgiseo D+Day ' + key));
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function dplusDayRepeat(activity: DPlusDayActivity, today: string): TaskRecurrence | undefined {
  const { rule, lastClosed, firstDue, nominal } = activity.transfer;
  if (!rule) return undefined;
  const last = activity.records.at(-1);
  let planFrom = firstDue;
  if (last) {
    const anchor = rule.kind === 'monthly' ? lastClosed || last.slice(0, 7) + '-01' : last;
    planFrom = recordTaskPerformance({ rule, planFrom: anchor, records: [] }, last, today, taskHolidays).planFrom;
  }
  if (activity.due) {
    if (rule.kind === 'interval') return checkTaskRecurrence({ rule, planFrom: activity.due, records: activity.records });
    planFrom = nominal || planFrom || activity.due;
  }
  const repeat = checkTaskRecurrence({ rule, planFrom, records: activity.records });
  if (activity.due && nextRepeatOccurrence(repeat, taskHolidays).due !== activity.due) repeat.dueOverride = activity.due;
  return repeat;
}

export async function importDPlusDay(folder: TaskFolder, activities: DPlusDayActivity[], today: string) {
  const result = await loadTasks(folder);
  if (result.skipped) throw new Error('읽지 못한 카드가 있어요. 카드 확인 후 이관해 주세요.');
  const files = [...result.files];
  const known = new Set(files.map(file => file.card.dplus?.key).filter(Boolean));
  const names = new Set(files.map(file => file.card.title.trim().normalize('NFC').toLowerCase()));
  const ids = new Set(files.map(file => file.card.id).filter(Boolean));
  const counts = new Map<string, number>();
  for (const activity of activities) {
    const key = activity.transfer.origin.key;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const errors: string[] = [];
  let imported = 0, existing = 0;
  for (const activity of activities) {
    const { origin, notes } = activity.transfer;
    if (known.has(origin.key)) { existing++; continue; }
    try {
      const name = activity.name.trim().normalize('NFC').toLowerCase();
      if (counts.get(origin.key)! > 1 || names.has(name)) throw new Error('같은 이름이나 활동 ID가 있어 기존 카드를 확인해 주세요.');
      if (origin.needsReview) throw new Error('D+Day에서 완료 날짜나 없어진 미리 알림을 확인한 뒤 다시 가져와 주세요.');
      if (activity.hasCycle && !activity.transfer.rule) throw new Error('지원하지 않는 반복 규칙이에요.');
      const id = await importedTaskId(origin.key, origin.activityId);
      if (id && ids.has(id)) throw new Error('같은 작업 ID의 카드가 있어요.');
      const repeat = dplusDayRepeat(activity, today);
      const path = origin.activityId ? `DPlusDay-${origin.activityId}.md` :
        cardFilename('DPlusDay ' + activity.name, new Date(2020, 0, 1), true);
      const file = await saveTask(folder, {
        id, title: activity.name, status: '새로 들어옴', due: '', person: '', body: notes, url: '', repeat,
        dplus: { ...origin, records: repeat ? undefined : activity.records },
      }, undefined, path);
      files.push(file);
      ids.add(file.card.id);
      known.add(origin.key);
      names.add(name);
      imported++;
    } catch (e) { errors.push(activity.name + ' · ' + (e instanceof Error ? e.message : String(e))); }
  }
  return { files, imported, existing, errors };
}
