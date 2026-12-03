import { useState } from 'react';
import type { CompanyMailEntry } from './company-mail.js';
import { ReadingContent } from './ReadingContent.js';

function mailStatus(entry: CompanyMailEntry): string {
  return entry.status === 'accepted' ? '발송 접수됨' : '발송 확인 필요';
}

export function CompanyMailHistory({ entries }: { entries: CompanyMailEntry[] | null }) {
  const [selectedId, setSelectedId] = useState<string>();
  const selected = entries?.find(entry => entry.id === selectedId);

  if (!entries) return <p role="alert">메일 이력을 읽을 수 없어요.</p>;
  if (!entries.length) return <p className="muted">회사 메일 발송 이력이 없어요.</p>;
  if (!selected) return entries.map(entry => (
    <button key={entry.id} type="button" className="reader-item" onClick={() => setSelectedId(entry.id)}>
      <strong>{entry.subject}</strong>
      <span>{new Date(entry.acceptedAt ?? entry.createdAt).toLocaleString('ko')} · {mailStatus(entry)}</span>
    </button>
  ));

  return (
    <>
      <button type="button" className="vault-btn" onClick={() => setSelectedId(undefined)}>‹ 이력 목록</button>
      <h2>{selected.subject}</h2>
      <p className="muted small">{selected.recipient} · {new Date(selected.acceptedAt ?? selected.createdAt).toLocaleString('ko')}</p>
      <p role="status">{mailStatus(selected)}</p>
      {selected.error && <p>{selected.error}</p>}
      <ReadingContent content={selected.content} />
    </>
  );
}
