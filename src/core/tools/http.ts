import type { ToolContext } from './types.js';

const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 20_000;

export interface FetchedPage {
  html: string;
  finalUrl: string;
  status: number;
  contentType: string;
  bytes: number;
}

export type FetchOutcome =
  | { ok: true; page: FetchedPage }
  | { ok: false; error: string; meta?: Record<string, unknown> };

/** 所有联网工具共用：统一超时、UA、大小限制、错误文案 */
export async function fetchText(url: string, ctx: ToolContext, accept = 'text/html'): Promise<FetchOutcome> {
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, error: `url 必须以 http:// 或 https:// 开头，收到 "${url}"` };
  }

  const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(TIMEOUT_MS)]);

  let res: Response;
  try {
    res = await fetch(url, {
      signal,
      redirect: 'follow',
      headers: {
        'user-agent': 'agent-harness/0.1 (crawler-lab; +https://example.com/bot)',
        accept: accept === 'text/html' ? 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8' : accept,
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
  } catch (err) {
    return { ok: false, error: `抓取失败（${err instanceof Error ? err.message : String(err)}）` };
  }

  if (!res.ok) {
    return { ok: false, error: `抓取失败：HTTP ${res.status} ${res.statusText}`, meta: { status: res.status } };
  }

  const declaredLength = Number(res.headers.get('content-length') ?? '0');
  if (declaredLength > MAX_BYTES) {
    return { ok: false, error: `页面过大（${declaredLength} 字节，上限 ${MAX_BYTES}）`, meta: { status: res.status } };
  }

  const html = await res.text();
  return {
    ok: true,
    page: {
      html,
      finalUrl: res.url || url,
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      bytes: html.length,
    },
  };
}
