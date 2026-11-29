/** 一个 preset 就是一份「agent 配置声明」：用哪些工具、什么提示词、什么模型参数 */
export interface PresetDefinition {
  id: string;
  name: string;
  description?: string;
  /** 覆盖默认模型（可选） */
  model?: string;
  /** 覆盖最大步数（可选） */
  maxSteps?: number;
  /** 附加在系统提示词后面的任务说明（可选） */
  systemPrompt?: string;
  /** 这个 agent 能看到的工具名，必须都已注册 */
  tools: string[];
}
