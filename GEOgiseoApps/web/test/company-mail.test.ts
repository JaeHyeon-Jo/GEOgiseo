import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  canRetryCompanyMail, createCompanyMailEntry, loadCompanyMailHistory, loadCompanyMailSettings,
  saveCompanyMailEntry, saveCompanyMailSettings, sendCompanyMail,
} from '../src/company-mail.js';

const settings = {
  recipient: 'worker@example.test',
  endpoint: 'https://mail.example.test/company-mail',
  token: 'fixture-only-token-abcdefghijklmnopqrstuvwxyz',
};

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

it('remembers the recipient and requires HTTPS for the relay', () => {
  expect(saveCompanyMailSettings({ ...settings, recipient: ' Worker@Example.Test ' })).toEqual(settings);
  expect(loadCompanyMailSettings()).toEqual(settings);
  expect(() => saveCompanyMailSettings({ ...settings, endpoint: 'http://mail.example.test/company-mail' })).toThrow('HTTPS');
});

it('keeps the same history entry and request ID when an uncertain request is retried', async () => {
  const fetchMail = vi.fn()
    .mockRejectedValueOnce(new TypeError('network'))
    .mockResolvedValueOnce(Response.json({ id: 'accepted-id' }, { status: 202 }));
  vi.stubGlobal('fetch', fetchMail);
  const entry = createCompanyMailEntry(settings, '', '테스트\n\n- 본문');
  saveCompanyMailEntry(entry);

  await expect(sendCompanyMail(entry, settings)).rejects.toThrow('network');
  const failed = { ...entry, status: 'failed' as const };
  saveCompanyMailEntry(failed);
  expect(loadCompanyMailHistory()).toEqual([failed]);
  await expect(sendCompanyMail(failed, settings)).resolves.toBeUndefined();
  expect(fetchMail.mock.calls[0]?.[1].body).toBe(fetchMail.mock.calls[1]?.[1].body);
  expect(JSON.parse(fetchMail.mock.calls[1]?.[1].body)).toEqual({
    requestId: entry.id, to: settings.recipient, subject: '테스트', filename: '테스트.md', content: '테스트\n\n- 본문\n',
  });

  const accepted = { ...entry, status: 'accepted' as const };
  expect(saveCompanyMailEntry(accepted)).toEqual([accepted]);
  expect(canRetryCompanyMail(accepted, settings)).toBe(false);
  expect(canRetryCompanyMail(failed, { ...settings, recipient: 'other@example.test' })).toBe(false);
  expect(canRetryCompanyMail({ ...failed, createdAt: Date.now() - 24 * 60 * 60 * 1000 }, settings)).toBe(false);
});
