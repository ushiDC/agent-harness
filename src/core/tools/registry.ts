import type { ToolCall, ToolSchema } from '../types.js';
import { validateArgs } from './schema.js';
import { toToolSchema, type ToolContext, type ToolDefinition, type ToolResult } from './types.js';

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition<any>>();

  register(def: ToolDefinition<any>): this {
    if (!def.name) throw new Error('工具必须有 name');
    if (this.tools.has(def.name)) throw new Error(`工具重复注册: ${def.name}`);
    this.tools.set(def.name, def);
    return this;
  }

  get(name: string): ToolDefinition<any> | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): ToolDefinition<any>[] {
    return [...this.tools.values()];
  }

  schemas(): ToolSchema[] {
    return this.list().map(toToolSchema);
  }
  
  subset(names: string[]): ToolRegistry {
    const next = new ToolRegistry();
    for (const name of names) {
      const tool = this.tools.get(name);
      if (!tool) throw new Error(`preset 引用了未注册的工具: ${name}`);
      next.register(tool);
    }
    return next;
  }

  /** 永不抛错：所有失败都变成 isError 结果，回填给模型自己修正 */
  async execute(call: ToolCall, ctx: ToolContext): Promise<ToolResult> {
    const tool = this.tools.get(call.name);
    if (!tool) return { content: `错误：不存在名为 "${call.name}" 的工具`, isError: true };

    let parsed: unknown;
    try {
      parsed = call.arguments.trim() === '' ? {} : JSON.parse(call.arguments);
    } catch {
      return { content: `错误：参数不是合法 JSON（收到 ${JSON.stringify(call.arguments.slice(0, 200))}）`, isError: true };
    }

    const checked = validateArgs(tool.parameters, parsed);
    if (!checked.ok) {
      return { content: `错误：参数校验失败\n- ${checked.errors.join('\n- ')}`, isError: true };
    }

    try {
      const result = await tool.execute(checked.value, ctx);
      return { content: String(result.content ?? ''), isError: result.isError, meta: result.meta };
    } catch (err) {
      return { content: `错误：工具执行异常 ${err instanceof Error ? err.message : String(err)}`, isError: true };
    }
  }
}
