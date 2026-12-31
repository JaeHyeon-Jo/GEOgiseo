import { parseNote, serializeNote } from '@geogiseo/core';
import { VaultAccess } from './vault.js';

export type CompanyMarkdownFile = { filename: string; content: string; title: string };

export async function exportMemoToFiles({ filename, content }: CompanyMarkdownFile): Promise<string> {
  const result = await VaultAccess.exportNote({ filename, content });
  // 일부 iOS 파일 제공자는 저장한 이름 대신 "file" 같은 경로 끝 부분을 돌려준다.
  const savedName = result.filename?.trim() ?? '';
  return /\.md$/i.test(savedName) ? savedName : filename;
}

export function cardFilename(title: string, savedAt: Date, keepBoth = false): string {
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

  // 자동 이름 변경의 최대 접미사는 -1000이다. 할 일 폴더의 한글 파일명이
  // 파일 제공자에서 NFD로 바뀌어도 접미사를 포함해 255바이트 안에 들어간다.
  const encoder = new TextEncoder();
  const limit = keepBoth ? 250 : 255;
  let byteLength = suffix.length;
  let name = '';
  for (const character of stem) {
    byteLength += encoder.encode(keepBoth ? character.normalize('NFD') : character).length;
    if (byteLength > limit) break;
    name += character;
  }
  return name.replace(/[. ]+$/, '') + suffix;
}

export function companyFileMarkdown(title: string, body: string, savedAt = new Date()): CompanyMarkdownFile {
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
  const cardTitle = (title.trim() || firstLine || '메모').normalize('NFC');
  const header = serializeNote({ body: '', locations: [], tags: [], extraFrontmatter }).trimEnd();
  const content = `${header}\n${body}`;
  const filename = cardFilename(cardTitle, savedAt);
  return { filename, title: cardTitle, content: content.endsWith('\n') ? content : `${content}\n` };
}
