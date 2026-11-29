import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { defineTool, type ToolContext, type ToolResult } from './types.js';

const MAX_CONTENT_BYTES = 2_000_000;

export interface SaveFileArgs {
  path: string;
  content: string;
}

export const saveFileTool = defineTool<SaveFileArgs>({
  name: 'save_file',
  description:
    '把文本写入工作目录下的文件（自动创建子目录）。' +
    'path 必须是相对工作目录的路径，例如 data/links.json。用于保存抓取结果。',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '相对路径，如 data/links.json' },
      content: { type: 'string', description: '要写入的完整文本' },
    },
    required: ['path', 'content'],
    additionalProperties: false,
  },

  async execute(args: SaveFileArgs, ctx: ToolContext): Promise<ToolResult> {
    const content = String(args.content ?? '');
    if (Buffer.byteLength(content, 'utf8') > MAX_CONTENT_BYTES) {
      return { content: `错误：内容过大（上限 ${MAX_CONTENT_BYTES} 字节）`, isError: true };
    }

    const target = resolve(ctx.cwd, String(args.path ?? ''));
    const rel = relative(ctx.cwd, target);

    // 沙箱：只允许写工作目录内部。没有这一行，模型可以写 ~/.bashrc
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
      return { content: `错误：不允许写到工作目录之外（${String(args.path)}）`, isError: true };
    }

    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, 'utf8');

    return {
      content: `已写入 ${rel}（${Buffer.byteLength(content, 'utf8')} 字节）`,
      meta: { path: rel, bytes: Buffer.byteLength(content, 'utf8') },
    };
  },
});
