/**
 * 纯函数区：不碰网络、不碰模型，输入字符串输出字符串/数组。
 * 好处是能直接单元测试——爬虫清洗里最容易出 bug 的就是这一层。
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  middot: '·',
  bull: '•',
  laquo: '«',
  raquo: '»',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  times: '×',
  divide: '÷',
  deg: '°',
};

export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => safeCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => safeCodePoint(parseInt(n, 16)))
    .replace(/&([a-z][a-z0-9]*);/gi, (whole: string, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? whole);
}

function safeCodePoint(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** HTML -> 可读正文：去脚本样式、块级标签换行、解码实体、压缩空白 */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/header|\/footer)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeEntities(stripped)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface LinkItem {
  href: string;
  text: string;
}

/**
 * 提取 <a href>：相对地址补成绝对地址、去重、丢掉 #锚点 / javascript: / mailto:。
 * 这是「广度优先爬取」的基础——下一步要抓哪些页面，就靠它发现。
 */
export function extractLinks(html: string, baseUrl: string): LinkItem[] {
  const seen = new Set<string>();
  const items: LinkItem[] = [];
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    // href 里也可能有 &amp; 这类实体，不解码就会拼出坏 URL
    const rawHref = decodeEntities(match[1].trim());
    if (!rawHref || rawHref.startsWith('#') || /^(javascript|mailto|tel|data):/i.test(rawHref)) continue;

    let absolute: string;
    try {
      const parsed = new URL(rawHref, baseUrl);
      parsed.hash = ''; // #锚点只影响浏览器滚动，对爬虫来说是同一个页面
      absolute = parsed.toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(absolute)) continue;
    if (seen.has(absolute)) continue;
    seen.add(absolute);

    const text = decodeEntities(match[2].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120); // gnu.org 这类页面会把整段话塞进 <a> 里

    items.push({ href: absolute, text });
  }

  return items;
}
