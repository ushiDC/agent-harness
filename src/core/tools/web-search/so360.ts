import { fetchText } from '../http.js';
import { decodeEntities } from '../html.js';
import type { ToolContext } from '../types.js';
import { plainText, type SearchBackend, type SearchResult } from './types.js';

const ENDPOINT = 'https://www.so.com/s';

/**
 * 360 的两个坑：
 * 1. href 是 so.com 的跳转链，真实地址在 data-mdurl 属性里；不取它，融合去重会失效。
 * 2. class 里带多余空格，如 <h3   class="res-title"> 或 class="res-title " >。
 */
export function parse360(html: string): SearchResult[] {
  const chunks = html.split('class="res-list').slice(1);
  const results: SearchResult[] = [];

  for (const chunk of chunks) {
    const block = chunk.split('class="res-list')[0];

    const heading = block.match(/<h3[^>]*class="res-title[^"]*"[^>]*>\s*<a([^>]*)>([\s\S]*?)<\/a>/i);
    if (!heading) continue;

    const attrs = heading[1];
    const mdurl = attrs.match(/data-mdurl="([^"]+)"/i);
    const href = mdurl ? decodeEntities(mdurl[1]) : decodeEntities((attrs.match(/href="([^"]+)"/i) ?? [])[1] ?? '');
    if (!/^https?:\/\//i.test(href)) continue;

    // 过滤 360 站内的 AI/聚合页
    try {
      if (/(^|\.)so\.com$/i.test(new URL(href).hostname)) continue;
    } catch {
      continue;
    }

    const title = plainText(decodeEntities(heading[2]), 160);
    const snippet = plainText(block.slice(block.indexOf('</h3>') + 5), 240);

    results.push({
      title: title || href,
      url: href,
      snippet,
      source: 'so360',
      rank: results.length + 1,
    });
  }

  return results;
}

export const so360Backend: SearchBackend = {
  name: 'so360',
  label: '360 搜索',

  async search(query: string, limit: number, ctx: ToolContext) {
    const url = `${ENDPOINT}?q=${encodeURIComponent(query)}`;
    const outcome = await fetchText(url, ctx, 'text/html');
    if (!outcome.ok) throw new Error(outcome.error);
    return parse360(outcome.page.html).slice(0, limit);
  },
};
