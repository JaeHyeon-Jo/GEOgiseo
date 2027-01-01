import yaml from 'js-yaml';
import { validTaskDate } from './task-date.js';
import { checkTaskRecurrence, type TaskRecurrence } from './task-recurrence.js';

export { validTaskDate } from './task-date.js';

export const taskStatuses = ['새로 들어옴', '오늘', '나중에', '답 기다림', '완료'] as const;
export type TaskStatus = typeof taskStatuses[number];

export interface ReminderFields {
  title: string;
  due: string;
  completed: boolean;
  url: string;
}

export interface ReminderRef {
  listId: string;
  itemId: string;
  externalId: string;
}

export interface RepeatReminderLink {
  listId: string;
  sourceId: string;
  handledCompletion?: string;
}

export interface DPlusDayOrigin {
  key: string;
  activityId?: string;
  occurrenceId?: string;
  itemId?: string;
  needsReview?: boolean;
  records?: string[];
  tags?: string[];
}

export interface TaskCard {
  id: string;
  title: string;
  status: TaskStatus;
  due: string;
  person: string;
  body: string;
  url: string;
  repeat?: TaskRecurrence;
  repeatLink?: RepeatReminderLink;
  dplus?: DPlusDayOrigin;
  synced?: Omit<ReminderFields, 'url'> & { url?: string; ref?: ReminderRef };
}

function checkRepeatLink(value: RepeatReminderLink): RepeatReminderLink {
  if (!value || typeof value.listId !== 'string' || !value.listId ||
      typeof value.sourceId !== 'string' || !value.sourceId ||
      (value.handledCompletion !== undefined && typeof value.handledCompletion !== 'string')) {
    throw new Error('반복 미리 알림 연결 정보를 확인해 주세요.');
  }
  return { listId: value.listId, sourceId: value.sourceId, ...(value.handledCompletion ? { handledCompletion: value.handledCompletion } : {}) };
}

function checkDPlusDayOrigin(value: DPlusDayOrigin): DPlusDayOrigin {
  if (!value || typeof value.key !== 'string' || !value.key ||
      [value.activityId, value.occurrenceId, value.itemId].some(id => id !== undefined && (typeof id !== 'string' || !id)) ||
      (value.needsReview !== undefined && typeof value.needsReview !== 'boolean') ||
      (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.some(tag => typeof tag !== 'string'))) ||
      (value.records !== undefined && (!Array.isArray(value.records) || value.records.some((day, i) =>
        typeof day !== 'string' || !day || !validTaskDate(day) || (i > 0 && value.records![i - 1]! >= day))))) {
    throw new Error('D+Day 이관 정보를 확인해 주세요.');
  }
  const { key, activityId, occurrenceId, itemId, needsReview, records, tags } = value;
  return { key, activityId, occurrenceId, itemId, needsReview, records, tags };
}

