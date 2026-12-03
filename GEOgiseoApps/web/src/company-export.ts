import { slugify } from './notes.js';
import { VaultAccess } from './vault.js';

type MarkdownFile = { filename: string; content: string };
type SavedCompanyFile = { filename: string; savedAt: number };

const historyKey = 'geogiseo.company.files';

export function loadCompanyFileHistory(): SavedCompanyFile[] {
  try {
    const entries = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
    return Array.isArray(entries) ? entries.filter(entry =>
      typeof entry?.filename === 'string' && Number.isFinite(entry.savedAt),
    ) : [];
  } catch {
    return [];
  }
}

export function recordCompanyFile(filename: string): SavedCompanyFile[] {
  const entries = [{ filename, savedAt: Date.now() }, ...loadCompanyFileHistory()];
  localStorage.setItem(historyKey, JSON.stringify(entries));
  return entries;
}

export async function exportMemoToFiles(file: MarkdownFile): Promise<string> {
  return (await VaultAccess.exportNote(file)).filename;
}

export function companyFileMarkdown(title: string, body: string, savedAt = new Date()): MarkdownFile {
  const heading = title.trim().replace(/\s*[\r\n]+\s*/g, ' ');
  const firstLine = body.split(/\r?\n/).find(line => line.trim())?.trim()
    .replace(/^#{1,6}\s+/, '').replace(/\s+#+$/, '').trim();
  let stem = slugify((heading || firstLine || '메모').normalize('NFC'));
  // iOS 파일 제공자와 Windows 앱이 한글 파일명을 서로 다른 형태로 정규화할 수 있다.
  if (!/^[a-z0-9-]+$/.test(stem)) stem = `memo-${savedAt.toISOString().replace(/[:.]/g, '-')}`;
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(stem)) stem = `memo-${stem}`;
  const escapedTitle = heading.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&');
  const content = heading && firstLine !== heading ? `# ${escapedTitle}\n\n${body}` : body;
  return { filename: `${stem}.md`, content: content.endsWith('\n') ? content : `${content}\n` };
}
