/**
 * Files in and out of the app. Android project: the download fallback (the
 * share sheet is disabled). iPhone project: a fake share sheet that keeps the
 * file in memory (what Safari really uses; Playwright's WebKit can't save blob
 * downloads). The fixtures call prepareFileSharing on every phone.
 */
import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';

export interface CapturedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

type SharedWindow = { __shared: { name: string; type: string; bytes: number[] }[] };

/** Call before the first page.goto. */
export async function prepareFileSharing(page: Page, browserName: string): Promise<void> {
  if (browserName === 'webkit') {
    await page.addInitScript(() => {
      const w = window as unknown as SharedWindow;
      w.__shared = [];
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: { files: File[] }) => {
          // Raw bytes: File.text() would strip a UTF-8 BOM.
          for (const f of data.files) w.__shared.push({ name: f.name, type: f.type, bytes: [...new Uint8Array(await f.arrayBuffer())] });
        },
      });
    });
  } else {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    });
  }
}

async function fromDownload(download: Download): Promise<CapturedFile> {
  return { name: download.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await download.path()) };
}

/** Runs `trigger` (a tap that shares or downloads a file) and returns that file. */
export async function captureFile(page: Page, browserName: string, trigger: () => Promise<void>): Promise<CapturedFile> {
  if (browserName !== 'webkit') {
    const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
    return fromDownload(download);
  }
  const before = await page.evaluate(() => (window as unknown as SharedWindow).__shared.length);
  await trigger();
  await page.waitForFunction((n) => (window as unknown as SharedWindow).__shared.length > n, before);
  const f = await page.evaluate(() => {
    const list = (window as unknown as SharedWindow).__shared;
    return list[list.length - 1]!;
  });
  return { name: f.name, mimeType: f.type || 'application/json', buffer: Buffer.from(f.bytes) };
}

export const jsonFile = (name: string, value: unknown): CapturedFile => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
});

export const csvFile = (name: string, text: string): CapturedFile => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

/** Text of a CSV export without its UTF-8 BOM, split into lines. */
export function csvLines(file: CapturedFile): { bom: boolean; lines: string[] } {
  const text = file.buffer.toString('utf8');
  const bom = text.charCodeAt(0) === 0xfeff;
  return { bom, lines: (bom ? text.slice(1) : text).trimEnd().split('\r\n') };
}