function validReminderURL(value: string): boolean {
  if (!value) return true;
  if (!/^[a-z][a-z\d+.-]*:[^\s\x00-\x1f\x7f]+$/i.test(value) ||
      /^(?:geogiseo|dplusday):/i.test(value)) return false;
  return !/^https?:/i.test(value) || /^https?:\/\/[^/?#]+/i.test(value);
}

function split(content: string) {
  const bom = content.startsWith('\uFEFF') ? '\uFEFF' : '';
  const raw = content.slice(bom.length);
  if (!/^---[ \t]*(?:\r?\n|$)/.test(raw)) return { bom, lines: '', fields: {} as Record<string, unknown>, body: raw };
  const header = raw.match(/^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
  if (header?.index !== 0) throw new Error('닫히지 않은 머리말이에요.');
  const lines = header[1]!;
  const fields = yaml.load(lines, { schema: yaml.JSON_SCHEMA }) ?? {};
  if (typeof fields !== 'object' || Array.isArray(fields)) throw new Error('카드 속성을 읽을 수 없어요.');
  return { bom, lines, fields: fields as Record<string, unknown>, body: raw.slice(header[0].length) };
}

export function checkReminder(value: ReminderFields): ReminderFields {
  if (!value || typeof value.title !== 'string' || !value.title.trim()
    || typeof value.due !== 'string' || !validTaskDate(value.due) || typeof value.completed !== 'boolean') {
    throw new Error('미리 알림의 제목이나 기한을 확인해 주세요.');
  }
  if (typeof value.url !== 'string' || !validReminderURL(value.url)) {
    throw new Error('미리 알림 URL을 확인해 주세요.');
  }
  return { title: value.title, due: value.due, completed: value.completed, url: value.url };
}

function checkBaseline(value: NonNullable<TaskCard['synced']>) {
  const fields = { ...checkReminder({ ...value, url: value?.url === undefined ? '' : value.url }), url: value?.url };
  if (value.ref === undefined) return fields;
  const ref = value.ref;
  if (!ref || typeof ref.listId !== 'string' || !ref.listId || typeof ref.itemId !== 'string' ||
    !ref.itemId || typeof ref.externalId !== 'string') throw new Error('미리 알림 연결 정보를 확인해 주세요.');
  return { ...fields, ref: { listId: ref.listId, itemId: ref.itemId, externalId: ref.externalId } };
}

/** 상태가 없는 일반 문서는 사용자가 명시적으로 저장하기 전까지 후보로만 다룬다. */
export function readTask(path: string, content: string): { card: TaskCard; candidate: boolean; fileOnly: boolean; externalOwner: boolean } {
  const { fields, body } = split(content);
  function field(key: string, multiline = false) {
    const value = fields[key] ?? '';
    if (typeof value !== 'string' || (!multiline && /[\r\n]/.test(value))) throw new Error(key + ' 속성을 확인해 주세요.');
    return value;
  }
  const candidate = !Object.prototype.hasOwnProperty.call(fields, '상태');
  const status = (candidate ? '새로 들어옴' : field('상태')) as TaskStatus;
  const due = field('기한');
  const id = field('task_id');
  const sync = field('reminder_sync');
  const rawRepeat = field('task_repeat');
  const repeat = rawRepeat ? checkTaskRecurrence(JSON.parse(rawRepeat)) : undefined;
  const rawLink = field('repeat_link');
  const repeatLink = rawLink ? checkRepeatLink(JSON.parse(rawLink)) : undefined;
  const rawOrigin = field('dplus_origin');
  const dplus = rawOrigin ? checkDPlusDayOrigin(JSON.parse(rawOrigin)) : undefined;
  if (!taskStatuses.includes(status) || !validTaskDate(due)
    || (id && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
    || (sync && (!id || candidate)) || (repeatLink && (!repeat || !id || candidate))
    || (repeat && sync && !repeatLink)) throw new Error('카드 속성을 확인해 주세요.');
  const fallback = path.split('/').pop()!.replace(/\.md$/i, '').normalize('NFC');
  const storedTitle = field('title', true);
  const title = storedTitle.trim() ? storedTitle : fallback.replace(/ \d{4}-\d{6}-\d{3}$/, '') || fallback;
  const url = field('reminder_url');
  if (!validReminderURL(url)) throw new Error('reminder_url 속성을 확인해 주세요.');
  // 반복 활동 및 회사 내보내기 메모는 개인 일반 미리 알림으로 발행하지 않는다.
  const externalOwner = !!fields.geogiseo_company_note_id || !!fields.반복 || (fields.유형 === '반복' && !repeat) ||
    (!!fields.관리앱 && fields.관리앱 !== '거기서' && !(dplus && fields.관리앱 === '거기서 이관'));
  const fileOnly = !!repeat || !!dplus || externalOwner;
  return { candidate, fileOnly, externalOwner, card: { id, title, status, due, person: field('상대'), body, url, repeat, repeatLink, dplus,
    synced: sync ? checkBaseline(JSON.parse(sync)) : undefined } };
}

/** 상태 전환만으로 원문, 주석, 다른 Obsidian 속성이나 줄바꿈을 다시 쓰지 않는다. */
export function writeTask(original: string, card: TaskCard): string {
  const { bom, lines, fields, body } = split(original);
  const nl = original.includes('\r\n') ? '\r\n' : '\n';
  const title = card.title;
  if (!title.trim() || !card.id) throw new Error('제목과 작업 ID가 필요해요.');
  if (card.repeat && card.synced && !card.repeatLink) throw new Error('연결된 미리 알림은 새 반복 카드에서 관리해 주세요.');
  const changes: Record<string, string> = {
    상태: card.status, title, task_id: card.id, 기한: card.due, 상대: card.person.trim(),
    reminder_url: card.url.trim(), reminder_sync: card.synced ? JSON.stringify(checkBaseline(card.synced)) : '',
    task_repeat: card.repeat ? JSON.stringify(checkTaskRecurrence(card.repeat)) : '',
    repeat_link: card.repeatLink ? JSON.stringify(checkRepeatLink(card.repeatLink)) : '',
    dplus_origin: card.dplus ? JSON.stringify(checkDPlusDayOrigin(card.dplus)) : '',
  };
  if (card.repeat) changes.유형 = '반복';
  else if (fields.task_repeat && fields.유형 === '반복') changes.유형 = '';
  if (card.dplus) changes.관리앱 = '거기서 이관';
  let header = lines;
  for (const [key, value] of Object.entries(changes)) {
    if (value === (fields[key] ?? '')) continue;
    const pattern = new RegExp('^' + key + '[ \\t]*:[^\\r\\n]*(?:\\r?\\n|$)', 'm');
    const existing = header.match(pattern)?.[0];
    // 여러 줄 속성, 인용된 키, 참조 등은 임의로 다시 쓰지 않는다.
    if (Object.prototype.hasOwnProperty.call(fields, key) && (!existing ||
      (yaml.load(existing, { schema: yaml.JSON_SCHEMA }) as Record<string, unknown>)[key] !== fields[key])) {
      throw new Error(key + ' 속성을 한 줄로 정리한 뒤 다시 시도해 주세요.');
    }
    // 따옴표 안의 #은 제목의 일부일 수 있다.
    const scalar = existing?.slice(existing.indexOf(':') + 1).trim() ?? '';
    const suffix = scalar.match(/^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^"'].*?)?([ \t]+#.*)$/)?.[1] ?? '';
    // 제목의 줄바꿈은 머리말 한 줄 안에 이스케이프하여 다른 속성을 건드리지 않고 수정할 수 있게 한다.
    const scalarLine = key === 'title' && /[\r\n]/.test(value)
      ? 'title: ' + JSON.stringify(value)
      : yaml.dump({ [key]: value }, { schema: yaml.JSON_SCHEMA, lineWidth: -1 }).trimEnd();
    const next = value ? scalarLine + suffix + nl
      : suffix ? suffix.trimStart() + nl : '';
    header = existing ? header.replace(pattern, () => next) : header + next;
  }
  const content = bom + '---' + nl + header + '---' + nl +
    (card.body === body ? body : card.body.replace(/\r?\n/g, nl));
  const parsed = readTask('', content);
  if (card.repeatLink && parsed.externalOwner) throw new Error('다른 앱이나 회사에서 관리하는 카드예요.');
  if (parsed.candidate || parsed.card.id !== card.id || parsed.card.title !== title ||
    parsed.card.status !== card.status || parsed.card.due !== card.due || parsed.card.person !== card.person.trim() ||
    parsed.card.url !== changes.reminder_url || (JSON.stringify(parsed.card.synced) ?? '') !== changes.reminder_sync ||
    (JSON.stringify(parsed.card.repeat) ?? '') !== changes.task_repeat ||
    (JSON.stringify(parsed.card.repeatLink) ?? '') !== changes.repeat_link ||
    (JSON.stringify(parsed.card.dplus) ?? '') !== changes.dplus_origin) {
    throw new Error('카드 속성을 저장할 수 없어요.');
  }
  return content;
}
