# dsh-next-step-suggestion

[English](README.md) | 中文

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**面向 DeepSeek Harness Web 的 Codex 风格「下一步建议」插件。**<br />
当前台会话中的 Agent 正常完成一轮工作且输入框为空时，输入框内会以柔和灰色预览一条简短、可直接发出的后续指令。聚焦输入框按 **`Tab`** 即可将其采纳为可编辑草稿，再按发送键才会发出。

<p align="center">
  <img src="docs/preview.zh.png" width="580" alt="下一步建议效果对比：按 Tab 前的灰色预览与按 Tab 后的可编辑草稿">
</p>

## 核心特性

- **克制、精准的触发条件** —— 仅在前台聊天会话正常完成一轮回复（`turn/end` 且 `reason.kind === 'completed'`）、输入框可编辑且未处于 Plan Mode、文本/引用块/内联引用与附件均为空、无 `/` 或 `@` 补全弹层及审批接管面板时显示。流式输出、工具执行、权限审批、等待用户回答、输入框禁用/只读、手动取消和运行报错时均自动跳过。
- **两步式安全采纳（键盘 `Tab` + 点击/触控徽章）** —— 灰色预览层与 Lexical 编辑器实际值完全隔离。聚焦输入框按 **`Tab`**，或直接点击/点按右侧 **`Tab`** 徽章，即可将建议写入可编辑草稿并将光标移至末尾，绝不自动发送。
- **单回合单次、有界零污染生成** —— 每个正常结束的 `(sessionId, turn)` 最多调用一次无工具 `ctx.llm` 请求，仅提取最近两轮用户消息、本轮最终回复摘要与工具调用计数；绝不上传完整历史、系统提示词、思维链或原始工具日志，不写入会话事件记录。
- **多会话隔离保留与后台补拉** —— 状态按 `sessionId` 独立隔离：切去其他会话时自动隐藏原会话预览（绝不串台），切回原会话时自动恢复缓存的预览，或自动补拉后台刚运行完的最新回合建议（冷启动历史旧会话不会误触发）。输入、输入法组合、粘贴、插入引用/附件都只会暂时隐藏预览；输入框重新为空时同一条建议自动恢复，不会重新请求模型。只有开启新回合才会清除当前建议。

## 安装与管理

> 打好的安装包在 `DSH插件/dist/dsh-next-step-suggestion-0.3.1.tgz`；逐步安装步骤、安装成功判据与常见问题见 [docs/INSTALL.md](docs/INSTALL.md)。

### Web 图形界面

1. 打开左侧边栏的 **插件（Plugins）** 页面。
2. 点击 **添加插件（Add plugin）**，填入 `dsh-next-step-suggestion` 完成安装。
3. 可随时切换 **下一步建议** 开关 —— 禁用后将立即注销前端 Slot 与样式、卸载后端路由并中止在途请求，不再发起任何生成请求，也不影响输入框与按键行为。

安装后需要**刷新一次页面（F5）**：客户端模块在页面启动时加载。

### 命令行（CLI）

```sh
# 从 npm 一键安装到指定 Profile（<profile> 用 $env:DSH_PROFILE 查看，本机为 desktop）
dsh plugin --profile <profile> add dsh-next-step-suggestion

# 随时启用或禁用（HMR 实时热生效）
dsh plugin --profile <profile> enable dsh-next-step-suggestion
dsh plugin --profile <profile> disable dsh-next-step-suggestion

# 卸载插件
dsh plugin --profile <profile> remove dsh-next-step-suggestion
```

### 从本仓库目录安装

`DSH插件/dsh-next-step-suggestion` 是一个完整的 bundle 目录，可直接让 agent 按路径安装：

> 用 `plugin_manager` 的 `install_bundle` 安装这个目录：`<DSH插件/dsh-next-step-suggestion 的绝对路径>`

清单里声明了 `engines.dsh`（`>=0.2.2-rc.1 <0.3.0-0`），版本不符时 DSH 会直接拒绝安装，而不是半配置状态启动。

## 键盘与交互行为

| 当前状态 | 用户操作 | 行为结果 |
| --- | --- | --- |
| 预览可见 + 输入框已聚焦 + 无弹层打开 | `Tab` / `→`（右方向键） | 将建议填入输入框作为可编辑草稿，光标置于末尾，**不自动发送** |
| 预览可见 + 无弹层打开（鼠标或触屏） | 点击 / 点按 `Tab` 徽章 | 将建议填入可编辑草稿并聚焦输入框，**不自动发送** |
| 预览可见 + 焦点在输入框外部控件 | `Tab` | 保持浏览器原生焦点切换，不拦截按键 |
| `/`、`@` 补全菜单或命令弹窗打开，或按 `Shift+Tab` | `Tab` | 自动隐藏预览，按键 100% 交由原有补全面板处理 |
| 开始打字、粘贴、插入引用/附件，或采纳后又删空 | 任意编辑 | 预览只是暂时隐藏；输入框重新为空时同一条建议自动恢复，不重新生成 |

