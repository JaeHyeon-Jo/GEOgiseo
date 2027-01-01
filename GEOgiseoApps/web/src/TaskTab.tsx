import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { recordTaskPerformance, taskStatuses, validTaskDate, type TaskCard } from '@geogiseo/core';
import { loadTasks, pickTaskFolder, restoreTaskFolder, saveTask, type TaskFile, type TaskFolder } from './task-folder.js';
import { pendingReminder, reminders, syncTasks, type ReminderList, type Conflict, type Resolution } from './task-reminders.js';
import { isVaultSupported } from './vault.js';
import { DPlusDayToday, PerformedIntervals } from './DPlusDayToday.js';
import { importDPlusDay } from './dplusday-transfer.js';
import { daysBetween, performedIntervals, type DPlusDayActivity } from './dplusday-preview.js';
import { repeatLabel, taskSchedule, TaskRepeatEditor } from './TaskRepeatEditor.js';
import { taskHolidays } from './task-holidays.js';

const ios = Capacitor.getPlatform() === 'ios';
const filters = ['진행 중', '오늘', '완료', '파일'] as const;
type Filter = typeof filters[number];
type Editor = { file?: TaskFile; card: TaskCard };
const dayHeading = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' });

function localDay() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function dayLabel(due: string, today: string) {
  if (!due) return '';
  const diff = (Date.parse(due) - Date.parse(today)) / 86400000;
  return diff === 0 ? '오늘 마감' : diff < 0 ? 'D+' + -diff : 'D-' + diff;
}

export function todayTask(card: TaskCard, today: string) {
  const due = taskSchedule(card).due;
  return card.status !== '완료' && (card.status === '오늘' || (!!due && due <= today));
}

function RepeatSummary({ card, due, today }: { card: TaskCard; due: string; today: string }) {
  const records = card.repeat!.records;
  const intervals = performedIntervals(records, today).slice(-8);
  const max = Math.max(1, ...intervals.map(item => item.days));
  const last = records.filter(day => day <= today).at(-1);
  const remaining = due ? daysBetween(today, due) : undefined;
  const dueLabel = remaining === undefined ? '예정일 없음' : remaining < 0 ? `${-remaining}일 지남` :
    remaining === 0 ? '오늘' : `${remaining}일 후`;
  const since = last && daysBetween(last, today);
  return <span className="task-repeat-summary">
    <span className="task-repeat-dates">
      <span><small>다음 차례</small><strong className={remaining !== undefined && remaining < 0 ? 'task-due' : ''}>{dueLabel}</strong>
        {due && <time dateTime={due}>{due.slice(5).replace('-', '/')}</time>}
      </span>
      <span><small>마지막 수행</small><strong>{!last ? '첫 기록 대기' : since === 0 ? '오늘' : `${since}일 전`}</strong>
        {last && <time dateTime={last}>{last.slice(5).replace('-', '/')}</time>}
      </span>
    </span>
    {!!intervals.length && <span className="task-repeat-trend">
      <span className="task-repeat-bars" aria-hidden="true">
        {intervals.map(({ end, days }) => <span key={end} style={{ height: `${Math.max(14, days / max * 100)}%` }} />)}
      </span>
      <small>최근 수행 간격 {intervals.at(-1)!.days}일</small>
    </span>}
  </span>;
}

