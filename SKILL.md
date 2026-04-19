---
name: frontend-visual-analysis
description: Use this skill when a frontend project needs automated visual analysis, browser-driven screenshot capture, visual regression review, UI render diagnostics, console/network/page error collection, or reusable visual inspection workflows. Prefer existing project scripts or MCP tools first; otherwise use Playwright or the project's available browser automation layer without hardcoding project-specific routes.
---

# Frontend Visual Analysis

## 适用场景

使用本 skill 处理前端项目中的视觉自动化任务，包括：

- 截图采集、页面巡检、视觉回归检查
- 布局、遮挡、响应式、Canvas/WebGL/3D 渲染问题排查
- Playwright、Cypress、Storybook、MCP 或本地脚本驱动的浏览器检查
- 截图同时收集 console、network、pageerror、requestfailed、运行时诊断
- 生成可复查的截图、manifest、差异状态和简明报告

不要把项目名、固定页面路径、品牌名、对象名、仓库专属目录结构写进本 skill。项目专属入口应写在目标仓库的 AGENTS.md。

## 所需输入

开始前先从项目中确认或向用户取得：

- 项目根目录
- 启动、构建、预览命令，例如 `npm run build`、`npm run preview`
- 目标页面或场景矩阵：label、route/url、viewport、wait、query、前置操作
- 浏览器自动化层：优先使用已有脚本、MCP、Playwright、Cypress 或 Storybook
- artifact 目录约定
- baseline 策略：是否已有基线、是否允许更新、使用 hash 还是像素差异
- 可选运行时诊断桥，例如 `window.__VISUAL_INSPECTOR__`、`window.__APP_DIAGNOSTICS__`
- 可选测试账号、种子数据、feature flags、环境变量

## 预期输出/产物

一次视觉分析至少应产出：

- 截图文件，按 label 和 viewport 命名
- manifest JSON 或等价报告，记录 url、viewport、等待条件、截图路径、hash、诊断摘要
- console/pageerror/requestfailed/network 失败摘要
- baseline 或 diff 状态：changed、added、missing、unchanged
- 面向开发者的结论：发现的问题、复现入口、受影响视口、建议修复点
- 如果无法完成，说明失败阶段、已验证事实和下一步恢复建议

## 内置脚本

本 skill 附带两个可选 Playwright 脚本。它们不启动项目、不安装依赖、不写死页面路径；应从目标项目前端根目录执行，并使用目标项目已安装的 `@playwright/test`。

- `scripts/capture-page.mjs`：抓取单个 URL，输出 PNG 和同名 JSON。
- `scripts/capture-matrix.mjs`：读取场景矩阵 JSON，批量抓图并输出 `manifest.json`。

示例：

```sh
node path/to/eye_skill/scripts/capture-page.mjs --url http://127.0.0.1:4173/ --label home
node path/to/eye_skill/scripts/capture-matrix.mjs --config visual-scenarios.json
```

## 工作流程

1. 审计现有能力
   先读 `AGENTS.md`、`package.json`、测试配置、`scripts/`、`mcp/`、`artifacts/`。如果项目已有视觉脚本或 MCP 工具，优先复用。

2. 划定场景矩阵
   选择少量稳定但覆盖关键风险的场景。每个场景包含 label、url/route、viewport、wait 或 ready 条件、必要 query、必要用户操作。

3. 启动页面
   使用项目提供的启动方式。需要构建时先构建。需要安装浏览器或依赖时，按当前环境权限规则请求用户批准。

4. 采集遥测
   浏览器页面创建后，尽早绑定：
   - `console`
   - `pageerror`
   - `requestfailed`
   - HTTP 4xx/5xx response
   - 可选 trace/video/HAR

5. 等待稳定状态
   优先等待应用级 ready 信号或诊断桥；没有 ready 信号时，使用明确的 selector、network idle、动画结束或保守 wait。避免只凭随机睡眠判断复杂页面已稳定。

6. 采集截图和诊断
   对每个场景截图，并读取可用的运行时诊断桥。截图必须非空、尺寸符合视口、文件路径写入 manifest。

7. 比对基线
   如果项目已有视觉比对工具，使用项目工具。没有时可先用 hash 发现变化，但报告中说明 hash 无法定位像素差异。只有在用户明确要求或项目规则允许时才更新 baseline。

8. 人工或模型视觉审阅
   打开关键截图检查布局、遮挡、空白、裁切、文字溢出、响应式错位、Canvas/WebGL 是否渲染。不要只看命令退出码。

9. 输出报告
   按问题严重度说明：页面、视口、截图路径、错误日志、诊断摘要、推断原因、建议下一步。

## 校验标准

- 每个目标场景都有可复现入口和截图产物
- manifest 能追溯 label、url、viewport、wait、file、hash
- console、pageerror、requestfailed、HTTP 失败没有被静默忽略
- 截图不是空白、加载页、错误页或错误尺寸
- desktop 和 mobile 视口按任务风险覆盖
- baseline 变化被解释；baseline 更新是显式动作
- 报告区分事实、推断和未验证项
- 项目专属路径和命令没有写进 skill，只写进项目 AGENTS.md

## 常见失败模式

- Playwright/Chromium 未安装
- 本地服务端口冲突或 preview 未启动
- 页面仍在加载，截图为空白或半渲染
- 登录、权限、测试数据缺失导致目标页面不可达
- 动画、时间戳、随机数据导致截图不稳定
- CDN、字体、图片、WebGL、Canvas、跨域资源失败
- headless 与 headed 渲染不一致
- baseline 不存在或过期
- hash 比对过于敏感，无法给出差异区域
- artifact 被覆盖但未记录 manifest
- 项目已有脚本和手写临时脚本重复，结果口径不一致

## 失败后的恢复建议

- 先读取错误日志和 browser telemetry，不要立刻重跑
- 缺浏览器时安装项目使用的浏览器，例如 Playwright Chromium
- 端口冲突时换端口，并把实际 baseUrl 写入 manifest
- 页面未稳定时增加 ready 信号、selector 等待或诊断桥，而不是无限加 wait
- 动态内容导致抖动时固定时间、随机种子、测试数据、动画开关或截图区域
- WebGL/Canvas 异常时尝试 headed 模式、软件渲染参数或等待 GPU 资源加载
- 没有 baseline 时先生成 current 截图并要求确认，再创建 baseline
- hash 变化无法判断时使用像素 diff 工具或打开截图审阅
- 如果项目已有可靠视觉流水线，回到项目流水线，不保留重复临时脚本
