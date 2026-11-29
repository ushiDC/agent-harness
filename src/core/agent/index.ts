import { runAgentLoop, type AgentLoopOptions, type AgentRunResult } from '../agent-loop/index.js';

export type AgentOptions = Omit<AgentLoopOptions, 'signal'>;

/** 薄门面：持有依赖，run() 交给 loop */
export class Agent {
  constructor(private readonly options: AgentOptions) {}

  get session() {
    return this.options.session;
  }

  run(userInput: string, signal?: AbortSignal): Promise<AgentRunResult> {
    return runAgentLoop(userInput, { ...this.options, signal });
  }

  setSystemPrompt(prompt: string): void {
    this.options.systemPrompt = prompt;
  }
}