export function TaskTab({ active, viewport }: { active: boolean; viewport?: CSSProperties }) {
  const [folder, setFolder] = useState(restoreTaskFolder);
  const [files, setFiles] = useState<TaskFile[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const [filter, setFilter] = useState<Filter>('진행 중');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [today, setToday] = useState(localDay);
  const [freeRecordDay, setFreeRecordDay] = useState('');
  const [handoffReady, setHandoffReady] = useState(false);
  const running = useRef(false);
  const [lists, setLists] = useState<ReminderList[]>();
  const [choice, setChoice] = useState('');
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [requested, setRequested] = useState(() => ios && !!folder?.pair?.enabled);
  const pullStart = useRef<number | null>(null);
  const paired = ios && !!folder?.pair?.enabled;
  const selected = lists?.find(list => list.listId === choice);

  async function run(label: string, operation: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    setError('');
    setMessage('');
    try { await operation(); }
    catch (e) {
      if ((e as Error)?.name !== 'AbortError' && (e as { code?: string })?.code !== 'CANCELLED') setError(e instanceof Error ? e.message : String(e));
    } finally {
      running.current = false;
      setBusy('');
    }
  }

  async function refresh(target: TaskFolder, resolution?: Resolution) {
    const result = await loadTasks(target);
    setFolder(target);
    setFiles(result.files);
    setSkipped(result.skipped);
    setConflicts([]);
    if (!ios || !target.pair?.enabled) return;
    // 읽지 못한 카드 중에 같은 미리 알림의 파일이 있을 수 있다.
    if (result.skipped) throw new Error('읽지 못한 파일이 있어 동기화를 보류했어요. 폴더를 확인한 뒤 다시 시도해 주세요.');
    setBusy('미리 알림 동기화 중…');
    const synced = await syncTasks(target, result.files, resolution);
    setFiles(synced.files);
    setError(synced.errors.join('\n'));
    setConflicts(synced.conflicts);
    setMessage('동기화 ' + synced.count + '건' + (synced.imported ? ' · 새 파일 ' + synced.imported + '개' : ''));
  }

  useEffect(() => {
    if (!active) return;
    setToday(localDay());
    const timer = window.setInterval(() => setToday(localDay()), 60000);
    if (folder && !running.current) setRequested(true);
    return () => window.clearInterval(timer);
  }, [active]);

  // 메모 작성 화면에도 마운트된다. 앱 실행·복귀 이벤트가 겹치면 한 번만 예약한다.
  useEffect(() => {
    if (!paired) return;
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'visible') setRequested(true);
      }, 300);
    };
    const sub = reminders.addListener('foreground', schedule).catch(() => undefined);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      void sub.then(handle => handle?.remove());
    };
  }, [paired, folder]);

  // 비동기 읽기가 편집 중인 초안이나 저장 결과보다 늦게 덮어쓰지 않도록 직렬화한다.
  useEffect(() => {
    if (!requested || running.current || editor || lists || !folder) return;
    setRequested(false);
    void run('폴더 읽는 중…', () => refresh(folder));
  }, [requested, busy, editor, lists, folder]);

  if (!active) return null;

  function pick() {
    void run('폴더 연결 중…', async () => {
      await refresh(await pickTaskFolder());
      setLists(undefined);
      setFilter('진행 중');
    });
  }

  function showLists() {
    void run('미리 알림 목록 확인 중…', async () => {
      const available = await reminders.lists();
      if (!available.lists.length) throw new Error('연결할 수 있는 개인 미리 알림 목록이 없어요.');
      setChoice('');
      setLists(available.lists);
    });
  }

  function connect(list: ReminderList) {
    if (!folder?.rememberPair) return;
    folder.rememberPair({ list, enabled: true,
      known: list.listId === folder.pair?.list.listId ? folder.pair.known : {} });
    setLists(undefined);
    setRequested(true);
  }

  function pause() {
    if (!folder?.pair) return;
    folder.rememberPair?.({ ...folder.pair, enabled: false });
    setRequested(false);
    setConflicts([]);
    setError('');
    setMessage('동기화를 멈췄어요. 파일과 미리 알림은 그대로 남아요.');
  }

  function edit(file?: TaskFile) {
    setError('');
    setMessage('');
    setHandoffReady(false);
    setFreeRecordDay(localDay());
    setEditor({ file, card: file?.card ?? {
      id: '', status: filter === '오늘' ? '오늘' : '새로 들어옴', title: '', body: '', due: '', person: '', url: '',
    } });
  }

  function save({ file, card }: Editor, performedDay?: string) {
    void run('파일 저장 중…', async () => {
      if (performedDay && card.repeat) {
        card = { ...card, repeat: recordTaskPerformance(card.repeat, performedDay, localDay(), taskHolidays),
          status: card.status === '오늘' ? '새로 들어옴' : card.status };
      }
      if (performedDay && !card.repeat && card.dplus?.records) {
        if (!validTaskDate(performedDay) || performedDay > localDay()) throw new Error('오늘까지의 수행일을 선택해 주세요.');
        if (card.dplus.records.includes(performedDay)) throw new Error('이 날짜에 이미 수행 기록이 있어요.');
        card = { ...card, dplus: { ...card.dplus, records: [...card.dplus.records, performedDay].sort() } };
      }
      const saved = await saveTask(folder!, card, file);
      const current = file ? files.map(f => f === file ? saved : f) : [...files, saved];
      setFiles(current);
      const due = taskSchedule(saved.card).due;
      setMessage(performedDay ? `수행 기록을 저장했어요.${due ? ' 다음 예정일 ' + due : ''}` : '파일에 저장했어요.');
      setEditor(undefined);
      if (editor) setFilter(card.status === '완료' ? '완료' :
        filter === '오늘' && todayTask(card, today) ? '오늘' : '진행 중');
      if (paired && (!saved.fileOnly || saved.card.repeatLink)) {
        setRequested(false);
        await refresh(folder!);
      }
    });
  }

  function transferActivities(activities: DPlusDayActivity[]) {
    void run('D+Day 활동 이관 중…', async () => {
      const result = await importDPlusDay(folder!, activities, localDay());
      setFiles(result.files);
      setMessage(`새 카드 ${result.imported}개 · 이미 이관 ${result.existing}개`);
      setError(result.errors.join('\n'));
    });
  }

  const feedback = <>
    {(busy || message) && <p role="status" className="task-info">{busy || message}</p>}
    {error && <p className="task-error" role="alert">{error}</p>}
  </>;

  if (editor) {
    const { card, file } = editor;
    const canRepeat = !!card.repeat || (!file?.fileOnly && !card.synced && !folder?.pair?.known[card.id]);
    const change = (values: Partial<TaskCard>) => setEditor({ ...editor, card: { ...card, ...values } });
    return <section className="tab-pane tasks task-edit" style={viewport}>
      <div className="tab-header">
        <button className="link" disabled={!!busy} onClick={() => setEditor(undefined)}>취소</button>
        <b>{file ? file.candidate ? '할 일로 전환' : '할 일 편집' : '새 할 일'}</b>
        <button disabled={!!busy || !card.title.trim()} onClick={() => save(editor)}>저장</button>
      </div>
      {feedback}
      <div className="reader-scroll">
        {file && <p className="task-path">{file.path}</p>}
        {file?.candidate && <p className="task-info">저장하면 이 파일의 맨 위에 할 일 속성이 추가돼요.</p>}
        <fieldset disabled={!!busy}>
          <textarea autoFocus={!file} aria-label="제목" className="task-title" placeholder="무엇을 해야 하나요?"
            rows={2}
            value={card.title} onChange={e => change({ title: e.target.value })} />
          <label>상태<select value={card.status} onChange={e => change({ status: e.target.value as TaskCard['status'] })}>
            {taskStatuses.map(status => <option key={status}>{status}</option>)}
          </select></label>
          {!card.repeat && <label>기한<input type="date" value={card.due} onChange={e => change({ due: e.target.value })} /></label>}
          {canRepeat && <TaskRepeatEditor card={card} today={today} change={change} record={day => save(editor, day)} />}
          {card.repeat && paired && !file?.externalOwner && <div className="task-repeat-history">
            {card.repeatLink ? <p>반복 미리 알림 · {folder!.pair!.list.title}</p> : <>
              {card.dplus && <label className="task-handoff">
                <input type="checkbox" checked={handoffReady} onChange={e => setHandoffReady(e.target.checked)} />
                <span>{card.dplus.activityId ? '모든 기기에서 D+Day의 미리 알림 접근을 끄고, 기존 항목을 확인했어요.' :
                  'D+Day의 미리 알림 접근을 끄고, 이 활동에 남은 기존 알림이 없음을 확인했어요.'}</span>
              </label>}
              {card.dplus && <p className="task-info">같은 계정의 기존 항목을 찾으면 이어받아요. 식별자가 없는 예전 JSON은 미리 알림에서 중복 항목을 먼저 확인해 주세요.</p>}
              <button type="button" className="link" disabled={!card.title.trim() || (card.dplus !== undefined && !handoffReady)} onClick={() => {
                const { list } = folder!.pair!;
                save({ file, card: { ...card, repeatLink: { listId: list.listId, sourceId: list.sourceId } } });
              }}>반복 미리 알림 연결</button>
            </>}
          </div>}
          {card.dplus?.records && !card.repeat && <div className="task-repeat-history">
            <p>자유 기록 · {card.dplus.records.length}회</p>
            <PerformedIntervals records={card.dplus.records} today={today} />
            <label>수행일<input type="date" max={today} value={freeRecordDay} onChange={e => setFreeRecordDay(e.target.value)} /></label>
            <button type="button" className="link" disabled={!freeRecordDay || freeRecordDay > today || card.dplus.records.includes(freeRecordDay)}
              onClick={() => save(editor, freeRecordDay)}>수행 기록 저장</button>
          </div>}
          <label>상대<input placeholder="이름 또는 팀" value={card.person} onChange={e => change({ person: e.target.value })} /></label>
          <label>링크<input type="url" placeholder="https://…" value={card.url} onChange={e => change({ url: e.target.value })} /></label>
          {/^https?:\/\//i.test(card.url) && <a className="link" href={card.url} target="_blank" rel="noreferrer">링크 열기</a>}
          <textarea aria-label="본문" placeholder="메모, 진행 상황, 옵시디언 링크…" rows={6}
            value={card.body} onChange={e => change({ body: e.target.value })} />
        </fieldset>
        <p className="task-info">{card.repeat ? '수행 기록과 다음 예정일은 이 카드에서 관리해요.' :
          file?.fileOnly ? '이 파일은 개인 미리 알림에 보내지 않아요.' : paired
          ? folder!.pair!.list.title + ' 목록과 제목·기한·완료 여부·링크가 동기화돼요. 본문과 상대는 파일에만 남아요.'
          : '파일에 저장해요. iPhone에서 개인 미리 알림 목록을 연결하면 양방향으로 동기화돼요.'}</p>
      </div>
    </section>;
  }

  const open = files.filter(f => !f.candidate && f.card.status !== '완료');
  const groups = {
    '진행 중': open, 오늘: open.filter(f => todayTask(f.card, today)),
    완료: files.filter(f => f.card.status === '완료'), 파일: files.filter(f => f.candidate),
  };
  const shown = groups[filter].map(file => ({ file, schedule: taskSchedule(file.card) }))
    .sort((a, b) => (a.schedule.due || 'z').localeCompare(b.schedule.due || 'z')
      || a.file.card.title.localeCompare(b.file.card.title, 'ko'));
  const reload = (resolution?: Resolution) => void run('폴더 읽는 중…', () => refresh(folder!, resolution));

  return <section className="tab-pane tasks">
    <div className="tab-header task-heading">
      <div>
        {filter === '오늘' && <p>{dayHeading.format(new Date(today + 'T00:00:00Z'))}</p>}
        <h1>{filter === '오늘' ? '오늘 할 일' : '할 일'}</h1>
      </div>
      {folder && <button className="task-add" disabled={!!busy} onClick={() => edit()}>＋ 새 할 일</button>}
    </div>
    {!folder ? <div className="reader-scroll">
      <div className="task-start">
        <h2>할 일 폴더를 선택하세요</h2>
        <p>옵시디언의 Todo 같은 전용 폴더를 연결해 보세요. 할 일 하나가 Markdown 파일 하나로 저장돼요.</p>
        <p>폴더 바로 아래의 카드를 읽고, 일반 메모는 ‘파일’에서 골라 할 일로 바꿀 수 있어요.</p>
        {isVaultSupported() ? <button className="primary" disabled={!!busy} onClick={pick}>할 일 폴더 연결</button>
          : <p>iPhone 앱이나 데스크톱 Chrome에서 폴더를 연결해 주세요.</p>}
      </div>{feedback}
      <DPlusDayToday today={today} active />
    </div> : <>
      <div className="task-tools">
        <button className="link" disabled={!!busy} onClick={pick} aria-label="할 일 폴더 변경">{folder.name} ⌄</button>
        <button className="link" disabled={!!busy || !!lists} onClick={() => reload()}>새로고침</button>
      </div>
      <div className="task-filters">
        {filters.map(name => <button aria-pressed={filter === name} key={name} onClick={() => setFilter(name)}>
          {name} <span>{groups[name].length}</span>
        </button>)}
      </div>
      <div className="reader-scroll" key={filter}
        onTouchStart={event => {
          pullStart.current = event.currentTarget.scrollTop <= 0 && event.touches.length === 1
            ? event.touches[0]!.clientY : null;
        }}
        onTouchEnd={event => {
          if (pullStart.current != null && event.changedTouches[0]!.clientY - pullStart.current > 80 &&
            !busy && !lists && event.currentTarget.scrollTop <= 0) reload();
          pullStart.current = null;
        }}>
        {ios && (paired ? <div className="task-pair">
          <span>미리 알림 · {folder.pair!.list.title}</span>
          <button disabled={!!busy} className="link" onClick={pause}>연결 중지</button>
        </div> : lists ? <div className="task-start task-setup">
          <b>개인 미리 알림 목록 선택</b>
          <p>회사·공유 목록은 제외해 주세요. Siri로 등록한 일은 그 일이 저장되는 목록을 선택해야 가져와요.</p>
          <select aria-label="미리 알림 목록" value={choice} disabled={!!busy} onChange={e => setChoice(e.target.value)}>
            <option value="">목록 선택</option>
            {lists.map(list => <option key={list.listId} value={list.listId}>
              {list.account} · {list.title}{list.primary ? ' (기본)' : ''}
            </option>)}
          </select>
          <p>일반 미리 알림과 ‘{folder.name}’ 폴더의 일반 카드를 연결해요. 반복 카드는 각 카드에서 연결할 수 있어요.</p>
          <div className="task-pair">
            <button className="link" disabled={!!busy} onClick={() => setLists(undefined)}>취소</button>
            <button disabled={!!busy || !selected} onClick={() => selected && connect(selected)}>동기화 시작</button>
          </div>
        </div> : <button className="task-sync" disabled={!!busy} onClick={showLists}>미리 알림 연결</button>)}
        {feedback}
        {conflicts.map(conflict => {
          const card = files.find(f => f.path === conflict.path)?.card;
          if (!card) return null;
          return <div key={conflict.path} className="task-start task-setup">
            <b>양쪽에서 변경됨 · {conflict.path}</b>
            <p>파일 · {card.title} · {card.due || '기한 없음'}<br/>
              미리 알림 · {conflict.remote.title} · {conflict.remote.due || '기한 없음'}
              {card.url !== conflict.remote.url && <><br/>파일 링크 · {card.url || '없음'}<br/>
                미리 알림 링크 · {conflict.remote.url || '없음'}</>}</p>
            <div className="task-pair">
              <button disabled={!!busy} onClick={() => reload({ ...conflict, prefer: 'file' })}>파일 값 사용</button>
              <button disabled={!!busy} onClick={() => reload({ ...conflict, prefer: 'reminder' })}>미리 알림 값 사용</button>
            </div>
          </div>;
        })}
        {skipped > 0 && <p className="task-info">읽을 수 없거나 카드 형식이 다른 파일 {skipped}개를 건너뛰었어요.</p>}
        {filter === '파일' && <p className="task-info">상태가 없는 Markdown 파일이에요. 선택한 뒤 저장하면 할 일이 돼요.</p>}
        {!shown.length && !busy && <p className="task-empty">{filter === '진행 중' ? '진행 중인 할 일이 없어요.' :
          filter === '파일' ? '전환할 파일이 없어요.' : filter === '오늘' ? '오늘 처리할 일이 없어요.' : '완료한 일이 없어요.'}</p>}
        {shown.map(({ file, schedule }) => {
          const { card, candidate } = file;
          const done = card.status === '완료';
          const last = card.repeat?.records.at(-1) ?? card.dplus?.records?.at(-1);
          const recordToday = !!card.repeat && !done;
          const checkLabel = recordToday ? ' 오늘 수행' : done ? ' 다시 열기' : ' 완료';
          const showRepeat = !!card.repeat && !candidate && !done;
          return <article className={`task-card${showRepeat ? ' task-card-repeat' : ''}`}
            data-due={schedule.due && schedule.due <= today && !done ? 'now' : undefined} key={file.path}>
            {!candidate && <button className="task-check" aria-label={card.title + checkLabel} title={checkLabel.trim()}
              disabled={!!busy || (recordToday && !!last && last >= today)}
              onClick={() => recordToday ? save({ file, card }, localDay()) :
                save({ file, card: { ...card, status: done ? '새로 들어옴' : '완료' } })}>
              <span>{done || (recordToday && last === today) ? '✓' : ''}</span>
            </button>}
            <button className="task-detail" disabled={!!busy} onClick={() => edit(file)}>
              <b>{card.title}</b>
              {candidate ? <small>{file.path}</small> : <small>
                <span className="task-state">{card.status}</span>
                {schedule.due && !showRepeat && <span className={!done && schedule.due <= today ? 'task-due' : ''}>
                  {schedule.due}{!done && ' · ' + dayLabel(schedule.due, today)}</span>}
                {schedule.notice && <span className="task-due">{schedule.notice}</span>}
                {card.repeat && <span>{repeatLabel(card.repeat.rule)}</span>}
                {card.repeatLink && <span>{card.synced ? '반복 미리 알림' : '반복 미리 알림 연결 대기'}</span>}
                {last && (!showRepeat || last === today) && <span>{last === today ? '오늘 수행함' : '최근 수행 ' + last}</span>}
                {card.person && <span>{card.person}</span>}
                {card.url && <span>링크 있음</span>}
                {file.fileOnly && !card.repeat && <span>파일 전용</span>}
                {!file.fileOnly && card.synced && <span>{pendingReminder(card) ? '동기화 대기' : '미리 알림'}</span>}
              </small>}
              {showRepeat && <RepeatSummary card={card} due={schedule.due} today={today} />}
              {card.body.trim() && <span className="task-preview">{card.body.trim().slice(0, 140)}</span>}
            </button>
          </article>;
        })}
        <DPlusDayToday today={today} active={filter === '오늘'} onImport={transferActivities} importing={!!busy}
          importedKeys={new Set(files.flatMap(file => file.card.dplus ? [file.card.dplus.key] : []))} />
      </div>
    </>}
  </section>;
}
