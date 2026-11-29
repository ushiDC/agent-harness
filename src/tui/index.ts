import { join } from 'node:path';
import { DeepSeekProvider } from '../core/llm/deepseek.js';
import { createAgentFromPreset, PresetRegistry } from '../core/preset/index.js';
import { Session } from '../core/session/index.js';
import { createToolRegistry } from '../core/tools/setup.js';
import { TuiApp } from './app.js';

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

let presetId = process.env.DEFAULT_PRESET ?? '';
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--preset') presetId = argv[++i] ?? '';
  else if (arg.startsWith('--preset=')) presetId = arg.slice('--preset='.length);
}

const presets = new PresetRegistry(join(cwd, 'presets'));
if (!presetId) presetId = presets.has('assistant') ? 'assistant' : (presets.list()[0]?.id ?? '');
const preset = presets.require(presetId);

const tools = createToolRegistry();
const session = new Session({ file: `sessions/${stamp}.jsonl` });

let app: TuiApp | undefined;

const agent = createAgentFromPreset({
  preset,
  tools,
  provider: new DeepSeekProvider({ apiKey }),
  session,
  cwd,
  model,
  onEvent: (event) => app?.handleEvent(event),
});

app = new TuiApp({
  agent,
  model,
  preset,
  toolNames: preset.tools,
  presets: presets.list().map((p) => ({ id: p.id, name: p.name })),
  onExit: () => console.log(`\n会话日志: ${session.file}（${session.length} 条消息）`),
});

app.start();
