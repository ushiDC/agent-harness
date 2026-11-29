import { defineTool, type ToolContext, type ToolResult } from '../types.js';
import { searchWeb } from './search.js';

export const WEB_SEARCH_BACKENDS = ['bing', 'so360'] as const;

export interface WebSearchArgs {
  query: string;
  limit?: number;
  backends?: string[];
}

export const webSearchTool = defineTool<WebSearchArgs>({
  name: 'web_search',
  description:
    '在互联网上搜索关键词，返回多个搜索引擎融合后的结果（标题、URL、摘要）。' +
    '当需要找资料、找目标站点入口、确认某个事实或链接时先用它，再用 fetch_page 读具体页面。',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: '搜索关键词，建议用具体名词而非整句' },
      limit: { type: 'integer', description: '返回条数，默认 8，上限 20' },
      backends: {
        type: 'array',
        items: { type: 'string', enum: [...WEB_SEARCH_BACKENDS] },
        description: '指定后端，如 ["bing"]；不传则查全部并融合',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },

  async execute(args: WebSearchArgs, ctx: ToolContext): Promise<ToolResult> {
    const query = String(args.query ?? '').trim();
    if (!query) return { content: '错误：query 不能为空', isError: true };

    const limit = Math.min(Math.max(args.limit ?? 8, 1), 20);
    const outcome = await searchWeb(query, { limit, backends: args.backends, ctx });

    if (outcome.results.length === 0) {
      const reasons = outcome.perBackend.filter((b) => b.error).map((b) => `${b.name}: ${b.error}`).join('；');
      return {
        content: `没有搜到结果${reasons ? `（${reasons}）` : ''}`,
        isError: true,
        meta: { query, perBackend: outcome.perBackend },
      };
    }

    const content = outcome.results
      .map((r, i) => {
        const lines = [`${i + 1}. ${r.title}`, `   ${r.url}`];
        if (r.snippet) lines.push(`   ${r.snippet}`);
        lines.push(`   [命中: ${r.sources.map((s) => `${s.source}#${s.rank}`).join(', ')}]`);
        return lines.join('\n');
      })
      .join('\n\n');

    return {
      content,
      meta: {
        query,
        fused: outcome.results.length,
        perBackend: outcome.perBackend.map((b) => `${b.name}:${b.count}${b.error ? '(失败)' : ''}`).join(' '),
      },
    };
  },
});
