import { parseNote, serializeNote } from '@geogiseo/core';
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

function cardFilename(title: string, savedAt: Date): string {
  let stem = title.normalize('NFC')
    .replace(/[\\/:*?"<>|#^\[\]\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '') || '메모';
  if (/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(stem)) stem = `memo-${stem}`;

  // 파일 제공자에서 같은 제목의 카드를 덮어쓰지 않도록 저장 시각을 붙인다.
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = pad(savedAt.getMonth() + 1) + pad(savedAt.getDate());
  const time = pad(savedAt.getHours()) + pad(savedAt.getMinutes()) + pad(savedAt.getSeconds());
  const milliseconds = String(savedAt.getMilliseconds()).padStart(3, '0');
  const suffix = ` ${date}-${time}-${milliseconds}.md`;

  // 접미사를 포함해 UTF-8 255바이트를 넘지 않도록 문자 단위로 자른다.
  const encoder = new TextEncoder();
  let byteLength = suffix.length;
  let name = '';
  for (const character of stem) {
    byteLength += encoder.encode(character).length;
    if (byteLength > 255) break;
    name += character;
  }
  return name.replace(/[. ]+$/, '') + suffix;
}

export function companyFileMarkdown(title: string, body: string, savedAt = new Date()): MarkdownFile {
  const extraFrontmatter: Record<string, unknown> = { 상태: '새로 들어옴' };
  const input = body.trimStart();
  if (/^---\r?\n상태[ \t]*:/.test(input)) {
    const header = input.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/)?.[0];
    if (!header) throw new Error('카드 머리말을 ---로 닫아 주세요.');
    const { 상태, 상대, 기한 } = parseNote(header).extraFrontmatter;
    if (typeof 상태 !== 'string' || !['새로 들어옴', '오늘', '나중에', '답 기다림'].includes(상태)) {
      throw new Error('상태는 새로 들어옴, 오늘, 나중에, 답 기다림 중 하나를 입력해 주세요.');
    }
    if (기한 != null && (typeof 기한 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(기한))) {
      throw new Error('기한은 YYYY-MM-DD 형식으로 입력해 주세요.');
    }
    extraFrontmatter.상태 = 상태;
    if (typeof 상대 === 'string' && 상대.trim()) extraFrontmatter.상대 = 상대.trim();
    if (기한) extraFrontmatter.기한 = 기한;
    body = input.slice(header.length);
  }

  const firstLine = body.split(/\r?\n/).find(line => line.trim())?.trim()
    .replace(/^(?:#{1,6}|[-+*]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '')
    .replace(/\s+#+$/, '').trim();
  const stem = title.trim() || firstLine || '메모';
  const header = serializeNote({ body: '', locations: [], tags: [], extraFrontmatter }).trimEnd();
  const content = `${header}\n${body}`;
  const filename = cardFilename(stem, savedAt);
  return { filename, content: content.endsWith('\n') ? content : `${content}\n` };
}
