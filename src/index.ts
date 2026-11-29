import { join } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import type { Agent } from './core/agent/index.js';
import type { AgentEvent } from './core/agent-loop/index.js';
import { DeepSeekProvider } from './core/llm/deepseek.js';
import type { Provider } from './core/llm/types.js';
import { createAgentFromPreset, PresetRegistry } from './core/preset/index.js';
import { Scope } from './core/scope/index.js';
import { Session } from './core/session/index.js';
import { ToolRegistry } from './core/tools/index.js';
import { createToolRegistry } from './core/tools/setup.js';

try {
  process.loadEnvFile('.env');
} catch {
  // 没有 .env 就用系统环境变量
}

const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) {
  console.error('缺少 DEEPSEEK_API_KEY：在 .env 里写 DEEPSEEK_API_KEY=sk-xxx');
  process.exit(1);
}

const model = process.env.DEEPSEEK_MODEL ?? 'deepseek-chat';
const cwd = process.cwd();
const stamp = new Date().toISOString().replace(/[:.]/g, '-');

// ---- 参数：--preset <id>，剩下的是任务 ----
const argv = process.argv.slice(2);
let presetId = process.env.DEFAULT_PRESET ?? '';
const words: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--preset') {
    presetId = argv[++i] ?? '';
    continue;
  }
  if (arg.startsWith('--preset=')) {
    presetId = arg.slice('--preset='.length);
    continue;
  }
  words.push(arg);
}
const task = words.join(' ').trim();

const presets = new PresetRegistry(join(cwd, 'presets'));
if (!presetId) presetId = presets.has('assistant') ? 'assistant' : (presets.list()[0]?.id ?? '');
if (!presetId) {
  console.error('presets/ 目录里没有可用的 preset');
  process.exit(1);
}

function preview(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function render(event: AgentEvent): void {
  switch (event.type) {
    case 'step-start':
      console.log(`\n── 第 ${event.step} 步 ──`);
      break;
    case 'assistant':
      if (event.content) console.log(`assistant> ${event.content}`);
      for (const call of event.toolCalls) console.log(`  → ${call.name} ${preview(call.arguments)}`);
      break;
    case 'tool-end':
      console.log(`  ← ${event.isError ? '失败' : '成功'} ${event.ms}ms ${preview(event.content)}`);
      break;
    case 'done':
      console.log(`\n✅ 完成（${event.steps} 步）`);
      break;
    case 'max-steps':
      console.log(`\n⚠️ 达到最大步数 ${event.steps}，已强制停止`);
      break;
  }
}

const scope = new Scope<{ provider: Provider; tools: ToolRegistry; session: Session }>();

scope.provide('provider', new DeepSeekProvider({ apiKey }));
scope.provide('tools', createToolRegistry());
scope.provide('session', new Session({ file: `sessions/${stamp}.jsonl` }));

const tools = scope.get('tools');
const session = scope.get('session');

function buildAgent(id: string): Agent {
  const preset = presets.require(id);
  return createAgentFromPreset({
    preset,
    tools,
    provider: scope.get('provider'),
    session,
    cwd,
    model,
    onEvent: render,
  });
}

let preset = presets.require(presetId);
let agent = buildAgent(presetId);

async function main(): Promise<void> {
  if (task) {
    console.log(`preset: ${preset.name}（${preset.id}）`);
    await agent.run(task);
    return;
  }

  const toolNames = tools.list().map((t) => t.name).join(', ');
  console.log(`模型: ${model}｜preset: ${preset.name}（${preset.id}）`);
  console.log(`工具: ${toolNames}`);
  console.log('/preset 列出预设｜/preset <id> 切换（仅空会话）｜/exit 退出');

  const rl = createInterface({ input: stdin, output: stdout });
  rl.on('SIGINT', () => {
    rl.close();
    console.log('\n再见');
    process.exit(0);
  });

  for (;;) {
    let line: string;
    try {
      line = await rl.question('\n你> ');
    } catch {
      break;
    }
    const input = line.trim();
    if (!input) continue;
    if (input === '/exit') break;

    if (input === '/preset' || input.startsWith('/preset ')) {
      const id = input.slice('/preset'.length).trim();
      if (!id) {
        for (const p of presets.list()) console.log(`- ${p.id}\t${p.name}\t${p.description ?? ''}`);
        continue;
      }
      if (session.length > 0) {
        console.log('只能在空会话里切换 preset：当前会话已有历史，请 /exit 后重新指定 --preset');
        continue;
      }
      try {
        preset = presets.require(id);
        agent = buildAgent(id);
        console.log(`已切换到 ${preset.name}（${preset.id}），可用工具: ${preset.tools.join(', ')}`);
      } catch (err) {
        console.error(err instanceof Error ? err.message : err);
      }
      continue;
    }

    try {
      await agent.run(input);
    } catch (err) {
      console.error('运行出错:', err instanceof Error ? err.message : err);
    }
  }
  rl.close();
}

try {
  await main();
} finally {
  scope.dispose();
  console.log(`\n会话日志: ${session.file}（${session.length} 条消息）`);
}
