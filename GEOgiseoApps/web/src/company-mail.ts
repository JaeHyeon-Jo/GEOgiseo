import { companyMarkdown } from './company-export.js';

export interface CompanyMailSettings {
  recipient: string;
  endpoint: string;
  token: string;
}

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

const settingsKey = 'geogiseo.company.mail.settings';
const historyKey = 'geogiseo.company.mail.history';
const retryWindowMs = 23 * 60 * 60 * 1000;
const emailPattern = /^[^\s@,;<>]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

function normalizedSettings(value: CompanyMailSettings): CompanyMailSettings {
  const recipient = value.recipient.trim().toLowerCase();
  if (!emailPattern.test(recipient)) throw new Error('받는 메일 주소를 확인해 주세요.');
  let endpoint: URL;
  try {
    endpoint = new URL(value.endpoint.trim());
  } catch {
    throw new Error('메일 발송 서버 주소를 확인해 주세요.');
  }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('HTTPS 메일 발송 서버 주소를 입력해 주세요.');
  }
  const token = value.token.trim();
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error('발송 서버 연결 키를 확인해 주세요.');
  return { recipient, endpoint: endpoint.href, token };
}

export function loadCompanyMailSettings(): CompanyMailSettings | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    return parsed ? normalizedSettings(parsed) : null;
  } catch {
    return null;
  }
}

export function saveCompanyMailSettings(value: CompanyMailSettings): CompanyMailSettings {
  const settings = normalizedSettings(value);
  localStorage.setItem(settingsKey, JSON.stringify(settings));
  return settings;
}

export function clearCompanyMailSettings(): void {
  localStorage.removeItem(settingsKey);
}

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

export function saveCompanyMailEntry(entry: CompanyMailEntry): CompanyMailEntry[] {
  const entries = loadCompanyMailHistory();
  const index = entries.findIndex(item => item.id === entry.id);
  if (index < 0) entries.unshift(entry);
  else entries[index] = entry;
  localStorage.setItem(historyKey, JSON.stringify(entries));
  return entries;
}

export function createCompanyMailEntry(settings: CompanyMailSettings, title: string, body: string): CompanyMailEntry {
  const file = companyMarkdown(title, body);
  const heading = (title.trim() || body.split('\n').find(line => line.trim())?.replace(/^\s*#+\s*/, '') || '메모')
    .replace(/[\x00-\x1f\x7f]+/g, ' ').trim() || '메모';
  const subject = heading.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
  const createdAt = Date.now();
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return {
    ...file,
    id: `${createdAt}-${nonce}`,
    recipient: settings.recipient,
    endpoint: settings.endpoint,
    subject,
    createdAt,
    status: 'pending',
  };
}

export function canRetryCompanyMail(entry: CompanyMailEntry, settings: CompanyMailSettings | null): boolean {
  return entry.status !== 'accepted' && entry.endpoint === settings?.endpoint
    && entry.recipient === settings.recipient && Date.now() - entry.createdAt < retryWindowMs;
}

const mailErrors: Record<string, string> = {
  unauthorized: '발송 서버 연결 키를 확인해 주세요.',
  recipient_not_allowed: '발송 서버에 허용된 받는 주소인지 확인해 주세요.',
  invalid_request: '메일 제목과 본문을 확인해 주세요.',
  message_too_large: '메모는 512KB 이하로 보내 주세요.',
  request_expired: '발송 결과를 받은편지함에서 확인해 주세요. 재시도 시간은 23시간이에요.',
};

export async function sendCompanyMail(entry: CompanyMailEntry, settings: CompanyMailSettings): Promise<void> {
  if (!canRetryCompanyMail(entry, settings)) throw new Error('보낸 주소와 발송 서버 설정을 확인해 주세요.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18_000);
  try {
    const response = await fetch(settings.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: entry.id,
        to: entry.recipient,
        subject: entry.subject,
        filename: entry.filename,
        content: entry.content,
      }),
      redirect: 'error',
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (response.status !== 202 || typeof result?.id !== 'string' || !result.id) {
      const detail = Object.hasOwn(mailErrors, result?.error) ? mailErrors[result.error] : undefined;
      throw new Error(detail ?? '메일 발송을 확인하지 못했어요. 이력에서 다시 시도할 수 있어요.');
    }
  } finally {
    clearTimeout(timeout);
  }
}
