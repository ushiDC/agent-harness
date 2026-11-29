import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgentLoop } from '../src/core/agent-loop/index.js';
import type { AgentEvent } from '../src/core/agent-loop/index.js';
import { DeepSeekProvider } from '../src/core/llm/deepseek.js';
import type { ChatRequest, ChatResult, Provider } from '../src/core/llm/types.js';
import { Session } from '../src/core/session/index.js';
import {
  ToolRegistry,
  defineTool,
  extractLinks,
  fetchPageTool,
  htmlToText,
  saveFileTool,
  validateArgs,
} from '../src/core/tools/index.js';

let passed = 0;
function ok(name: string): void {
  passed++;
  console.log(`  ✓ ${name}`);
}

// ---------- 1. 纯函数：清洗与链接 ----------
{
  const text = htmlToText(
    '<html><head><title>标题</title><style>.a{color:red}</style></head>' +
      '<body><h1>标题</h1><script>evil()</script><p>W&amp;orld</p><br/><p>&copy;2026</p></body></html>',
  );
  assert.match(text, /标题/);
  assert.doesNotMatch(text, /evil/);
  assert.doesNotMatch(text, /color:red/);
  assert.match(text, /W&orld/);
  assert.match(text, /©2026/);
  ok('htmlToText 去脚本样式、解码实体');

  const links = extractLinks(
    '<a href="/a">A 页</a><a href="/a#top">重复</a><a href="b/c?x=1&amp;y=2">B</a>' +
      '<a href="javascript:void(0)">坏</a><a href="mailto:x@y.com">邮件</a><a href="#s">锚点</a>',
    'https://example.com/root/index.html',
  );
  assert.deepEqual(
    links.map((l) => l.href),
    ['https://example.com/a', 'https://example.com/root/b/c?x=1&y=2'],
  );
  assert.equal(links[1].text, 'B');
  ok('extractLinks 补全相对路径、解实体、去重、过滤无效链接');
}

// ---------- 2. 校验器 ----------
{
  const schema = { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] };
  assert.equal(validateArgs(schema, { url: 1 }).ok, false);
  assert.equal(validateArgs(schema, {}).ok, false);
  assert.equal(validateArgs(schema, { url: 'https://example.com' }).ok, true);
  ok('validateArgs 拦住类型错误与缺字段');
}

// ---------- 3. 注册表 ----------
const dir = mkdtempSync(join(tmpdir(), 'ah-test-'));
const originalFetch = globalThis.fetch;

{
  globalThis.fetch = (async () =>
    new Response('<html><body><h1>Example Domain</h1><p>W&amp;orld</p><a href="/next">Next</a></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })) as typeof fetch;

  const registry = new ToolRegistry()
    .register(fetchPageTool)
    .register(saveFileTool)
    .register(
      defineTool<{ text: string }>({
        name: 'echo',
        description: 'echo',
        parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        async execute(args) {
          return { content: args.text };
        },
      }),
    );

  const ctx = { cwd: dir, signal: new AbortController().signal };

  const page = await registry.execute({ id: 'c1', name: 'fetch_page', arguments: '{"url":"https://example.com"}' }, ctx);
  assert.equal(page.isError, undefined);
  assert.match(page.content, /Example Domain/);

  assert.equal((await registry.execute({ id: 'c2', name: 'nope', arguments: '{}' }, ctx)).isError, true);
  assert.equal((await registry.execute({ id: 'c3', name: 'echo', arguments: '{oops' }, ctx)).isError, true);
  assert.equal((await registry.execute({ id: 'c4', name: 'echo', arguments: '{"text":123}' }, ctx)).isError, true);
  ok('ToolRegistry 把未知工具 / 坏 JSON / 类型错误都变成 isError');

  assert.equal(
    (await registry.execute({ id: 'c5', name: 'save_file', arguments: '{"path":"../evil.txt","content":"x"}' }, ctx)).isError,
    true,
  );
  assert.equal(
    (await registry.execute({ id: 'c6', name: 'save_file', arguments: '{"path":"/tmp/evil.txt","content":"x"}' }, ctx)).isError,
    true,
  );

  const saved = await registry.execute(
    { id: 'c7', name: 'save_file', arguments: '{"path":"data/links.json","content":"{\\"n\\":2}"}' },
    ctx,
  );
  assert.equal(saved.isError, undefined);
  assert.equal(readFileSync(join(dir, 'data', 'links.json'), 'utf8'), '{"n":2}');
  ok('save_file 写工作目录内、拒绝路径穿越');
}

// ---------- 4. Provider 翻译 ----------
{
  let captured: any;
  const provider = new DeepSeekProvider({
    apiKey: 'sk-test',
    fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
      captured = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  { id: 'call_1', type: 'function', function: { name: 'fetch_page', arguments: '{"url":"https://example.com"}' } },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch,
  });

  const result = await provider.chat({
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ name: 'fetch_page', description: 'x', parameters: { type: 'object' } }],
  });

  assert.equal(result.message.toolCalls?.[0]?.name, 'fetch_page');
  assert.equal(captured.tool_choice, 'auto');
  assert.equal(captured.stream, false);
  assert.equal(captured.tools[0].function.name, 'fetch_page');
  ok('DeepSeekProvider 正确翻译 tool_calls 与请求体');
}

