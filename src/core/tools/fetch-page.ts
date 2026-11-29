import { htmlToText } from './html.js';
import { fetchText } from './http.js';
import { defineTool, type ToolContext, type ToolResult } from './types.js';

const MAX_CHARS_DEFAULT = 8_000;

export interface FetchPageArgs {
  url: string;
  maxChars?: number;
}

export const fetchPageTool = defineTool<FetchPageArgs>({
  name: 'fetch_page',
  description:
    '抓取一个网页并返回清洗后的正文文本（已去掉 HTML 标签、脚本和样式）。' +
    '当你需要阅读某个网址的实际内容时使用它。只支持 http/https。',
  parameters: {
    type: 'object',
    properties: {
      url: { type: 'string', description: '完整网址，必须以 http:// 或 https:// 开头' },
      maxChars: { type: 'integer', description: `最多返回多少字符，默认 ${MAX_CHARS_DEFAULT}，上限 50000` },
    },
    required: ['url'],
    additionalProperties: false,
  },

  async execute(args: FetchPageArgs, ctx: ToolContext): Promise<ToolResult> {
    const maxChars = Math.min(Math.max(args.maxChars ?? MAX_CHARS_DEFAULT, 500), 50_000);
    const outcome = await fetchText(String(args.url ?? '').trim(), ctx);
    if (!outcome.ok) return { content: outcome.error, isError: true, meta: outcome.meta };

    const { page } = outcome;
    const looksHtml = page.contentType.includes('html') || /^\s*</.test(page.html.slice(0, 200));
    const text = looksHtml ? htmlToText(page.html) : page.html;
    const content = text.slice(0, maxChars);

    return {
      content,
      meta: {
        url: page.finalUrl,
        status: page.status,
        contentType: page.contentType,
        rawBytes: page.bytes,
        rawChars: text.length,
        returnedChars: content.length,
        truncated: text.length > content.length,
      },
    };
  },
});
