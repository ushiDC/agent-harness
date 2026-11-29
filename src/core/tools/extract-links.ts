import { extractLinks } from './html.js';
import { fetchText } from './http.js';
import { defineTool, type ToolContext, type ToolResult } from './types.js';

export interface ExtractLinksArgs {
  url: string;
  limit?: number;
}

export const extractLinksTool = defineTool<ExtractLinksArgs>({
  name: 'extract_links',
  description:
    '抓取一个网页并提取其中的超链接（<a href>），返回绝对 URL 列表。' +
    '用于发现「接下来还能爬哪些页面」。比 fetch_page 更适合做链接发现。',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', description: '完整网址，必须以 http:// 或 https:// 开头' },
      limit: { type: 'integer', description: '最多返回多少条，默认 50，上限 200' },
    },
    required: ['url'],
    additionalProperties: false,
  },

  async execute(args: ExtractLinksArgs, ctx: ToolContext): Promise<ToolResult> {
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const outcome = await fetchText(String(args.url ?? '').trim(), ctx);
    if (!outcome.ok) return { content: outcome.error, isError: true, meta: outcome.meta };

    const all = extractLinks(outcome.page.html, outcome.page.finalUrl);
    const links = all.slice(0, limit);

    if (links.length === 0) {
      return { content: '（页面里没有找到链接）', meta: { url: outcome.page.finalUrl, total: 0 } };
    }

    return {
      content: links.map((link, i) => `${i + 1}. ${link.text || '(无文字)'} — ${link.href}`).join('\n'),
      meta: {
        url: outcome.page.finalUrl,
        total: all.length,
        returned: links.length,
        truncated: all.length > links.length,
      },
    };
  },
});
