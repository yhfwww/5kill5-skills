# CryptoHFTData：可选的历史数据来源

用于历史加密资产研究与回放，可按来源实际覆盖选择 trades、L2 orderbook、ticker、mark/funding、open interest、liquidations 等数据。常见访问方式为 Python SDK、REST 或 S3/Flat File，历史文件通常按 UTC 小时拆分；格式和路径以当前官方说明及实际对象为准，不作为其他来源默认。

选用时核对所需交易所、市场、区间、数据授权、实际 schema 和发布/修订状态；按规模选择访问方式、并发与存储。使用记录、快照及验收统一沿用 [数据源适配](market-data-source-adapters.md) 和 [质量闸门](market-data-quality-gates.md)，不另建清单。实际请求参数和产物定位留在项目来源说明中。

该来源提供数据，不承担交易或回测执行。实时 liquidation feed 可用于当前观察或监控；历史研究使用具备覆盖证据的历史数据，不能把实时缓冲区当完整历史。

## 常用取数方式

先检查安装版本及 `--help`/SDK 签名，再选择最小请求。以下是调用形态，交易所、symbol、日期和路径均由本次需求与发现结果决定。

| 任务 | 用法与限制 |
|---|---|
| 发现品种与采集状态 | CLI `symbols --exchange <id> --data-type <type>`、`status`，或 SDK `list_symbols`；品种存在及采集健康不证明历史连续。 |
| 单小时样本/精确文件 | CLI `download --file <object-key> --output <new-file.parquet>`，或 REST `/v1/download`；小时原始文件常用 `{exchange}/{YYYY-MM-DD}/{HH}/{symbol}_{data_type}.parquet`，先确认对象存在。 |
| 小范围 DataFrame | SDK `get_trades`、`get_orderbook` 等；先取单文件验 schema，再拉所需日期范围。小时数据助手按起止日期整日包含下载（0.8.1 已实测），精确小时需枚举文件并过滤，升级时复核语义。 |
| 已结束 OHLCV | SDK `get_candles(exchange=..., symbol=..., interval=..., start=..., end=...)`；按 manifest 获取对象，不能套用小时原始文件路径。起止均为包含的 candle-open-time 边界，半开区间需转换；保留默认覆盖校验，不自动放开 partial。 |
| 多日/多品种落盘 | 支持时用 `bulk --dry-run` 或 `download_bulk(..., dry_run=True)` 规划，再执行已确定范围；显式限定 symbols，省略可能变成全品种。检查失败清单和断点记录，不把返回对象当 DataFrame。 |
| 批量 S3 | 采用服务返回的 endpoint/bucket/prefix 与临时三件套凭据；限定前缀、分页、处理过期，不硬编码桶地址或持久化 secret。 |

最小 SDK 取数片段（`exchange`、`symbol` 和日期已确定）：

```python
import cryptohftdata as chd

symbols = chd.list_symbols(exchange, data_type="trades")
if symbol not in symbols:
    raise ValueError("Requested symbol is absent from the trades inventory")
trades = chd.get_trades(
    symbol=symbol, exchange=exchange,
    start_date=start_date, end_date=end_date,
)
```

首次只下载所需小样本；SDK 日期参数不代表按小时裁剪，返回表不代表请求文件全到齐。认证按选定方式从受控配置读取，匿名访问是否可用及限流以当前服务为准，不把 Key 写入示例。新文件先检查是否可直接读取 Parquet，不能混淆外层压缩与内部列压缩。

2026-12-05 核对的官方入口：[SDK 与签名说明](https://pypi.org/project/cryptohftdata/)、[REST](https://www.cryptohftdata.com/docs/rest-introduction)、[S3/Flat File](https://www.cryptohftdata.com/docs/flat-file-introduction)、[文档索引](https://www.cryptohftdata.com/llms.txt)。使用时按安装版本和实际覆盖复核；实际验收范围如下。

## 小样本实测记录

2026-12-05，独立 Windows / Python 3.12.10、`cryptohftdata==0.8.1`、`pyarrow==26.0.1`，匿名公开读取，未向实盘环境安装依赖：

| 项目 | 实际结果 |
|---|---|
| SDK 品种发现 | `list_symbols` 返回清单，按 trades 数据类型确认样本品种。 |
| 单小时 REST 文件 | 1 个现货小时对象，1,148 行；实际下载、Parquet schema/批次读取、时间边界和哈希检查通过。 |
| 本页 SDK 代码块 | 原文执行 `list_symbols` + `get_trades`；同一品种、一个已结束 UTC 日期，24 个唯一小时请求均 HTTP 200，127,941 行；数量/价格、接收时间边界及 Parquet 写入后全表回读一致。仅证明此次文件范围与样本检查通过，不认证上游逐笔历史无遗漏。 |

失败与修正：初始主机白名单拦截了来源返回的 R2 重定向；确认目标后仅放行该数据主机。另一个较大 BTC 小时对象虽返回 HTTP 200，但响应体读取发生连接错误，未取得可读文件，具体根因未定位，不能标为通过。SDK 首轮因验证器漏计 CDN 重定向而触及请求上限，仅取得部分小时；保留失败记录，修正计数后重跑才达到上表结果。

可复用经验：预算应计入重定向请求；下载可能使用临时签名对象链接，应从来源响应取得目标且不记录签名参数。HTTP 200 或非空 DataFrame 不足以证明完成，需分别核对请求文件、失败文件和可读产物。原始尝试、参数、依赖与产物哈希留在项目验收记录。

本次未执行 CLI、OHLCV manifest 下载、bulk/S3、其他数据类型或长期采集；对应条目仍是文档用法，不能据此标为实际验收通过。
