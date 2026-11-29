import type { Message } from '../types.js';
import type { ChatRequest, ChatResult, Provider } from './types.js';

const DEFAULT_BASE_URL = 'https://api.deepseek.com';

interface WireToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface WireResponse {
  choices?: Array<{
    message?: { content?: string | null; tool_calls?: WireToolCall[] };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface DeepSeekProviderOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch; // 测试时注入假 fetch
}

export class DeepSeekError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
    this.name = 'DeepSeekError';
  }
}

/** core 的 Message -> DeepSeek 线上格式 */
function toWireMessage(m: Message): Record<string, unknown> {
  if (m.role === 'tool') {
    return { role: 'tool', tool_call_id: m.toolCallId, content: m.content ?? '' };
  }
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return {
      role: 'assistant',
      content: m.content ?? null,
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.name, arguments: c.arguments },
      })),
    };
  }
  return { role: m.role, content: m.content ?? '' };
}

export class DeepSeekProvider implements Provider {
  readonly name = 'deepseek';
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: DeepSeekProviderOptions) {
    if (!opts.apiKey) throw new Error('DeepSeekProvider: 缺少 apiKey（DEEPSEEK_API_KEY）');
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async chat(req: ChatRequest): Promise<ChatResult> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: req.messages.map(toWireMessage),
      stream: false,
    };
    if (req.tools?.length) {
      body.tools = req.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }));
      body.tool_choice = 'auto';
    }
    if (req.temperature !== undefined) body.temperature = req.temperature;
    if (req.maxTokens !== undefined) body.max_tokens = req.maxTokens;

    const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: req.signal,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new DeepSeekError(`DeepSeek 请求失败 HTTP ${res.status}`, res.status, text.slice(0, 2000));
    }

    let data: WireResponse;
    try {
      data = JSON.parse(text) as WireResponse;
    } catch {
      throw new DeepSeekError('DeepSeek 返回的不是 JSON', res.status, text.slice(0, 2000));
    }

    const choice = data.choices?.[0];
    if (!choice?.message) {
      throw new DeepSeekError('DeepSeek 返回里没有 choices[0].message', res.status, text.slice(0, 2000));
    }

    const msg = choice.message;
    return {
      message: {
        role: 'assistant',
        content: msg.content ?? null,
        toolCalls: msg.tool_calls?.map((c) => ({
          id: c.id,
          name: c.function.name,
          arguments: c.function.arguments,
        })),
      },
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens ?? 0,
            completionTokens: data.usage.completion_tokens ?? 0,
          }
        : undefined,
      finishReason: choice.finish_reason,
    };
  }
}
