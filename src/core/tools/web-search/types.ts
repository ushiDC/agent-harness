import type { ToolContext } from '../types.js';

/** 一条搜索结果，所有后端统一成这个结构 */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  /** 来自哪个后端 */
  source: string;
  /** 在该后端里的排名，从 1 开始（融合排序要用） */
  rank: number;
}

export interface SearchBackend {
  /** 机器名，写进 web_search 的 backends 参数 */
  name: string;
  /** 给人看的名字 */
  label: string;
  search(query: string, limit: number, ctx: ToolContext): Promise<SearchResult[]>;
}

/** 从 HTML 片段里挤出一段干净文字 */
export function plainText(html: string, max = 240): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** URL 归一化：融合去重时用，去掉 utm 参数、末尾斜杠、大小写差异 */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|spm|from|ref|referrer)/i.test(key)) u.searchParams.delete(key);
    }
    u.searchParams.sort();
    return u.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}
