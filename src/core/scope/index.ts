/**
 * 极简服务容器，对应 DSH 里 Cordis 的 Context。
 * 负责三件事：装配（provide）、取用（get）、收尾（dispose）。
 */
export class Scope<M extends Record<string, unknown> = Record<string, unknown>> {
  private readonly services = new Map<keyof M, M[keyof M]>();
  private readonly disposers: Array<() => void> = [];
  private closed = false;

  provide<K extends keyof M>(name: K, value: M[K]): M[K] {
    if (this.closed) throw new Error(`[scope] 已关闭，不能再注册: ${String(name)}`);
    if (this.services.has(name)) throw new Error(`[scope] 重复注册: ${String(name)}`);
    this.services.set(name, value);
    return value;
  }

  get<K extends keyof M>(name: K): M[K] {
    if (!this.services.has(name)) throw new Error(`[scope] 找不到服务: ${String(name)}`);
    return this.services.get(name) as M[K];
  }

  has<K extends keyof M>(name: K): boolean {
    return this.services.has(name);
  }

  onDispose(fn: () => void): void {
    if (this.closed) throw new Error('[scope] 已关闭，不能再注册清理动作');
    this.disposers.push(fn);
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    for (const fn of [...this.disposers].reverse()) {
      try {
        fn();
      } catch (err) {
        console.error('[scope] 清理失败:', err);
      }
    }
    this.disposers.length = 0;
    this.services.clear();
  }
}
