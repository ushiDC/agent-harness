import { ToolRegistry, defineTool } from './core/tools/index.js';
import { fetchPageTool } from './core/tools/fetch-page.js';

const registry = new ToolRegistry();

registry.register(fetchPageTool);
registry.register(
  defineTool<{ text: string }>({
    name: 'echo',
    description: '把输入原样返回，用来测试工具链路',
    parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    async execute(args) {
      return { content: args.text };
    },
  }),
);

console.log('可见工具:', registry.schemas().map((s) => s.name));

const ctx = { cwd: process.cwd(), signal: AbortSignal.timeout(30_000) };

const ok = await registry.execute({ id: 'call_1', name: 'echo', arguments: JSON.stringify({ text: '工具链路通了' }) }, ctx);
console.log('[echo]', ok);

const badType = await registry.execute({ id: 'call_2', name: 'echo', arguments: JSON.stringify({ text: 123 }) }, ctx);
console.log('[bad type]', badType);

const badJson = await registry.execute({ id: 'call_3', name: 'echo', arguments: '{text: 1}' }, ctx);
console.log('[bad json]', badJson);

const missing = await registry.execute({ id: 'call_4', name: 'nope', arguments: '{}' }, ctx);
console.log('[missing]', missing);

const page = await registry.execute(
  { id: 'call_5', name: 'fetch_page', arguments: JSON.stringify({ url: 'https://example.com' }) },
  ctx,
);
console.log('[fetch_page meta]', page.meta);
console.log('[fetch_page 正文]');
console.log(page.content.slice(0, 400));
