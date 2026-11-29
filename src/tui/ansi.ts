/** ANSI 转义与显示宽度工具 */
const ESC = '\x1b[';

export const ANSI = {
  home: `${ESC}H`,
  clearLine: `${ESC}2K`,
  clearBelow: `${ESC}J`,
  hideCursor: `${ESC}?25l`,
  showCursor: `${ESC}?25h`,
  altScreenOn: `${ESC}?1049h`,
  altScreenOff: `${ESC}?1049l`,
};

export const style = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
};

/** 单个码点的显示宽度：CJK 与常见 emoji 占 2 列 */
export function charWidth(cp: number): number {
  if (cp === 0x200b) return 0;
  const wide =
    cp >= 0x1100 &&
    (cp <= 0x115f ||
      cp === 0x2329 ||
      cp === 0x232a ||
      (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1f64f) ||
      (cp >= 0x1f900 && cp <= 0x1f9ff) ||
      (cp >= 0x20000 && cp <= 0x3fffd));
  return wide ? 2 : 1;
}

export function displayWidth(text: string): number {
  let total = 0;
  for (const ch of text) total += charWidth(ch.codePointAt(0) ?? 0);
  return total;
}

/** 按显示宽度截断，超出用 … 表示 */
export function truncate(text: string, max: number): string {
  if (max <= 1) return '';
  let out = '';
  let used = 0;
  for (const ch of text) {
    const w = charWidth(ch.codePointAt(0) ?? 0);
    if (used + w > max - 1) return `${out}…`;
    out += ch;
    used += w;
  }
  return out;
}

/** 按显示宽度折行；优先在空格处断开，中文逐字断 */
export function wrap(text: string, max: number): string[] {
  if (max <= 1) return [text];
  const result: string[] = [];

  for (const paragraph of text.split('\n')) {
    let line = '';
    let used = 0;
    let lastSpace = -1;

    for (const ch of paragraph) {
      const w = charWidth(ch.codePointAt(0) ?? 0);
      if (used + w > max && line.length > 0) {
        if (lastSpace > 0) {
          result.push(line.slice(0, lastSpace));
          line = line.slice(lastSpace + 1);
          used = displayWidth(line);
        } else {
          result.push(line);
          line = '';
          used = 0;
        }
        lastSpace = -1;
      }
      line += ch;
      used += w;
      if (ch === ' ') lastSpace = line.length - 1;
    }
    result.push(line);
  }

  return result;
}
