# DSH 插件

面向 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）Web 端的插件集合。每个子目录都是一个可直接安装的 bundle：`package.json` 声明 `dsh.bundle`/`dsh.client`，`cordis.patch.yml` 描述插入 Loader 的行，Host 半走 `index.js`，Client 半走 `client.js`。

| 目录 | 插件名 | 用途 | 依赖 |
|---|---|---|---|
| [dsh-session-manager](dsh-session-manager/README.md) | `@local/dsh-session-manager` | 会话管理面板：浏览已保存会话、查看详情、二次确认后删除 | 无 |
| [dsh-next-step-suggestion](dsh-next-step-suggestion/README.md) | `dsh-next-step-suggestion` | Codex 风格「下一步建议」：Agent 正常结束一轮后，在空输入框里灰色预览一条可直接发送的后续指令，`Tab` 采纳为可编辑草稿 | 无（仅调用宿主自身服务） |

## 安装

三个途径任选其一：

1. **桌面/图形界面**：侧边栏 **插件（Plugins）** → **添加插件**，填入插件名安装。
2. **命令行**：`dsh plugin --profile web add <插件名>`，随后 `enable` / `disable` / `remove` 同名操作。
3. **按目录安装**（本仓库里的副本都是完整 bundle）：

   > 用 `plugin_manager` 的 `install_bundle` 安装这个目录：`<子目录绝对路径>`

装完刷新一次页面（F5），客户端模块需要一次页面加载才会生效。卸载不会删除插件产生的数据（例如会话管理插件管理过的会话日志）。

## 目录约定

```text
<插件目录>/
├── index.js              # Host 入口（路由、生命周期）
├── client.js             # Client 半（浏览器 bundle；若由 src/ 生成则不要手改）
├── src/                  # 可读源码；client.js 的生成源
├── scripts/              # 构建脚本（如有）
├── tests/                # node:test 测试（如有）
├── locale/{en,zh}.json   # 插件元数据与详情页声明
├── docs/                 # 详情页图片、开发说明
├── cordis.patch.yml      # Loader 补丁
├── icon.svg              # 插件图标
├── LICENSE               # 各插件自带许可
└── README.md             # 安装、行为、实现与已知限制
```

## 许可

本目录下**每个插件各自携带 `LICENSE`，均为 MIT**，与仓库根目录的 Apache-2.0 不同；以子目录内文件为准。
