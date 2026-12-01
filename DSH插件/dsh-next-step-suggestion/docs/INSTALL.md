# 安装说明（dsh-next-step-suggestion 0.3.1）

面向 DeepSeek Harness（DSH）Web 端的「下一步建议」插件。本说明对应安装包：

```text
DSH插件/dist/dsh-next-step-suggestion-0.3.1.tgz
```

| 项目 | 值 |
| --- | --- |
| 包名 / 版本 | `dsh-next-step-suggestion` / `0.3.1` |
| 安装包大小 | 约 694 KiB（23 个文件，含本说明） |
| 支持的 DSH | `>=0.2.2-rc.1 <0.3.0-0`（**实测通过：0.2.2-rc.5**） |
| 需要的 Node | 仅开发/打包需要；**安装和运行不需要**额外 Node |
| 第三方依赖 | 无 |

## 0. 先校验安装包（可选但建议）

```powershell
Get-FileHash "DSH插件\dist\dsh-next-step-suggestion-0.3.1.tgz" -Algorithm SHA256
```

与同目录 `SHA256SUMS.txt` 里的值比对。不一致说明文件在传输中损坏，请重新获取。

## 1. 三种安装方式（任选一种）

### 方式 A：命令行安装 tarball（最直接，已实测）

先确认**你正在用的 profile**——装错 profile 会出现「装完插件页没有这一行」。本机当前是 `desktop`：

```powershell
$env:DSH_PROFILE                                  # DSH 终端里能直接读到，例如 desktop
Get-ChildItem "$env:USERPROFILE\.dsh\profiles" -Directory | Select-Object Name
```

然后安装（把 `<profile>` 换成上面查到的名字，本机为 `desktop`）：

```powershell
# 装进你正在使用的 profile
dsh plugin --profile <profile> add "E:\完整路径\DSH插件\dist\dsh-next-step-suggestion-0.3.1.tgz"

# 查看结果
dsh plugin --profile <profile> why dsh-next-step-suggestion
```

成功时的输出形如：

```text
+ dsh-next-step-suggestion 0.3.1
Done in 733ms using pnpm v11.28.5
```

`dsh plugin` 会把参数原样转发给 profile 目录里的 pnpm，所以**tarball 的绝对路径要用引号包住**（路径含中文或空格时尤其重要）。

安装会同时做两件事：把包写进 `<profile>/node_modules`，并把 `dsh-next-step-suggestion` 追加到 profile `package.json` 的 `dsh.profile.bundles`。随后**重启 DSH**（或按你平时的重载方式）让新的 profile 生效。

### 方式 B：图形界面安装（适合不想开终端）

1. 先把 tarball 解压到一个固定目录，例如 `E:\dsh-plugins\dsh-next-step-suggestion`：

   ```powershell
   New-Item -ItemType Directory -Force "E:\dsh-plugins" | Out-Null
   tar -xzf "DSH插件\dist\dsh-next-step-suggestion-0.3.1.tgz" -C "E:\dsh-plugins"
   # 解压后目录名是 package，按需改名：
   Rename-Item "E:\dsh-plugins\package" "dsh-next-step-suggestion"
   ```

2. 打开左侧边栏 **插件（Plugins）** → **添加插件（Add plugin）**。
3. 填入解压后目录的**绝对路径**（例如 `E:\dsh-plugins\dsh-next-step-suggestion`）并安装。
4. 安装完成后**刷新页面（F5）**：客户端模块只在页面启动时加载。
5. 在插件页把 **下一步建议** 开关打开。

> 图形界面装的是**目录**（链接安装）：目录请放在不会被误删的位置，删除目录等于卸载。

### 方式 C：让 Agent 安装

在本仓库里直接对 Agent 说：

> 用 `plugin_manager` 的 `install_bundle` 安装这个目录：`E:\y盘\GITEA\GITHUB\5kill5-skills\DSH插件\dsh-next-step-suggestion`

这条命令装的是**仓库源码目录**（链接安装），适合边改边试；对外分发请用 tarball（方式 A / B）。

## 2. 安装成功的判据

按顺序确认，任何一步不符都说明还没装好：

