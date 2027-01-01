import { useEffect, useId, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { daysBetween, groupDPlusDay, maximumDPlusDaySize, parseDPlusDay, performedIntervals, type DPlusDayActivity } from './dplusday-preview.js';
import { reminders } from './task-reminders.js';
import { VaultAccess } from './vault.js';
import { isFsAccessSupported, pickVault } from './vault-fs.js';

const bookmarkKey = 'geogiseo.tasks.dplusday';
const native = Capacitor.isNativePlatform();
const dateTime = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

function DPlusDayCard({ activity, today }: { activity: DPlusDayActivity; today: string }) {
  const last = activity.records.filter(day => day <= today).at(-1);
  const remaining = activity.due ? daysBetween(today, activity.due) : null;
  const due = remaining === null ? '' : remaining === 0 ? '오늘 예정' :
    remaining < 0 ? `${-remaining}일 지남` : `${remaining}일 남음`;
  return <article className="dplus-card">
    <b>{activity.name}</b>
    <div className="dplus-meta">
      {last && <span>마지막 수행 {last}{last !== today && ` · D+${daysBetween(last, today)}`}</span>}
      {activity.due && <span>예정 {activity.due} · {due}</span>}
    </div>
    <PerformedIntervals records={activity.records} today={today} />
  </article>;
}

export function PerformedIntervals({ records, today }: { records: string[]; today: string }) {
  const intervals = performedIntervals(records, today);
  const max = Math.max(1, ...intervals.map(interval => interval.days));
  return <details className="performed-intervals">
    <summary>수행 간격{intervals.length > 0 && ` · 최근 ${intervals.at(-1)!.days}일`}</summary>
    {intervals.length ? <>
      <p>평균 {Math.round(intervals.reduce((sum, interval) => sum + interval.days, 0) / intervals.length * 10) / 10}일</p>
      <ol className="dplus-chart" aria-label="최근 수행 간격 그래프">
        {intervals.map(({ start, end, days }) => <li key={end}>
          <span><time dateTime={start}>{start.slice(5)}</time> ~ <time dateTime={end}>{end.slice(5)}</time></span>
          <span className="dplus-bar-track" aria-hidden="true">
            <span style={{ width: `${days / max * 100}%` }} />
          </span>
          <span>{days}일</span>
        </li>)}
      </ol>
    </> : <p>수행 날짜가 두 개 쌓이면 간격을 볼 수 있어요.</p>}
  </details>;
}

export function DPlusDayToday({ today, active, importing, onImport, importedKeys }: {
  today: string;
  active: boolean;
  importing?: boolean;
  onImport?: (activities: DPlusDayActivity[]) => void;
  importedKeys?: ReadonlySet<string>;
}) {
  const [bookmark, setBookmark] = useState(() => native ? localStorage.getItem(bookmarkKey) : null);
  const [preview, setPreview] = useState<ReturnType<typeof parseDPlusDay>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const inputId = useId();
  const running = useRef(false);

  async function run(read: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await read(); }
    catch (e) {
      if ((e as Error).name !== 'AbortError' && (e as { code?: string }).code !== 'CANCELLED') {
        setError(e instanceof SyntaxError ? 'D+Day JSON 파일을 읽을 수 없어요.' : String((e as Error).message || e));
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function readDrive(value: string) {
    const file = await VaultAccess.readDPlusDay({ bookmark: value });
    const parsed = parseDPlusDay(file.content);
    const next = file.bookmark ?? value;
    localStorage.setItem(bookmarkKey, next);
    setBookmark(next);
    setPreview(parsed);
  }

  async function readFile(file: File) {
    if (file.size > maximumDPlusDaySize) throw new Error('5MB 이하의 D+Day 파일을 열 수 있어요.');
    setPreview(parseDPlusDay(await file.text()));
    setBookmark(null);
  }

  useEffect(() => {
    if (!active || !bookmark) return;
    const refresh = () => { if (document.visibilityState === 'visible') void run(() => readDrive(bookmark)); };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    const handle = reminders.addListener('foreground', refresh).catch(() => undefined);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      void handle.then(listener => listener?.remove());
    };
  }, [active, bookmark]);

  if (!active) return null;
  const available = preview?.activities.filter(activity => !importedKeys?.has(activity.transfer.origin.key)) ?? [];
  const groups = preview && groupDPlusDay(available, today);
  const mainGroups = groups && Object.entries(groups).filter(([name, items]) => name !== '다른 활동' && items.length);
  const transfer = available.filter(activity => selected.includes(activity.id));

  return <section className="dplus-today" aria-label="D+Day 활동">
    <div className="dplus-heading">
      <h2>D+Day 활동</h2>
      {bookmark && <button className="link" disabled={busy} onClick={() => void run(() => readDrive(bookmark))}>활동 새로고침</button>}
    </div>
    {!preview && !bookmark && <p>Drive 동기화 폴더를 연결하거나 D+Day에서 내보낸 JSON을 열어 수행 기록을 볼 수 있어요.</p>}
    <div className="dplus-actions">
      {(native || isFsAccessSupported()) && <button className="link" disabled={busy} onClick={() => void run(async () => {
        if (native) {
          const folder = await VaultAccess.pickFolder();
          await readDrive(folder.bookmark);
        } else {
          const folder = await pickVault();
          await readFile(await (await folder.getFileHandle('DPlusDay.sync.json')).getFile());
        }
      })}>{bookmark ? 'D+Day 폴더 변경' : 'D+Day 폴더 연결'}</button>}
      <input className="dplus-file" type="file" id={inputId} accept=".json,application/json" disabled={busy} onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void run(() => readFile(file));
      }} />
      <label htmlFor={inputId}>D+Day JSON 열기</label>
    </div>
    {preview?.savedAt && <p className="dplus-source">D+Day 저장 {dateTime.format(preview.savedAt)}</p>}
    {busy && <p role="status">D+Day 활동 읽는 중…</p>}
    {error && <p className="task-error" role="alert">{error}{preview && ' 마지막으로 읽은 내용을 표시해요.'}</p>}
    {preview && !available.length && <p>{preview.activities.length ? '모든 활동을 Todo로 가져왔어요.' : '표시할 D+Day 활동이 없어요.'}</p>}
    {onImport && !!available.length && <details className="dplus-migrate">
      <summary>Todo로 이관</summary>
      <p>선택한 활동의 규칙과 수행 기록을 할 일 폴더에 복사해요. 미리 알림 연결은 카드에서 따로 시작해요.</p>
      <fieldset disabled={busy || importing}>
        <button type="button" className="link" onClick={() => setSelected(available.map(activity => activity.id))}>모두 선택</button>
        {available.map(activity => <label key={activity.id}>
          <input type="checkbox" checked={selected.includes(activity.id)} onChange={e => setSelected(e.target.checked
            ? [...selected, activity.id] : selected.filter(id => id !== activity.id))} />
          <span>{activity.name} · {activity.records.length}회</span>
        </label>)}
        <button type="button" disabled={!transfer.length} onClick={() => onImport(transfer)}>
          Todo에 {transfer.length}개 복사
        </button>
      </fieldset>
    </details>}
    {mainGroups && mainGroups.map(([name, items]) => <section key={name}>
      <h3>{name}</h3>
      {items.map(activity => <DPlusDayCard key={activity.id} activity={activity} today={today} />)}
    </section>)}
    {!!groups?.['다른 활동'].length && <details className="dplus-other">
      <summary>다른 활동 {groups['다른 활동'].length}개</summary>
      {groups['다른 활동'].map(activity => <DPlusDayCard key={activity.id} activity={activity} today={today} />)}
    </details>}
  </section>;
}
