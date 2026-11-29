import type { Message, ToolSchema, Usage } from '../types.js';

export interface ChatRequest {
  model: string;
  messages: Message[];
  tools?: ToolSchema[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  message: Message; // 一定是 assistant，可能带 toolCalls
  usage?: Usage;
  finishReason?: string;
}

export interface Provider {
  readonly name: string;
  chat(req: ChatRequest): Promise<ChatResult>;
}
