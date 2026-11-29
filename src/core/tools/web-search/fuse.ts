import { normalizeUrl, type SearchResult } from './types.js';

/** RRF 的平滑常数，搜索引擎常用 60 */
const RRF_K = 60;

export interface FusedResult {
  title: string;
  url: string;
  snippet: string;
  score: number;
  sources: Array<{ source: string; rank: number }>;
}

/**
 * score = Σ 1 / (K + rank)
 * 两个后端都命中的结果自然加分，排在前面的后端不会垄断结果。
 */
export function fuseResults(groups: SearchResult[][]): FusedResult[] {
  const merged = new Map<string, FusedResult>();

  for (const group of groups) {
    for (const item of group) {
      const key = normalizeUrl(item.url);

      let entry = merged.get(key);
      if (!entry) {
        entry = { title: item.title, url: item.url, snippet: item.snippet, score: 0, sources: [] };
        merged.set(key, entry);
      }

      entry.score += 1 / (RRF_K + item.rank);
      entry.sources.push({ source: item.source, rank: item.rank });
      if (item.snippet.length > entry.snippet.length) entry.snippet = item.snippet;
    }
  }

  return [...merged.values()].sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));
}