// ---------- 5. Agent 主循环 ----------
{
  class ScriptedProvider implements Provider {
    readonly name = 'mock';
    readonly requests: ChatRequest[] = [];
    constructor(private readonly script: ChatResult[]) {}
    async chat(req: ChatRequest): Promise<ChatResult> {
      this.requests.push(req);
      return this.script[Math.min(this.requests.length - 1, this.script.length - 1)];
    }
  }

  globalThis.fetch = (async () =>
    new Response('<html><body><h1>Example Domain</h1></body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })) as typeof fetch;

  const tools = new ToolRegistry().register(fetchPageTool);
  const sessionFile = join(dir, 's1.jsonl');
  const session = new Session({ id: 's1', file: sessionFile });

  const provider = new ScriptedProvider([
    {
      message: {
        role: 'assistant',
        content: null,
        toolCalls: [{ id: 'call_1', name: 'fetch_page', arguments: '{"url":"https://example.com"}' }],
      },
    },
    { message: { role: 'assistant', content: '总结：示例域名。' } },
  ]);

  const events: AgentEvent[] = [];
  const result = await runAgentLoop('抓取并总结', {
    provider,
    model: 'deepseek-chat',
    tools,
    session,
    systemPrompt: '你是爬虫助手',
    cwd: dir,
    onEvent: (e) => events.push(e),
  });

  assert.equal(result.steps, 2);
  assert.equal(result.content, '总结：示例域名。');
  assert.equal(provider.requests.length, 2);
  assert.equal(provider.requests[1].messages[0].role, 'system');

  const toolMessage = provider.requests[1].messages.find((m) => m.role === 'tool');
  assert.ok(toolMessage);
  assert.equal(toolMessage.toolCallId, 'call_1');
  assert.match(String(toolMessage.content), /Example Domain/);

  assert.deepEqual(
    session.history().map((m) => m.role),
    ['user', 'assistant', 'tool', 'assistant'],
  );
  assert.deepEqual(
    events.map((e) => e.type),
    ['step-start', 'assistant', 'tool-start', 'tool-end', 'step-start', 'assistant', 'done'],
  );

  const stubborn = new ScriptedProvider([
    {
      message: {
        role: 'assistant',
        content: null,
        toolCalls: [{ id: 'call_x', name: 'fetch_page', arguments: '{"url":"https://example.com"}' }],
      },
    },
  ]);
  const stuck = await runAgentLoop('一直抓', {
    provider: stubborn,
    model: 'deepseek-chat',
    tools,
    session: new Session({ id: 's2' }),
    systemPrompt: '你是爬虫助手',
    maxSteps: 3,
    cwd: dir,
  });
  assert.equal(stuck.steps, 3);
  assert.equal(stubborn.requests.length, 3);

  const reloaded = Session.load(sessionFile);
  assert.equal(reloaded.length, 4);
  ok('agent-loop 走完 工具→回填→总结，maxSteps 生效，JSONL 可回放');
}

globalThis.fetch = originalFetch;
console.log(`\n${passed} 组测试通过`);
