import { registerPlugin } from '@capacitor/core';
import { checkReminder, type ReminderFields, type ReminderRef, type TaskCard } from '@geogiseo/core';
import { saveTask, type TaskFile, type TaskFolder } from './task-folder.js';

export interface ReminderList {
  listId: string;
  sourceId: string;
  title: string;
  account: string;
  primary: boolean;
}

export interface ReminderPair {
  list: ReminderList;
  enabled: boolean;
  // 앱 밖에서 삭제한 파일을 새 미리 알림으로 오인해 복구하지 않는다.
  known: Record<string, ReminderRef>;
}

export interface RemoteItem extends ReminderFields {
  id: string; // 거기서가 생성한 항목의 연결 표식. Siri 등에서 시작한 항목은 빈 문자열.
  itemId: string;
  externalId: string;
  unsupported?: boolean;
}

export interface ReminderBridge {
  lists(): Promise<{ lists: ReminderList[] }>;
  read(options: ReminderList): Promise<{ items: RemoteItem[] }>;
  save(options: ReminderList & { id: string; expected?: RemoteItem; value: ReminderFields }): Promise<RemoteItem>;
}

export const reminders = registerPlugin<ReminderBridge & {
  addListener(event: 'foreground', listener: () => void): Promise<{ remove(): Promise<void> }>;
}>('TaskReminders');

function localFields(card: TaskCard): ReminderFields {
  return { title: card.title, due: card.due, completed: card.status === '완료', url: card.url };
}

function same(a: ReminderFields, b: NonNullable<TaskCard['synced']>) {
  return a.title === b.title && a.due === b.due && a.completed === b.completed && a.url === b.url;
}

export function pendingReminder(card: TaskCard) {
  return card.synced && !same(localFields(card), { ...card.synced, url: card.synced.url ?? '' });
}

export interface Conflict {
  path: string;
  content: string;
  remote: RemoteItem;
}
export interface Resolution extends Conflict {
  prefer: 'file' | 'reminder';
}

class ConflictError extends Error {}

export function mergeReminder(card: TaskCard, remote?: ReminderFields, prefer?: Resolution['prefer']): ReminderFields {
  const local = checkReminder(localFields(card));
  const base = card.synced;
  if (!remote) {
    if (base) throw new Error('연결한 미리 알림을 찾지 못했어요. 삭제·이동 여부를 확인해 주세요.');
    return local;
  }
  const other = checkReminder(remote);
  if (!base) {
    if (!same(local, other)) throw new Error('같은 ID의 미리 알림이 있어요. 제목·기한·완료 여부·링크를 확인해 주세요.');
    return local;
  }
  const merge = <K extends keyof ReminderFields>(key: K): ReminderFields[K] => {
    // 이전 버전은 링크를 동기화하지 않았으므로 첫 실행에는 양쪽의 빈 값을 미입력으로 본다.
    const previous = key === 'url' && base.url === undefined ? '' : base[key];
    if (local[key] === previous) return other[key];
    if (other[key] === previous || local[key] === other[key]) return local[key];
    if (prefer) return prefer === 'file' ? local[key] : other[key];
    const label = { title: '제목', due: '기한', completed: '완료 여부', url: '링크' }[key];
    throw new ConflictError(label + ' 변경이 양쪽에서 달라요.');
  };
  return { title: merge('title'), due: merge('due'), completed: merge('completed'), url: merge('url') };
}

function reference(list: ReminderList, item: RemoteItem): ReminderRef {
  if (!item.itemId) throw new Error('미리 알림 ID가 없어요.');
  return { listId: list.listId, itemId: item.itemId, externalId: item.externalId || '' };
}

