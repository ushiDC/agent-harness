import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Message } from '../types.js';

export interface SessionOptions {
  id?: string;
  /** JSONL 落盘路径；不传就是纯内存会话 */
  file?: string;
}

export class Session {
  readonly id: string;
  readonly file?: string;
  private readonly messages: Message[] = [];

  constructor(opts: SessionOptions = {}) {
    this.id = opts.id ?? `s-${Date.now()}`;
    this.file = opts.file;
    if (this.file) mkdirSync(dirname(this.file), { recursive: true });
  }

  append(message: Message): Message {
    this.messages.push(message);
    if (this.file) {
      appendFileSync(this.file, `${JSON.stringify({ ts: new Date().toISOString(), message })}\n`, 'utf8');
    }
    return message;
  }

  history(): readonly Message[] {
    return this.messages;
  }

  get length(): number {
    return this.messages.length;
  }

  /** 发给模型的完整入参：系统提示词在最前面 */
  toRequestMessages(systemPrompt: string): Message[] {
    return [{ role: 'system', content: systemPrompt }, ...this.messages];
  }

  /** 从 JSONL 回放会话（崩溃恢复 / 继续上次任务） */
  static load(file: string): Session {
    const session = new Session({ file });
    if (!existsSync(file)) return session;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as { message?: Message };
        if (parsed.message) session.messages.push(parsed.message);
      } catch {
        // 半行（进程被杀时常见）跳过
      }
    }
    return session;
  }
}
