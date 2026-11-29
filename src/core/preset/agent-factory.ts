import { Agent } from '../agent/index.js';
import type { AgentEvent } from '../agent-loop/index.js';
import type { Provider } from '../llm/types.js';
import type { Session } from '../session/index.js';
import { buildSystemPrompt } from '../system-prompt/index.js';
import type { ToolRegistry } from '../tools/registry.js';
import type { PresetDefinition } from './types.js';

export interface CreateAgentOptions {
  preset: PresetDefinition;
  /** 全量工具注册表，会按 preset.tools 裁剪 */
  tools: ToolRegistry;
  provider: Provider;
  session: Session;
  cwd: string;
  /** preset 里没写 model 时用它 */
  model: string;
  onEvent?: (event: AgentEvent) => void;
}

/** 按 preset 组装 agent：裁剪工具、拼提示词、套模型参数 */
export function createAgentFromPreset(opts: CreateAgentOptions): Agent {
  const subset = opts.tools.subset(opts.preset.tools);

  const systemPrompt = buildSystemPrompt({
    cwd: opts.cwd,
    tools: subset.schemas(),
    extra: opts.preset.systemPrompt,
  });

  return new Agent({
    provider: opts.provider,
    model: opts.preset.model ?? opts.model,
    tools: subset,
    session: opts.session,
    systemPrompt,
    maxSteps: opts.preset.maxSteps ?? 8,
    cwd: opts.cwd,
    onEvent: opts.onEvent,
  });
}
