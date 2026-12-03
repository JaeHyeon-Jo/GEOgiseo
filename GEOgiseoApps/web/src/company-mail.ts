export interface CompanyMailEntry {
  id: string;
  recipient: string;
  endpoint: string;
  subject: string;
  filename: string;
  content: string;
  createdAt: number;
  status: 'pending' | 'accepted' | 'failed';
  acceptedAt?: number;
  error?: string;
}

const historyKey = 'geogiseo.company.mail.history';

export function loadCompanyMailHistory(): CompanyMailEntry[] {
  const entries = JSON.parse(localStorage.getItem(historyKey) ?? '[]') as CompanyMailEntry[];
  if (!Array.isArray(entries) || entries.some(entry =>
    !entry || typeof entry.id !== 'string' || typeof entry.recipient !== 'string' ||
    typeof entry.endpoint !== 'string' || typeof entry.subject !== 'string' ||
    typeof entry.filename !== 'string' || typeof entry.content !== 'string' ||
    !Number.isFinite(entry.createdAt) || !['pending', 'accepted', 'failed'].includes(entry.status)
  )) throw new Error('회사 메일 이력을 읽을 수 없어요.');
  return entries;
}
