import { describe, expect, it, vi } from 'vitest';
import { readTask, type TaskCard } from '@geogiseo/core';
import { dayLabel, todayTask } from '../src/TaskTab.js';
import { loadTasks, saveTask, type TaskFolder } from '../src/task-folder.js';
import { mergeReminder, syncTasks, type ReminderBridge, type RemoteItem } from '../src/task-reminders.js';
import { parseDPlusDay } from '../src/dplusday-preview.js';
import { importDPlusDay } from '../src/dplusday-transfer.js';

const base = { title: '준비', completed: false, due: '2026-12-31', url: '' };
const card: TaskCard = { id: '', title: '준비', status: '답 기다림', body: '[[링크]]', person: '팀', due: base.due, url: '' };

const list = { sourceId: 'personal', listId: 'inbox', title: '받은 일', account: '내 계정', primary: true };
const reminder = (itemId: string, fields: Partial<RemoteItem> = {}): RemoteItem => ({
  ...base, id: '', itemId, externalId: 'cloud-' + itemId, ...fields,
});

function fixture() {
  const docs = new Map<string, string>();
  const folder: TaskFolder = {
    name: 'Todo',
    pair: { list, enabled: true, known: {} },
    rememberPair(pair) { this.pair = pair; },
    async create(path, content) {
      const actual = docs.has(path) ? docs.size + '-' + path : path;
      docs.set(actual, content);
      return actual;
    },
    async replace(path, expected, content) {
      if (docs.get(path) !== expected) throw new Error('파일 변경');
      docs.set(path, content);
    },
    async read() { return { documents: Array.from(docs, ([path, content]) => ({ path, content })), skipped: 0 }; },
  };
  const items = new Map<string, RemoteItem>();
  const api: ReminderBridge = {
    lists: vi.fn(async () => ({ lists: [list] })),
    read: vi.fn(async () => ({ items: [...items.values()] })),
    save: vi.fn(async ({ id, value, expected }) => {
      const result = expected ? { ...expected, ...value } : reminder(id, { id, ...value });
      items.set(result.itemId, result);
      return result;
    }),
  };
  return { docs, folder, api, items, run: async () => syncTasks(folder, (await loadTasks(folder)).files, undefined, api) };
}

