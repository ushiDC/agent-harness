import { fetchText } from '../http.js';
import { decodeEntities } from '../html.js';
import type { ToolContext } from '../types.js';
import { plainText, type SearchBackend, type SearchResult } from './types.js';

const ENDPOINT = 'https://cn.bing.com/search';

/**
 * Bing 的结果是 <li class="b_algo"> 块，块内标题在 <h2><a href="...">，
 * 摘要在第一个 <p>。不引 DOM 库，按容器切块 + 正则取字段。
 */
export function parseBing(html: string): SearchResult[] {
  const chunks = html.split('<li class="b_algo"').slice(1);
  const results: SearchResult[] = [];

  for (const chunk of chunks) {
    const block = chunk.split('<li class="b_algo"')[0];

    const anchor = block.match(/<h2[^>]*>[\s\S]{0,400}?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;

    const href = decodeEntities(anchor[1]);
    if (!/^https?:\/\//i.test(href)) continue;

    const title = plainText(decodeEntities(anchor[2]), 160);
    const snippetMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);

    results.push({
      title: title || href,
      url: href,
      snippet: snippetMatch ? plainText(decodeEntities(snippetMatch[1])) : '',
      source: 'bing',
      rank: results.length + 1,
    });
  }

  return results;
}

export const bingBackend: SearchBackend = {
  name: 'bing',
  label: 'Bing 中文',

  async search(query: string, limit: number, ctx: ToolContext) {
    const url = `${ENDPOINT}?q=${encodeURIComponent(query)}&count=${Math.min(limit * 2, 30)}&setlang=zh-CN&ensearch=0`;
    const outcome = await fetchText(url, ctx, 'text/html');
    if (!outcome.ok) throw new Error(outcome.error);
    return parseBing(outcome.page.html).slice(0, limit);
  },
};
