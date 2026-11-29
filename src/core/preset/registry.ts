import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PresetDefinition } from './types.js';

/**
 * preset 注册表：扫描目录、校验、按 id 取用。
 * 对应 DSH 的 dsh-agent-preset-registry；那边是 Cordis 插件行，这边是 JSON 文件，
 * 共同点是「声明式」：agent 的能力集合由配置决定。
 */
export class PresetRegistry {
  private readonly presets = new Map<string, PresetDefinition>();

  constructor(private readonly dir: string) {
    this.load();
  }

  private load(): void {
    if (!existsSync(this.dir)) return;

    for (const file of readdirSync(this.dir).filter((f) => f.endsWith('.json')).sort()) {
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(join(this.dir, file), 'utf8'));
      } catch (err) {
        throw new Error(`preset 解析失败 ${file}: ${err instanceof Error ? err.message : String(err)}`);
      }

      const preset = normalize(raw, file);
      if (this.presets.has(preset.id)) throw new Error(`preset id 重复: ${preset.id}（${file}）`);
      this.presets.set(preset.id, preset);
    }
  }

  has(id: string): boolean {
    return this.presets.has(id);
  }

  get(id: string): PresetDefinition | undefined {
    return this.presets.get(id);
  }

  /** 取不到就报错并列出可用项，避免拼错 id 后静默失败 */
  require(id: string): PresetDefinition {
    const preset = this.presets.get(id);
    if (!preset) {
      throw new Error(`找不到 preset "${id}"，可用: ${[...this.presets.keys()].join(', ') || '(空)'}`);
    }
    return preset;
  }

  list(): PresetDefinition[] {
    return [...this.presets.values()];
  }

  get size(): number {
    return this.presets.size;
  }
}

function normalize(raw: unknown, file: string): PresetDefinition {
  if (typeof raw !== 'object' || raw === null) throw new Error(`preset 必须是对象: ${file}`);
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) throw new Error(`preset 缺少 id: ${file}`);
  if (typeof obj.name !== 'string' || !obj.name.trim()) throw new Error(`preset 缺少 name: ${file}`);
  if (!Array.isArray(obj.tools) || obj.tools.some((t) => typeof t !== 'string')) {
    throw new Error(`preset 的 tools 必须是字符串数组: ${file}`);
  }

  return {
    id: obj.id,
    name: obj.name,
    description: typeof obj.description === 'string' ? obj.description : undefined,
    model: typeof obj.model === 'string' ? obj.model : undefined,
    maxSteps: typeof obj.maxSteps === 'number' ? obj.maxSteps : undefined,
    systemPrompt: typeof obj.systemPrompt === 'string' ? obj.systemPrompt : undefined,
    tools: obj.tools as string[],
  };
}