describe('폴더와 미리 알림', () => {
  it('목록 연결 전에는 접근하지 않고 연결한 뒤 파일 이름이 바뀌어도 같은 항목에 완료를 반영한다', async () => {
    const { docs, folder, api, items, run } = fixture();
    const file = await saveTask(folder, card);
    folder.pair!.enabled = false;
    await run();
    expect(api.read).not.toHaveBeenCalled();
    folder.pair!.enabled = true;
    const result = await run();
    expect(result.errors).toEqual([]);
    const id = file.card.id;
    expect(items.get(id)).toMatchObject(base);
    expect(api.save).toHaveBeenCalledWith({ ...list, id, value: base, expected: undefined });
    docs.set('이동.md', docs.get(file.path)!.replace('상태: 답 기다림', '상태: 완료'));
    docs.delete(file.path);
    docs.set('일반.md', '메모');
    docs.set('오류.md', '---\n상태: ??\n---');
    const { files, skipped } = await loadTasks(folder);
    expect(skipped).toBe(1);
    expect(files).toHaveLength(2);
    const updated = await syncTasks(folder, files, undefined, api);
    expect(updated.count).toBe(1);
    expect(items.get(id)?.completed).toBe(true);
    expect(docs.get('일반.md')).toBe('메모');
    expect(items.size).toBe(1);
  });

  it('폰의 제목·기한·완료를 가져오고 두 번 실행해도 다시 만들거나 되살리지 않는다', async () => {
    const { folder, api, items, docs } = fixture();
    const file = await saveTask(folder, { ...card, synced: base });
    const remote = { title: '변경', due: '2027-01-01', completed: true };
    items.set(file.card.id, reminder(file.card.id, { ...remote, id: file.card.id }));
    const updated = await syncTasks(folder, [file], undefined, api);
    expect(updated.errors).toEqual([]);
    const content = docs.get(file.path)!;
    expect(readTask(file.path, content).card).toMatchObject({
      title: '변경', status: '완료', due: remote.due, synced: remote, body: card.body, person: card.person,
    });
    await syncTasks(folder, updated.files, undefined, api);
    expect(docs.get(file.path)).toBe(content);
    expect(api.save).not.toHaveBeenCalled();
  });

  it('두 곳에서 다른 속성을 바꾸면 합치고 같은 속성 충돌은 막는다', () => {
    const local = { ...card, title: '수정', synced: base };
    expect(mergeReminder(local, { ...base, completed: true })).toEqual({ ...base, title: '수정', completed: true });
    expect(() => mergeReminder(local, { ...base, title: '외부' })).toThrow('제목');
    expect(mergeReminder({ ...local, status: '완료', synced: { ...base, completed: true } }, base).completed).toBe(false);
  });

  it('기존 연결에서 미리 알림 URL을 가져오고 변경과 삭제를 같은 항목에 반영한다', async () => {
    const { folder, items, run, api, docs } = fixture();
    const { url: _url, ...legacy } = base;
    const file = await saveTask(folder, { ...card, synced: legacy });
    const id = file.card.id;
    items.set('a', reminder('a', { id, url: 'https://example.com/a#part' }));
    const imported = await run();
    expect(imported.errors).toEqual([]);
    expect(imported.files[0]?.card).toMatchObject({ url: 'https://example.com/a#part', body: '[[링크]]' });
    expect(docs.get(file.path)).toContain('reminder_url:');
    expect(api.save).not.toHaveBeenCalled();

    const linked = imported.files[0]!;
    await saveTask(folder, { ...linked.card, url: 'https://example.com/b' }, linked);
    expect((await run()).errors).toEqual([]);
    expect(items.get('a')?.url).toBe('https://example.com/b');
    items.set('a', { ...items.get('a')!, url: '' });
    expect((await run()).files[0]?.card.url).toBe('');
    expect(docs.get(file.path)).not.toContain('reminder_url:');
    expect(items.size).toBe(1);
  });

  it('웹에서 공유한 긴 여러 줄 제목과 URL을 같은 카드에 보존한다', async () => {
    const { folder, items, run, api, docs } = fixture();
    const title = '★ 출판사 소개\r\n' + '책 소개와 추천글입니다. '.repeat(25) + '\n내용';
    const url = 'https://example.com/goods/detail/12345';
    items.set('book', reminder('book', { title, url, due: '' }));

    const result = await run();
    expect(result.errors).toEqual([]);
    expect(result.imported).toBe(1);
    const file = result.files[0]!;
    expect(file.card).toMatchObject({ title, url, due: '' });
    expect(file.content).toContain('reminder_url: ' + url);
    expect(new TextEncoder().encode(file.path.normalize('NFD').replace(/\.md$/, '-1000.md')).length).toBeLessThanOrEqual(255);
    expect(api.save).not.toHaveBeenCalled();

    await saveTask(folder, { ...file.card, url: 'https://example.com/new' }, file);
    expect((await run()).errors).toEqual([]);
    expect(items.get('book')).toMatchObject({ title, url: 'https://example.com/new' });
    expect(docs.size).toBe(1);
  });

  it('링크를 양쪽에서 고친 경우 선택한 값만 보내고 미리 알림의 다른 속성은 가져온다', () => {
    const local = { ...card, url: 'https://example.com/file', synced: base };
    const other = { ...base, url: 'https://example.com/reminder', completed: true };
    expect(() => mergeReminder(local, other)).toThrow('링크');
    expect(mergeReminder(local, other, 'file')).toEqual({ ...other, url: local.url });
    expect(mergeReminder(local, other, 'reminder')).toEqual(other);
  });

  it('삭제된 미리 알림이나 중복 ID에는 쓰지 않는다', async () => {
    const { folder, api } = fixture();
    const file = await saveTask(folder, { ...card, synced: base });
    expect((await syncTasks(folder, [file], undefined, api)).errors[0]).toContain('찾지 못했어요');
    expect((await syncTasks(folder, [file, { ...file, path: '복사.md' }], undefined, api)).errors).toHaveLength(2);
    expect(api.save).not.toHaveBeenCalled();
  });

  it('연결 직후 외부에서 파일이 바뀌면 보존하고 재시도 시 이미 생성된 항목을 쓴다', async () => {
    const { folder, docs, api } = fixture();
    const file = await saveTask(folder, card);
    docs.set(file.path, file.content + '추가');
    expect((await syncTasks(folder, [file], undefined, api)).errors[0]).toContain('파일 변경');
    const { files } = await loadTasks(folder);
    const result = await syncTasks(folder, files, undefined, api);
    expect(result.errors).toEqual([]);
    expect(result.files[0]?.card.synced).toMatchObject(base);
    expect(docs.get(file.path)).toContain('추가');
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it('Siri에서 같은 이름으로 만든 두 건을 가져오고 재실행 뒤에도 중복 없이 원본을 갱신한다', async () => {
    const { docs, folder, api, items, run } = fixture();
    items.set('a', reminder('a', { url: 'https://example.com/siri' }));
    items.set('b', reminder('b', { completed: true }));
    const first = await run();
    expect(first.imported).toBe(2);
    expect(first.files.map(f => f.card.status)).toEqual(['새로 들어옴', '완료']);
    expect(new Set(first.files.map(f => f.card.id)).size).toBe(2);
    expect(api.save).not.toHaveBeenCalled();
    const file = first.files[0]!;
    expect(file.card.synced?.ref?.itemId).toBe('a');
    expect(file.card.url).toBe('https://example.com/siri');
    folder.pair!.known = {};
    await saveTask(folder, { ...file.card, title: '새 제목', body: '개인 메모' }, file);
    const again = await run();
    expect(again.errors).toEqual([]);
    expect(items.get('a')?.title).toBe('새 제목');
    expect(items.get('a')?.url).toBe('https://example.com/siri');
    expect(items.get('b')?.title).toBe('준비');
    expect(JSON.stringify(vi.mocked(api.save).mock.calls)).not.toContain('개인 메모');
    expect((await run()).imported).toBe(0);
    expect(docs.size).toBe(2);
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it('옵시디언에서 상태만 적은 파일은 첫 동기화에서 ID를 받고, 일반 메모와 하위 폴더는 건드리지 않는다', async () => {
    const { docs, api, items, run } = fixture();
    docs.set('자료.md', '메모');
    docs.set('업무/원문.md', '---\n상태: 오늘\n---\n내용');
    docs.set('전화.md', '---\n상태: 오늘\n---\n연락');
    await run();
    expect(docs.get('전화.md')).toContain('task_id:');
    expect(docs.get('자료.md')).toBe('메모');
    expect(docs.get('업무/원문.md')).not.toContain('task_id:');
    expect([...items.values()][0]?.title).toBe('전화');
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it('회사 저장 표시와 반복 활동은 개인 목록에 보내지 않는다', async () => {
    const { docs, api, run } = fixture();
    for (const key of ['geogiseo_company_note_id: abc', '관리앱: D+Day', '반복: 12일', '유형: 반복']) {
      docs.set(key + '.md', '---\n상태: 오늘\n' + key + '\n---\n');
    }
    expect((await run()).count).toBe(0);
    expect(api.save).not.toHaveBeenCalled();
    for (const content of docs.values()) expect(content).not.toContain('task_id');
  });

  it('거기서에서 관리하는 반복 카드가 오늘에 나오고 미리 알림에 복제되지 않는다', async () => {
    const { folder, api, run } = fixture();
    const repeat = { rule: { kind: 'interval', unit: 'day', every: 7 } as const, planFrom: '2026-12-31', records: [] };
    const file = await saveTask(folder, { ...card, status: '새로 들어옴', due: '', repeat });
    expect(todayTask(file.card, '2026-12-31')).toBe(true);
    expect((await run()).errors).toEqual([]);
    expect(api.save).not.toHaveBeenCalled();
  });

  it('미리 알림 완료 날짜를 먼저 저장하고 실패 후에도 한 번만 기록해 같은 항목을 재사용한다', async () => {
    const { folder, items, api, docs, run } = fixture();
    const repeat = { rule: { kind: 'interval', unit: 'day', every: 7 } as const, planFrom: '2026-12-31', records: [] };
    const file = await saveTask(folder, { ...card, repeat, repeatLink: { listId: list.listId, sourceId: list.sourceId } });
    const id = file.card.id;
    expect((await run()).errors).toEqual([]);
    const remote = items.get(id)!;
    items.set(id, { ...remote, completed: true, completionAt: '2026-12-31T10:00:00Z', completionDay: '2026-12-31' });
    vi.mocked(api.save).mockRejectedValueOnce(new Error('저장 실패'));
    expect((await run()).errors[0]).toContain('저장 실패');
    expect(readTask(file.path, docs.get(file.path)!).card.repeat?.records).toEqual(['2026-12-31']);
    const retried = await run();
    expect(retried.errors).toEqual([]);
    expect(retried.files[0]?.card.repeat?.records).toEqual(['2026-12-31']);
    expect(items.get(id)).toMatchObject({ due: '2027-01-07', completed: false });
    expect(items.size).toBe(1);
    expect((await run()).errors).toEqual([]);
    expect(vi.mocked(api.save)).toHaveBeenCalledTimes(3);
  });

  it('D+Day 이관을 재시도해도 기존 카드를 덮지 않고, 허용한 활동의 기존 알림을 이어받는다', async () => {
    const { folder, items, api, run } = fixture();
    const activityId = '12345678-1234-4567-8910-123456789abc';
    const occurrenceId = '43bb9af6-414d-4ca6-8d04-339f61d421d4';
    const { activities } = parseDPlusDay(JSON.stringify({
      format: 'dplusday-drive-sync', version: 4, snapshot: { activities: [
        { id: activityId, name: '필터 교체', notes: '메모', cycleUnitRaw: 'day', cycleValue: 7,
          pendingDueDayISO: '2026-12-31', pendingOccurrenceID: occurrenceId, pendingReminderID: 'old',
          records: [{ dayISO: '2026-12-10' }, { dayISO: '2026-12-24' }] },
        { id: '126', name: '자유 기록', records: [{ dayISO: '2026-12-10' }] },
        { id: '127', name: '건강', healthDataIsLocalOnly: true },
      ] },
    }));
    const imported = await importDPlusDay(folder, activities, '2026-12-31');
    expect(imported.errors).toEqual([]);
    expect(imported.imported).toBe(2);
    expect(imported.files[1]?.card.dplus?.records).toEqual(['2026-12-10']);
    const file = imported.files[0]!;
    expect(file.card.repeat?.records).toEqual(['2026-12-10', '2026-12-24']);
    expect(file.card.body).toBe('메모');
    await saveTask(folder, { ...file.card, body: '이관 뒤 로컬 편집' }, file);
    const again = await importDPlusDay(folder, activities, '2026-12-31');
    expect(again.existing).toBe(2);
    expect(again.files.find(f => f.path === file.path)?.card.body).toBe('이관 뒤 로컬 편집');
    expect((await run()).errors).toEqual([]);
    expect(api.save).not.toHaveBeenCalled();

    const current = again.files.find(f => f.path === file.path)!;
    await saveTask(folder, { ...current.card, repeatLink: { listId: list.listId, sourceId: list.sourceId } }, current);
    api.adoptDPlusDay = vi.fn(async ({ id }) => {
      const adopted = reminder('old', { id, title: file.card.title });
      items.set('old', adopted);
      return { item: adopted };
    });
    expect((await run()).errors).toEqual([]);
    expect(api.adoptDPlusDay).toHaveBeenCalledWith(expect.objectContaining({ origin: expect.objectContaining({ activityId, occurrenceId }) }));
    expect((await run()).errors).toEqual([]);
    expect(api.adoptDPlusDay).toHaveBeenCalledTimes(1);
    expect(api.save).not.toHaveBeenCalled();
    expect(items.size).toBe(1);
  });

  it('기기 ID가 바뀌어도 외부 ID로 원본을 찾고 삭제한 파일을 되살리지 않는다', async () => {
    const { docs, items, run, api } = fixture();
    items.set('a', reminder('a'));
    const file = (await run()).files[0]!;
    items.set('a', reminder('a', { itemId: 'new', completed: true }));
    const changed = await run();
    expect(changed.imported).toBe(0);
    expect(changed.files[0]?.card.status).toBe('완료');
    docs.delete(file.path);
    expect((await run()).errors[0]).toContain('파일을 찾지 못했어요');
    expect(docs.size).toBe(0);
    expect(api.save).not.toHaveBeenCalled();
  });

  it('반복 항목과 외부 ID 중복은 가져오지 않는다', async () => {
    const { docs, items, run } = fixture();
    items.set('a', reminder('a', { unsupported: true }));
    items.set('b', reminder('b'));
    items.set('c', reminder('c', { externalId: 'cloud-b' }));
    expect((await run()).errors).toHaveLength(2);
    expect(docs.size).toBe(0);
  });

  it('충돌을 고를 때는 충돌한 속성만 선택하고 그 사이 변경된 값은 덮어쓰지 않는다', async () => {
    const { folder, items, run, api } = fixture();
    items.set('a', reminder('a'));
    const file = (await run()).files[0]!;
    await saveTask(folder, { ...file.card, title: '파일 제목' }, file);
    items.set('a', reminder('a', { title: '폰 제목', completed: true }));
    const before = (await run()).conflicts[0]!;
    items.set('a', reminder('a', { title: '다시 수정', completed: true }));
    const after = await syncTasks(folder, (await loadTasks(folder)).files, { ...before, prefer: 'file' }, api);
    expect(after.conflicts).toHaveLength(1);
    expect(api.save).not.toHaveBeenCalled();
    const resolved = await syncTasks(folder, after.files, { ...after.conflicts[0]!, prefer: 'file' }, api);
    expect(resolved.conflicts).toHaveLength(0);
    expect(resolved.files[0]?.card).toMatchObject({ title: '파일 제목', status: '완료' });
    expect(items.get('a')?.title).toBe('파일 제목');
  });

  it('한 번 연결한 카드를 다른 목록에 자동 복제하지 않는다', async () => {
    const { folder, items, run, api } = fixture();
    items.set('a', reminder('a'));
    await run();
    folder.pair = { list: { ...list, listId: 'another' }, enabled: true, known: {} };
    items.clear();
    expect((await run()).errors[0]).toContain('다른 목록');
    expect(api.save).not.toHaveBeenCalled();
  });

  it('오늘로 정한 카드와 지난 기한을 모으고 완료한 카드는 제외한다', () => {
    expect(todayTask(card, '2027-01-01')).toBe(true);
    expect(todayTask({ ...card, status: '완료' }, '2027-01-01')).toBe(false);
    expect(todayTask({ ...card, status: '오늘', due: '' }, '2026-12-30')).toBe(true);
    expect(dayLabel(card.due, '2026-12-30')).toBe('D-1');
    expect(dayLabel(card.due, '2026-12-31')).toBe('오늘 마감');
    expect(dayLabel(card.due, '2027-01-02')).toBe('D+2');
  });
});
