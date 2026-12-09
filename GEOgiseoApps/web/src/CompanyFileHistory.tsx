import { useEffect, useState, type ReactNode } from 'react';
import {
  loadCompanyFileHistory, loadLegacyCompanyFileHistory, type SavedCompanyFile,
} from './company-history.js';
import { ReadingContent } from './ReadingContent.js';

function knownFilename(entry: SavedCompanyFile): string {
  const filename = entry.filename.trim();
  return /^file$/i.test(filename) ? '' : filename;
}

function historyTitle(entry: SavedCompanyFile): string {
  return entry.title || knownFilename(entry).replace(/(?: \d{4}-\d{6}-\d{3})?\.md$/i, '') || '이전 저장 기록';
}

export function CompanyFileHistory({ navigation, children }: { navigation: ReactNode; children?: ReactNode }) {
  const [entries, setEntries] = useState(loadLegacyCompanyFileHistory);
  const [selected, setSelected] = useState<SavedCompanyFile | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const selectedFilename = selected ? knownFilename(selected) : '';

  useEffect(() => {
    let active = true;
    loadCompanyFileHistory().then(entries => {
      if (!active) return;
      setEntries(entries);
      setStatus('ready');
    }, () => {
      if (active) setStatus('error');
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="tab-pane">
      <div className="tab-header">
        {selected
          ? <button type="button" className="vault-btn" onClick={() => setSelected(null)}>‹ 이력 목록</button>
          : <strong>문서</strong>}
      </div>
      {selected ? (
        <div key="detail" className="reader-scroll company-file-detail">
          <h2>{historyTitle(selected)}</h2>
          <p className="muted small">{new Date(selected.savedAt).toLocaleString('ko')}</p>
          {selectedFilename && <p className="muted small">{selectedFilename}</p>}
          {selected.content === undefined
            ? <p>이전 버전에서는 저장 시각과 파일명만 기록했어요. 본문은 파일 앱의 저장 위치에서 열 수 있어요.</p>
            : <ReadingContent content={selected.content} />}
        </div>
      ) : (
        <>
          {navigation}
          <div key="history" className="reader-scroll">
            {status === 'loading' && <p className="muted" role="status">회사 저장 이력을 불러오는 중…</p>}
            {status === 'error' && <p role="alert">새 회사 저장 이력을 불러오지 못했어요.</p>}
            {status === 'ready' && entries.length === 0 && <p className="muted">회사 파일 저장 이력이 없어요.</p>}
            {entries.map((entry, index) => (
              <button
                key={`${entry.savedAt}-${index}`}
                type="button"
                className="reader-item company-file-entry"
                onClick={() => setSelected(entry)}
              >
                <strong>{historyTitle(entry)}</strong>
                <span>{new Date(entry.savedAt).toLocaleString('ko')}</span>
              </button>
            ))}
            {children}
          </div>
        </>
      )}
    </div>
  );
}
