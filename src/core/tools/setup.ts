import { ToolRegistry } from './registry.js';
import { extractLinksTool } from './extract-links.js';
import { fetchPageTool } from './fetch-page.js';
import { saveFileTool } from './save-file.js';
import { webSearchTool } from './web-search/index.js';

/** 全量工具注册表：CLI 和 TUI 共用，避免两处各写一份注册列表 */
export function createToolRegistry(): ToolRegistry {
  return new ToolRegistry()
    .register(fetchPageTool)
    .register(extractLinksTool)
    .register(saveFileTool)
    .register(webSearchTool);
}
