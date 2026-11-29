# agent-harness

> 数据爬虫与清洗 · 实验三/四：DeepSeek Harness core 的最小实现

一个不依赖 Cordis、不依赖任何运行时 npm 包的 TypeScript agent 骨架：
模型通过工具检索与抓取网页，循环直到给出结论，全过程可回放。

## 功能

- **最小 agent 循环**：模型 → 工具 → 回填 → 再问模型，`agent-loop` 约 60 行
- **web-fetch**：`fetch_page`（HTML 清洗）、`extract_links`（链接发现）、`save_file`（工作目录沙箱）
- **web-search**：Bing 中文 + 360 双后端，URL 归一化后按 RRF 融合
- **preset**：JSON 声明工具集、提示词与模型参数，换配置即换 agent 能力
- **TUI**：纯 ANSI 全屏界面（备用屏幕 + raw mode + 逐帧重绘），无第三方 UI 库
- **会话**：消息历史落盘 JSONL，`Session.load()` 可回放

## 快速开始

```bash
npm install
cp .env.example .env          # 填入 DEEPSEEK_API_KEY
npm run tui                   # 全屏 TUI
npm run dev -- "用 web_search 搜 deepseek harness 并总结"
npm test                      # 离线测试，不消耗 API 额度
```

要求 Node.js 18 以上（项目使用内置 `fetch` 与 `AbortSignal`）。

## 目录结构

```text
src/
├── index.ts              CLI（一次性任务 / REPL）
├── tui/                  纯 ANSI 全屏界面
│   ├── ansi.ts           转义序列、CJK 宽度、折行
│   └── app.ts            帧渲染、raw mode、事件上屏
└── core/
    ├── scope/            服务容器（替代 Cordis Context）
    ├── llm/              Provider 接口 + DeepSeek 适配器
    ├── tools/            工具定义、校验、注册表与内置工具
    │   ├── html.ts       纯函数：HTML→文本、链接提取
    │   ├── http.ts       统一抓取：超时、UA、大小限制
    │   ├── fetch-page.ts
    │   ├── extract-links.ts
    │   ├── save-file.ts
    │   └── web-search/   Bing / 360 后端 + RRF 融合
    ├── session/          消息历史 + JSONL
    ├── system-prompt/    系统提示词组装
    ├── preset/           preset 注册表与 agent 工厂
    ├── agent/            Agent 门面
    └── agent-loop/       主循环
presets/                  agent 预设
test/                     离线测试
```

## 数据流

```text
用户输入
  └─ Session.append(user)
       └─ loop: Provider.chat(system 提示词 + 全部历史 + 工具 schema)
            ├─ tool_calls ─> ToolRegistry.execute(校验 → 执行)
            │                 └─ 结果 append(role:tool, toolCallId) ─┐
            │                                                       └─> 下一轮
            └─ 文本 ─> 结束，输出结论
```

`assistant.tool_calls[].id` 必须与 `tool.toolCallId` 配对，否则接口返回 400。

## web_search 的双后端与融合

| 后端 | 端点 | 解析要点 |
|---|---|---|
| `bing` | `cn.bing.com/search` | 按 `li.b_algo` 切块，标题在 `h2 > a` |
| `so360` | `www.so.com/s` | 真实地址在 `data-mdurl`，`href` 是跳转链 |

融合采用 RRF（Reciprocal Rank Fusion）：

```text
score(url) = Σ 1 / (60 + rank_in_backend)
```

融合前先归一化 URL：去掉 `utm_*`、`spm` 等跟踪参数，去掉末尾斜杠，统一小写，丢弃锚点。
被两个后端同时命中的结果分数累加，自然排到前面；排在前面的后端不会垄断结果。
后端可插拔：在 `web-search/search.ts` 的 `backends` 字典里加一行即可。

## preset：能力由配置决定

```json
{
  "id": "searcher",
  "name": "只做检索",
  "description": "只返回候选链接，不抓正文",
  "tools": ["web_search"],
  "systemPrompt": "你只负责检索，不要抓取页面正文"
}
```

```bash
npm run tui -- --preset searcher
```

`PresetRegistry` 扫描 `presets/` 目录并校验；`createAgentFromPreset` 按 `tools` 裁剪注册表。
preset 引用了未注册的工具会直接报错，避免配置错误被静默忽略。

## 测试

```bash
npm test
```

四组断言，全部离线（脚本化 Provider + 假 `fetch`），覆盖：
HTML 清洗与实体解码、链接提取与去重、参数校验、注册表错误路径、写入沙箱、
协议翻译、主循环终止与会话回放、RRF 融合与 URL 归一化、preset 工具裁剪、TUI 显示宽度。

## 与 DSH 的对应关系

| 本仓库 | DeepSeek Harness |
|---|---|
| `core/scope` | Cordis `Context` |
| `core/agent-loop` | `dsh-agent-loop` |
| `core/agent` | `dsh-agent` |
| `core/llm` | `dsh-llm` |
| `core/tools` | `dsh-tools` |
| `core/session` | `dsh-session` |
| `core/system-prompt` | `dsh-system-prompt` |
| `core/preset` | `dsh-agent-preset` |
| `core/tools/web-search` | `dsh-web-search` |
| `tui/` | `dsh-web-frontend` |

DSH 用 Cordis 解决几十个插件的装配与隔离；本项目只有七个模块，用一个 `Map` 替代，
但保留了「声明式配置」的思想（preset 层）。

## 已知限制

- 只能抓静态 HTML，JS 渲染页面（SPA、百度首页）拿不到正文
- 工具串行执行，无并发抓取
- 无上下文压缩，长任务会超出上下文
- 无审批机制（DSH 对应 `user-approval`）
- 搜索后端基于页面解析，目标站点改版会导致解析失效
