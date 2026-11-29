import type { Message, ToolCall } from '../types.js';
import type { Provider } from '../llm/types.js';
import type { Session } from '../session/index.js';
import type { ToolContext, ToolRegistry } from '../tools/index.js';

export type AgentEvent =
  | { type: 'step-start'; step: number }
  | { type: 'assistant'; step: number; content: string | null; toolCalls: ToolCall[] }
  | { type: 'tool-start'; step: number; call: ToolCall }
  | { type: 'tool-end'; step: number; call: ToolCall; content: string; isError: boolean; ms: number }
  | { type: 'done'; steps: number; content: string }
  | { type: 'max-steps'; steps: number };

export interface AgentLoopOptions {
  provider: Provider;
  model: string;
  tools: ToolRegistry;
  session: Session;
  systemPrompt: string;
  /** 最多几轮「模型→工具」，防止死循环 */
  maxSteps?: number;
  cwd?: string;
  signal?: AbortSignal;
  temperature?: number;
  onEvent?: (event: AgentEvent) => void;
}

export interface AgentRunResult {
  content: string;
  steps: number;
  messages: Message[];
}

export async function runAgentLoop(userInput: string, opts: AgentLoopOptions): Promise<AgentRunResult> {
  const maxSteps = opts.maxSteps ?? 8;
  const signal = opts.signal ?? new AbortController().signal;
  const emit = opts.onEvent ?? (() => {});
  const ctx: ToolContext = { cwd: opts.cwd ?? process.cwd(), signal };

  opts.session.append({ role: 'user', content: userInput });

  for (let step = 1; step <= maxSteps; step++) {
    emit({ type: 'step-start', step });

    const result = await opts.provider.chat({
      model: opts.model,
      messages: opts.session.toRequestMessages(opts.systemPrompt),
      tools: opts.tools.schemas(),
      temperature: opts.temperature,
      signal,
    });

    const assistant = result.message;
    opts.session.append(assistant);

    const calls = assistant.toolCalls ?? [];
    emit({ type: 'assistant', step, content: assistant.content, toolCalls: calls });

    if (calls.length === 0) {
      const content = assistant.content ?? '';
      emit({ type: 'done', steps: step, content });
      return { content, steps: step, messages: [...opts.session.history()] };
    }

    // 最简版：串行执行，逐个回填
    for (const call of calls) {
      emit({ type: 'tool-start', step, call });
      const startedAt = Date.now();
      const toolResult = await opts.tools.execute(call, ctx);
      const ms = Date.now() - startedAt;
      emit({ type: 'tool-end', step, call, content: toolResult.content, isError: Boolean(toolResult.isError), ms });
      opts.session.append({
        role: 'tool',
        toolCallId: call.id,
        name: call.name,
        content: toolResult.content,
      });
    }
  }

  emit({ type: 'max-steps', steps: maxSteps });
  const lastText = [...opts.session.history()]
    .reverse()
    .find((m) => m.role === 'assistant' && m.content)?.content;

  return {
    content: lastText ?? '（达到最大步数，仍未给出最终回答）',
    steps: maxSteps,
    messages: [...opts.session.history()],
  };
}
