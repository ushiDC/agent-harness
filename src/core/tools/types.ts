import type { ToolSchema } from '../types.js';

export interface ToolContext {
  cwd: string;
  signal: AbortSignal;
  logger?: (message: string) => void;
}

export interface ToolResult {
  content: string;
  isError?: boolean;
  meta?: Record<string, unknown>;
}

export interface ToolDefinition<Args = unknown> {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute(args: Args, ctx: ToolContext): Promise<ToolResult>;
}

export function defineTool<Args>(def: ToolDefinition<Args>): ToolDefinition<Args> {
  return def;
}

export function toToolSchema(def: ToolDefinition<any>): ToolSchema {
  return { name: def.name, description: def.description, parameters: def.parameters };
}
