import { Scope } from './core/scope/index.js';
import { DeepSeekProvider } from './core/llm/deepseek.js';
import type { Provider } from './core/llm/types.js';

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

const scope = new Scope<{ llm: Provider }>();
scope.provide('llm', new DeepSeekProvider({ apiKey }));
scope.onDispose(() => console.log('scope disposed'));

const llm = scope.get('llm');
console.log('provider =', llm.name);

const started = Date.now();
const result = await llm.chat({
  model: process.env.DEEPSEEK_MODEL ?? 'deepseek-chat',
  messages: [{ role: 'user', content: '用一句话介绍你自己' }],
});

console.log(`耗时 ${Date.now() - started}ms`);
console.log('回复:', result.message.content);
console.log('usage:', result.usage, 'finish:', result.finishReason);

scope.dispose();
