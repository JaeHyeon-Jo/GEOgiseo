import { useState } from 'react';
import { canRetryCompanyMail, type CompanyMailEntry, type CompanyMailSettings } from './company-mail.js';
import { ReadingContent } from './ReadingContent.js';

export function CompanyMailForm({ settings, disabled, onSave, onClear }: {
  settings: CompanyMailSettings | null;
  disabled: boolean;
  onSave: (settings: CompanyMailSettings) => void;
  onClear: () => void;
}) {
  const [recipient, setRecipient] = useState(settings?.recipient ?? '');
  const [endpoint, setEndpoint] = useState(settings?.endpoint ?? '');
  const [token, setToken] = useState(settings?.token ?? '');

  return (
    <form className="company-mail-form" onSubmit={event => {
      event.preventDefault();
      onSave({ recipient, endpoint, token });
    }}>
      <label>받는 주소<input type="email" value={recipient} onChange={e => setRecipient(e.target.value)} autoComplete="email" required /></label>
      <details open={!settings || undefined}>
        <summary>발송 서버 연결</summary>
        <label>서버 주소<input type="url" value={endpoint} onChange={e => setEndpoint(e.target.value)} placeholder="https://" required /></label>
        <label>연결 키<input type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" required /></label>
      </details>
      <div className="vault-actions">
        {settings && <button type="button" className="vault-btn" disabled={disabled} onClick={() => {
          onClear();
          setRecipient(''); setEndpoint(''); setToken('');
        }}>연결 해제</button>}
        <button type="submit" className="vault-btn" disabled={disabled}>메일 설정 저장</button>
      </div>
      {settings && <p className="muted small" role="status">{settings.recipient}로 발송</p>}
    </form>
  );
}

function mailStatus(entry: CompanyMailEntry, activeId: string | null): string {
  if (entry.id === activeId) return '발송 중…';
  return entry.status === 'accepted' ? '발송 접수됨' : '발송 확인 필요';
}

export function CompanyMailHistory({ entries, settings, activeId, busy, onRetry }: {
  entries: CompanyMailEntry[] | null;
  settings: CompanyMailSettings | null;
  activeId: string | null;
  busy: boolean;
  onRetry: (entry: CompanyMailEntry) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const selected = entries?.find(entry => entry.id === selectedId);

  if (!entries) return <p role="alert">메일 이력을 읽을 수 없어요.</p>;
  if (!entries.length) return <p className="muted">회사 메일 발송 이력이 없어요.</p>;
  if (!selected) return entries.map(entry => (
    <button key={entry.id} type="button" className="reader-item" onClick={() => setSelectedId(entry.id)}>
      <strong>{entry.subject}</strong>
      <span>{new Date(entry.acceptedAt ?? entry.createdAt).toLocaleString('ko')} · {mailStatus(entry, activeId)}</span>
    </button>
  ));

  return (
    <>
      <button type="button" className="vault-btn" onClick={() => setSelectedId(undefined)}>‹ 이력 목록</button>
      <h2>{selected.subject}</h2>
      <p className="muted small">{selected.recipient} · {new Date(selected.acceptedAt ?? selected.createdAt).toLocaleString('ko')}</p>
      <p role="status">{mailStatus(selected, activeId)}</p>
      {selected.error && <p>{selected.error}</p>}
      {canRetryCompanyMail(selected, settings) && (
        <button type="button" className="vault-btn" disabled={busy} onClick={() => onRetry(selected)}>다시 시도</button>
      )}
      <ReadingContent content={selected.content} />
    </>
  );
}