function indexItems(items: RemoteItem[], field: 'id' | 'itemId' | 'externalId') {
  const index = new Map<string, RemoteItem[]>();
  for (const item of items) {
    const key = item[field];
    if (!key) continue;
    const group = index.get(key);
    if (group) group.push(item);
    else index.set(key, [item]);
  }
  return index;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function syncTasks(folder: TaskFolder, files: TaskFile[], resolution?: Resolution, api: ReminderBridge = reminders) {
  const pair = folder.pair;
  const updated = [...files];
  const errors: string[] = [];
  const conflicts: Conflict[] = [];
  let count = 0, imported = 0;
  const result = () => ({ files: updated, errors, conflicts, count, imported });
  if (!pair?.enabled) return result();
  const { list } = pair;
  const { items } = await api.read(list);
  const known = { ...pair.known };
  const reserved = new Set<RemoteItem>();
  const duplicates = new Set<RemoteItem>();
  const missing = new Set<string>();
  const byMarker = indexItems(items, 'id');
  const byLocal = indexItems(items, 'itemId');
  const byExternal = indexItems(items, 'externalId');
  const byId = new Map<string, TaskFile[]>();
  for (const file of files) {
    const id = file.card.id;
    if (id) byId.set(id, [...(byId.get(id) ?? []), file]);
  }

  // 연결을 전부 확인한 다음 쓴다. 중복, 다른 목록, 누락은 제목으로 추측하지 않는다.
  const claims = new Map<string, RemoteItem[]>();
  for (const id of new Set([...byId.keys(), ...Object.keys(known)])) {
    const owners = byId.get(id) ?? [];
    const refs = [known[id], ...owners.map(f => f.card.synced?.ref)].filter(
      (ref): ref is ReminderRef => !!ref && ref.listId === list.listId);
    const found = [...new Set([
      ...(byMarker.get(id) ?? []),
      ...refs.flatMap(ref => byLocal.get(ref.itemId) ?? []),
      ...refs.flatMap(ref => byExternal.get(ref.externalId) ?? []),
    ])];
    claims.set(id, found);
    for (const item of found) {
      if (reserved.has(item) || found.length > 1 || owners.length > 1 || (item.id && item.id !== id)) duplicates.add(item);
      reserved.add(item);
    }
    if (!owners.length && found.length) missing.add(found[0]!.title);
  }

  for (const [index, file] of files.entries()) {
    if (file.candidate || file.fileOnly || file.path.includes('/')) continue;
    let { card } = file;
    const found = claims.get(card.id) ?? [];
    const remote = found[0];
    try {
      if (card.id && (byId.get(card.id)?.length !== 1 || (remote && duplicates.has(remote)))) {
        throw new Error('작업 ID가 중복돼요. 파일과 미리 알림을 확인해 주세요.');
      }
      if (card.synced?.ref && card.synced.ref.listId !== list.listId) throw new Error('다른 목록에 연결돼 있어요.');
      if (known[card.id] && !card.synced) throw new Error('파일의 연결 정보가 사라졌어요.');
      if (remote?.unsupported) throw new Error('반복 또는 지원하지 않는 기한 형식이에요.');
      const choice = resolution && resolution.path === file.path && resolution.content === file.content &&
        remote && resolution.remote.itemId === remote.itemId && same(remote, resolution.remote) ? resolution.prefer : undefined;
      const value = mergeReminder(card, remote, choice);
      // 옵시디언에서 만든 파일에도 ID를 먼저 저장한다. 재시도 시 같은 연결 표식을 찾는다.
      if (!card.id) {
        updated[index] = await saveTask(folder, card, file);
        card = updated[index].card;
      }
      const saved = remote && same(value, remote) ? remote :
        await api.save({ ...list, id: card.id, expected: remote, value });
      if (!same(value, saved)) throw new Error('미리 알림 저장 결과가 달라요. 다시 확인해 주세요.');
      const ref = reference(list, saved);
      const status = value.completed ? '완료' : card.status === '완료' ? '새로 들어옴' : card.status;
      if (!card.synced || !same(value, card.synced) || !same(value, localFields(card)) ||
          card.synced.ref?.itemId !== ref.itemId || card.synced.ref?.externalId !== ref.externalId) {
        updated[index] = await saveTask(folder, {
          ...card, title: value.title, due: value.due, status, url: value.url, synced: { ...value, ref },
        }, updated[index]);
      }
      known[card.id] = ref;
      count++;
    } catch (e) {
      if (e instanceof ConflictError && remote) conflicts.push({ path: file.path, content: file.content, remote });
      else errors.push(file.path + ' · ' + message(e));
    }
  }

  for (const item of items) {
    if (reserved.has(item) || item.unsupported) continue;
    if (item.id) { missing.add(item.title); continue; }
    try {
      const ref = reference(list, item);
      if (byLocal.get(ref.itemId)!.length > 1 || (byExternal.get(ref.externalId)?.length ?? 0) > 1) {
        throw new Error('미리 알림 ID가 중복돼요.');
      }
      const value = checkReminder(item);
      const file = await saveTask(folder, {
        id: '', title: value.title, status: value.completed ? '완료' : '새로 들어옴',
        due: value.due, person: '', body: '', url: value.url, synced: { ...value, ref },
      });
      known[file.card.id] = ref;
      updated.push(file);
      imported++;
      count++;
    } catch (e) { errors.push(item.title + ' · ' + message(e)); }
  }
  for (const title of missing) errors.push(title + ' · 연결된 파일을 찾지 못했어요. 삭제·이동 여부를 확인해 주세요.');
  folder.rememberPair?.({ ...pair, known });
  return result();
}