## 配置项

可直接在侧栏 **插件 → 下一步建议** 详情页的可视化配置卡片中切换「跟随当前会话模型」或指定固定的轻量模型（支持下拉选择目录模型或填入自定义模型 ID，并可展开调整高级限额），也可在 `cordis.patch.yml` 中配置 `next-step-suggestion`：

```yaml
- insert:
    - id: next-step-suggestion
      name: 'dsh-next-step-suggestion'
      config:
        maxInputBytes: 6000
        maxOutputTokens: 4096
        timeoutMs: 30000
        # 可选：显式指定用于生成建议的模型路由（默认跟随当前会话模型）
        # provider: deepseek
        # model: deepseek-flash
```

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `maxInputBytes` | `6000` | 传给辅助建议请求的近期回合摘要最大 UTF-8 字节数。 |
| `maxOutputTokens` | `4096` | 单次建议生成的最大输出 token 上限（兼容不可关闭思考过程的推理模型）。 |
| `timeoutMs` | `30000` | 单次后台建议请求的超时时间（毫秒，上限 `300000`）。 |
| `provider` | 跟随当前会话模型 | 可选模型提供商 ID（须与 `model` 成对配置）。 |
| `model` | 跟随当前会话模型 | 可选模型 ID（须与 `provider` 成对配置）。 |

配置项走严格白名单：未知字段会在加载时报错，而不是被静默忽略。

## 架构与复用扩展点

- **Host 端（`index.js`、`src/host.js`、`src/context.js`）** —— 基于 `ctx.webServer.register` 注册 `POST /api/next-step-suggestion/suggest` 与 `GET|POST /api/next-step-suggestion/config`，并复用 `ctx.connection.requestRejection` 同源鉴权；通过 `ctx.agents` 与 `session.snapshotEvents()` 校验空闲状态及 `turn/end`（`completed`），按 `(sessionId, turn)` 幂等单飞调用 `ctx.llm.prepareCall`（自动选取最低 `reasoningEffort`、零工具定义），并在 `agent/status`（`running`）与 `session/disposed` 时自动取消过期请求。
- **Client 端（`client.js`、`src/client-core.js`、`src/client-entry.js`）** —— 挂载至 `conversation.input.overlay` 与 `plugins.bundle.config` Slot，订阅 `useSession`、`useInput`、`useProjection('turnOutline' | 'conversationContinuation')`、`ctx.inputTriggers` 与 `ctx.commandUi`；全量使用 `--dsw-*` 宿主主题 Token 适配亮暗色模式，并在 `[data-composer-card]` 冒泡阶段执行按键仲裁以让位于 Lexical `COMMAND_PRIORITY_CRITICAL` 处理器。

`client.js` 由 `src/client-core.js` 与 `src/client-entry.js` 生成，**不要手改**；构建契约与测试布局见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。

## 目录结构

```text
dsh-next-step-suggestion/
├── index.js               # Host 入口：路由注册与生命周期监听
├── client.js              # 生成产物：浏览器端单文件 bundle（勿手改）
├── src/
│   ├── context.js         # 有界回合上下文提取与模型输出清洗
│   ├── host.js            # 协调器、配置 Schema、HTTP 路由
│   ├── client-core.js     # 纯状态机、按键仲裁、样式与文案字典
│   └── client-entry.js    # 输入框预览层与配置卡片组件
├── scripts/build-client.mjs   # 确定性打包脚本
├── tests/                 # node:test 测试（context / host / client / 打包一致性）
├── locale/{en,zh}.json    # 插件元数据与详情页声明
├── docs/                  # 详情页图片与开发说明
├── cordis.patch.yml       # 插入 Loader 行的补丁
└── icon.svg
```

## 本地开发与测试

```sh
npm run build        # 由 src/ 重新生成 client.js
npm run build:check  # 校验 client.js 是否为最新（发布前必跑）
npm test             # 运行全部单元与路由测试（node:test）
npm pack --dry-run   # 校验 npm 发布包文件列表
```

开发不安装任何依赖：构建是一个自带的 Node 脚本，测试使用内置 `node:test`。

## 兼容性

| 项目 | 要求 |
| --- | --- |
| Node.js | `^22.19.0 \|\| >=24.0.0` |
| DeepSeek Harness | `>=0.2.2-rc.1 <0.3.0-0` |
| 客户端平台 | `web` |

## 版本与维护

- 版本 `0.3.1`，MIT 许可（见 [LICENSE](LICENSE)）。
- 本目录是《5kill5-skills》仓库中 `DSH插件/` 下的归档整理版本，维护者 yhfwww：源码、示例文档与构建/测试脚本齐备，`npm run build:check` 可验证 `client.js` 与 `src/` 未脱节。
- 归档时修正了一处乱码字符（`src/context.js` 中引号剥离正则里的 `U+02EE`），详见 [docs/CHANGELOG.md](docs/CHANGELOG.md)。
