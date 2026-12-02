import { Capacitor } from '@capacitor/core';
import { slugify } from './notes.js';
import { VaultAccess } from './vault.js';

type CompanyFolder = { bookmark: string; name: string };
type MarkdownFile = { filename: string; content: string };

const folderKey = 'geogiseo.company.folder';

export function restoreCompanyFolder(): CompanyFolder | null {
  if (Capacitor.getPlatform() !== 'ios') return null;
  try {
    const folder = JSON.parse(localStorage.getItem(folderKey) ?? 'null');
    return typeof folder?.bookmark === 'string' && typeof folder.name === 'string' ? folder : null;
  } catch {
    return null;
  }
}

export async function pickCompanyFolder(): Promise<CompanyFolder> {
  const folder = await VaultAccess.pickFolder();
  localStorage.setItem(folderKey, JSON.stringify(folder));
  return folder;
}

export async function writeCompanyMemo(folder: CompanyFolder, file: MarkdownFile): Promise<string> {
  const result = await VaultAccess.writeNote({
    bookmark: folder.bookmark, path: file.filename, content: file.content, keepBoth: true,
  });
  if (result.bookmark) {
    folder.bookmark = result.bookmark;
    localStorage.setItem(folderKey, JSON.stringify(folder));
  }
  return result.filename;
}

export async function exportMemoToFiles(file: MarkdownFile): Promise<string> {
  return (await VaultAccess.exportNote(file)).filename;
}

export function companyMarkdown(title: string, body: string): MarkdownFile {
  const heading = title.trim().replace(/\s*[\r\n]+\s*/g, ' ');
  const firstLine = body.split(/\r?\n/).find(line => line.trim())?.trim()
    .replace(/^#{1,6}\s+/, '').replace(/\s+#+$/, '').trim();
  let stem = slugify((heading || firstLine || '메모').normalize('NFC')).replace(/[\uD800-\uDBFF]$/, '');
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(stem)) stem = `memo-${stem}`;
  const escapedTitle = heading.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, '\\$&');
  const content = heading && firstLine !== heading ? `# ${escapedTitle}\n\n${body}` : body;
  return { filename: `${stem}.md`, content: content.endsWith('\n') ? content : `${content}\n` };
}
