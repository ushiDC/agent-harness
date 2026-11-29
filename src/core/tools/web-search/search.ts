import type { ToolContext } from '../types.js';
import { bingBackend } from './bing.js';
import { fuseResults, type FusedResult } from './fuse.js';
import { so360Backend } from './so360.js';
import type { SearchBackend, SearchResult } from './types.js';

export const backends: Record<string, SearchBackend> = {
  bing: bingBackend,
  so360: so360Backend,
};

export interface SearchOptions {
  limit: number;
  backends?: string[];
  ctx: ToolContext;
}

export interface BackendReport {
  name: string;
  count: number;
  error?: string;
}

export interface SearchOutcome {
  results: FusedResult[];
  perBackend: BackendReport[];
}

/** 并行查所有后端；单个失败不影响整体 */
export async function searchWeb(query: string, opts: SearchOptions): Promise<SearchOutcome> {
  const names = opts.backends?.length ? opts.backends : Object.keys(backends);
  const selected = names.map((n) => backends[n]).filter((b): b is SearchBackend => Boolean(b));

  const settled = await Promise.allSettled(selected.map((backend) => backend.search(query, opts.limit, opts.ctx)));

  const groups: SearchResult[][] = [];
  const perBackend: BackendReport[] = [];

  settled.forEach((outcome, index) => {
    const name = selected[index]?.name ?? names[index] ?? 'unknown';
    if (outcome.status === 'fulfilled') {
      groups.push(outcome.value);
      perBackend.push({ name, count: outcome.value.length });
    } else {
      perBackend.push({
        name,
        count: 0,
        error: outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason),
      });
    }
  });

  return { results: fuseResults(groups).slice(0, opts.limit), perBackend };
}