| 检查点 | 期望结果 |
| --- | --- |
| profile 依赖 | `<profile>/package.json` 的 `dependencies` 里有 `dsh-next-step-suggestion` |
| bundle 列表 | 同一文件的 `dsh.profile.bundles` 里有 `dsh-next-step-suggestion` |
| 组合配置 | `dsh --profile <名> --dump-config` 输出中包含 `- id: next-step-suggestion` |
| 插件页 | 出现 **下一步建议** 一行，带图标、标题和描述 |
| 刷新页面 | 无红色报错，插件开关可切换 |
| 实际效果 | 在**前台**会话里让 Agent 正常结束一轮（不是取消、不是报错）→ 输入框为空时出现灰色预览 + 右侧 `Tab` 徽章 |
| 采纳 | 聚焦输入框按 `Tab`（或点徽章）→ 建议变成可编辑草稿，**不会自动发送** |
| 配置卡片 | 插件详情页出现配置卡片：模型路由 + 折叠的高级限额 |
| 关闭 | 关掉开关后不再出现预览，也不再发起后台请求 |

## 3. 卸载

```powershell
# 命令行
dsh plugin --profile <profile> remove dsh-next-step-suggestion
```

或图形界面：插件页找到 **下一步建议** → 卸载。也可以让 Agent 用 `plugin_manager` 的 `remove_bundle`。

卸载不会留下会话数据：插件从不写入会话日志，唯一的持久化内容是你在配置卡片里保存的限额/模型路由（保存在 profile 的 loader 配置里）。

## 4. 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| 安装时报 `Unsupported engine` / 版本不匹配 | 当前 DSH 不在 `>=0.2.2-rc.1 <0.3.0-0` 内。升级/回退 DSH，或改 `package.json` 的 `engines.dsh` 后重新打包（不建议，Host 服务可能已变） |
| `dsh plugin add` 报 `ERR_PNPM_...` 或找不到文件 | 路径写错或没加引号。用**绝对路径**并加双引号；确认 tarball 还在 `DSH插件\dist` 下 |
| 装完插件页没有这一行 | 没重启 DSH，或装到了别的 profile。用 `dsh plugin --profile <你正在用的> ...` 对齐 profile 名 |
| 插件页有，但输入框里没有预览 | 刷新一次页面（F5）；然后确认：在前台会话、**正常完成**一轮、输入框为空、不在 Plan Mode、没有运行中的子代理/后台任务 |
| 配置卡片提示「后端配置接口尚未激活」 | 装好后没刷新，或 Host 半还没挂载。把插件开关关掉再打开（或重启 DSH），再点重试 |
| 配置卡片是只读 | 当前 profile 不允许写 loader 配置。改 `cordis.patch.yml` 里的 `config`，或换一个有写权限的 profile |
| 按 `Tab` 变成了浏览器焦点跳转 | 预览当时不可见（输入框有内容、或弹层打开），此时 `Tab` 保持原生行为，属于设计 |
| 建议内容总是不出现（连 `NONE` 都没有） | 该回合被判定为「没有可预测的下一步」（寒暄、等待后台、需要人工操作 UI 等），这是刻意的静默 |

## 5. 安装包里有什么

```text
package/
├── package.json            # 清单：dsh.bundle / dsh.client / engines
├── cordis.patch.yml        # 插入 Loader 行 next-step-suggestion
├── index.js                # Host 入口
├── client.js               # 已构建好的浏览器 bundle（无需自行构建）
├── src/                    # 可读源码（Host 半 + Client 半）
├── locale/{en,zh}.json     # 插件页标题、描述与详情页声明
├── docs/                   # 详情页图片、开发说明、变更记录、本说明
├── icon.svg
├── README.md / README.zh.md
└── LICENSE                 # MIT
```

安装即用，不需要执行 `npm install`、`npm run build` 或任何构建脚本。

## 6. 本机实测记录

以下是在编写本说明时实际跑通的链路，可作为对照：

1. `npm pack` 生成 tarball：23 个文件，约 694 KiB。
2. `npm install <tgz>` 到空目录：`added 1 package`，文件完整。
3. `dsh plugin --profile nss-install-check add <tgz>`：pnpm 报 `+ dsh-next-step-suggestion 0.3.1`，profile `package.json` 自动写入依赖与 `dsh.profile.bundles`。
4. `dsh --profile nss-install-check --dump-config`：输出包含 `- id: next-step-suggestion`，即 bundle patch 已正确组合，引擎版本检查通过。
5. 临时 profile 已删除，你的实际 profile 未被改动。

> 尚未验证：插件在浏览器里的**渲染效果**（预览位置、亮暗色、`Tab` 手感）。这需要装到你自己的 profile 后刷新页面确认——也就是接下来要试的那一步。
