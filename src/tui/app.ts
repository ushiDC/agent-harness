import type { Agent } from '../core/agent/index.js';
import type { AgentEvent } from '../core/agent-loop/index.js';
import type { PresetDefinition } from '../core/preset/index.js';
import { ANSI, displayWidth, style, truncate, wrap } from './ansi.js';

const PROMPT = '你> ';

export interface TuiOptions {
  agent: Agent;
  model: string;
  preset: PresetDefinition;
  toolNames: string[];
  presets: Array<{ id: string; name: string }>;
  onExit?: () => void;
}

/**
 * 第 1 行    状态栏
 * 第 3..N 行 对话区
 * 倒数第 2 行 输入行
 * 最后一行   提示 / 忙碌指示
 */
export class TuiApp {
  private lines: string[] = [];
  private input = '';
  private busy = false;
  private spinner = 0;
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private history: string[] = [];
  private historyIndex = -1;

  constructor(private readonly options: TuiOptions) {}

  start(): void {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      console.error('TUI 需要交互式终端；在 VSCode 终端或 ssh -t 下运行');
      process.exit(1);
    }

    this.started = true;
    process.stdout.write(ANSI.altScreenOn + ANSI.clearBelow + ANSI.hideCursor);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', this.onData);
    process.stdout.on('resize', this.render);
    process.on('exit', () => this.restore());

    this.pushWrapped(style.dim('agent-harness · 输入任务后回车，/preset 查看预设，/exit 退出'));
    this.pushWrapped('');
    this.render();
  }

  // ---------- 键盘 ----------
  private onData = (chunk: string): void => {
    if (chunk === '\u0003') {
      this.stop();
      return;
    }
    if (chunk === '\r' || chunk === '\n') {
      void this.submit();
      return;
    }
    if (chunk === '\u007f' || chunk === '\b') {
      this.input = [...this.input].slice(0, -1).join('');
      this.render();
      return;
    }
    if (chunk === '\u001b[A') {
      if (this.history.length > 0) {
        this.historyIndex = Math.min(this.historyIndex + 1, this.history.length - 1);
        this.input = this.history[this.history.length - 1 - this.historyIndex] ?? '';
        this.render();
      }
      return;
    }
    if (chunk === '\u001b[B') {
      if (this.historyIndex > 0) {
        this.historyIndex -= 1;
        this.input = this.history[this.history.length - 1 - this.historyIndex] ?? '';
      } else {
        this.historyIndex = -1;
        this.input = '';
      }
      this.render();
      return;
    }

    const text = chunk.replace(/[\u0000-\u001f\u007f]/g, '');
    if (text) {
      this.input += text;
      this.render();
    }
  };

  // ---------- 提交 ----------
  private async submit(): Promise<void> {
    const text = this.input.trim();
    if (!text || this.busy) return;

    this.input = '';
    this.history.push(text);
    this.historyIndex = -1;

    if (text === '/exit') {
      this.stop();
      return;
    }

    if (text === '/preset') {
      for (const p of this.options.presets) this.pushWrapped(`- ${p.id}\t${p.name}`, style.cyan);
      this.render();
      return;
    }

    this.pushWrapped(`${PROMPT}${text}`, style.bold);
    this.busy = true;
    this.startSpinner();
    this.render();

    try {
      await this.options.agent.run(text);
    } catch (err) {
      this.pushWrapped(`错误: ${err instanceof Error ? err.message : String(err)}`, style.red);
    }

    this.busy = false;
    this.stopSpinner();
    this.render();
  }

  // ---------- agent 事件 ----------
  handleEvent = (event: AgentEvent): void => {
    switch (event.type) {
      case 'step-start':
        this.pushWrapped(`── 第 ${event.step} 步 ──`, style.dim);
        break;
      case 'assistant':
        if (event.content) this.pushWrapped(event.content, style.cyan);
        for (const call of event.toolCalls) {
          this.pushWrapped(`  → ${call.name} ${call.arguments}`, style.magenta);
        }
        break;
      case 'tool-end':
        this.pushWrapped(
          `  ← ${event.isError ? '失败' : '成功'} ${event.ms}ms ${event.content}`,
          event.isError ? style.red : style.dim,
        );
        break;
      case 'done':
        this.pushWrapped(`✅ 完成（${event.steps} 步）`, style.green);
        break;
      case 'max-steps':
        this.pushWrapped(`⚠️ 达到最大步数 ${event.steps}`, style.yellow);
        break;
    }
    this.render();
  };

  // ---------- 渲染 ----------
  private render = (): void => {
    const cols = Math.max(40, process.stdout.columns ?? 80);
    const rows = Math.max(12, process.stdout.rows ?? 24);

    const bodyRows = rows - 5;
    const visible = this.lines.slice(-bodyRows);
    const padding = Math.max(0, bodyRows - visible.length);

    const header = truncate(
      `agent-harness   ${this.options.model}   preset:${this.options.preset.name}   工具:${this.options.toolNames.length}`,
      cols - 1,
    );
    const sep = style.dim('─'.repeat(Math.max(1, cols - 1)));

    const frame: string[] = [style.bold(header), sep];
    for (let i = 0; i < padding; i++) frame.push('');
    frame.push(...visible);
    frame.push(sep);
    frame.push(this.inputLine(cols));
    frame.push(this.statusLine());

    process.stdout.write(
      ANSI.home +
        frame.map((line) => `${ANSI.clearLine}${line}`).join('\r\n') +
        ANSI.clearBelow +
        ANSI.showCursor +
        this.cursorPosition(rows, cols),
    );
  };

  private inputLine(cols: number): string {
    const room = Math.max(4, cols - displayWidth(PROMPT) - 1);
    let text = this.input;
    if (displayWidth(text) > room) text = `…${[...text].slice(-room + 1).join('')}`;
    return style.cyan(PROMPT) + text;
  }

  private statusLine(): string {
    if (this.busy) {
      const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
      return style.yellow(`${frames[this.spinner % frames.length]} 思考中…（Ctrl+C 退出）`);
    }
    return style.dim('Enter 发送 · /preset 预设 · /exit 退出 · ↑↓ 历史');
  }

  private cursorPosition(rows: number, cols: number): string {
    const row = rows - 1;
    const col = Math.min(cols, displayWidth(PROMPT) + displayWidth(this.input) + 1);
    return `\x1b[${row};${col}H`;
  }

  private pushWrapped(text: string, paint: (s: string) => string = (s) => s): void {
    const cols = Math.max(20, (process.stdout.columns ?? 80) - 1);
    for (const line of wrap(text, cols)) this.lines.push(paint(line));
    if (this.lines.length > 2000) this.lines = this.lines.slice(-1500);
  }

  private startSpinner(): void {
    this.stopSpinner();
    this.timer = setInterval(() => {
      this.spinner += 1;
      this.render();
    }, 120);
  }

  private stopSpinner(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private stop(): void {
    this.restore();
    this.options.onExit?.();
    process.exit(0);
  }

  private restore(): void {
    if (!this.started) return;
    this.started = false;
    this.stopSpinner();
    try {
      process.stdin.setRawMode(false);
    } catch {
      // 终端已关闭
    }
    process.stdin.pause();
    process.stdout.write(ANSI.showCursor + ANSI.altScreenOff);
  }
}
