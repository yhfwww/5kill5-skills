# CCXT：可选的交易所数据采集适配

适用于统一采集交易所公开行情；已有稳定接口可继续沿用。实际来源、客户端与研究/执行分工见 [数据源适配](market-data-source-adapters.md)，本参考只保留 CCXT 专属行为。

## 1. 采集接口行为

- **能力与身份**：读取 `load_markets()`、`has`、`timeframes`，区分原生支持、模拟实现与不支持，再用实际请求验证。结合市场类型、结算币种及 `contractSize` 核对数量和成交量单位，不能只凭统一 symbol 认定现货与合约相同。
- **历史范围**：`fetch_ohlcv` 显式给定 UTC 毫秒 `since`、周期和批量范围；按交易所分页规则检查返回边界、去重及游标进度。历史上限或无进展要记录，不能无限重试或把短样本当全历史。未收盘 K 线按既有 [研究验证](research-and-validation.md) 处理。
- **限流**：复用交易所实例及其限流器，避免反复初始化；多实例/进程还需协调同一出口 IP 的实际限额，实例限流不等于全局限流。
- **连接**：核对显式代理配置，不能假设自动继承系统代理。区分沙箱限制、代理问题、网络故障和交易所拒绝，不绕过访问限制；日志不输出代理或交易凭据。

## 2. 常用公开取数

在已按交易所、市场类型及网络配置创建的同一个 `exchange` 实例上调用；以下参数来自已确定的数据需求，不是默认策略配置：

```python
markets = exchange.load_markets()
market = exchange.market(symbol)
if not exchange.has.get("fetchOHLCV") or timeframe not in exchange.timeframes:
    raise ValueError("Requested OHLCV/timeframe is unsupported")
bars = exchange.fetch_ohlcv(symbol, timeframe, since=start_ms, limit=batch_size)
ticker = exchange.fetch_ticker(symbol)
book = exchange.fetch_order_book(symbol, limit=depth_limit)
```

`start_ms` 是 UTC 毫秒；OHLCV 常见结构为 `[timestamp, open, high, low, close, volume]`，具体单位仍按市场核对。此片段只展示单批请求，连续历史仍需分页、过滤到目标区间并保存检查记录。ticker 是交易所统计对象；盘口调用得到当前快照，不是历史盘口。

近期逐笔用 `fetch_trades`；资金费、持仓量、mark/index 历史按当前版本的 `has`、方法签名和目标交易所文档选择，不承诺各所都有。实时流通过 `ccxt.pro` 的 `watch_*` 系列按需使用，另验支持、重连与数据连续性；不以 REST 已通过代替 WebSocket 验收。

## 3. 验收范围

研究采集在独立环境验证所需公开接口并保存可回读产物；无需认证的请求不加载交易密钥。覆盖、时间戳缺失及数据质量统一按 [数据契约与闸门](market-data-source-adapters.md) 判定。用于实盘信号或监控时，另验目标环境的时效、同步、断线恢复及缺失数据处理。

实盘下单、撤单、账户与订单/成交对账遵循 [原生执行边界](execution-and-runtime.md)，不以 CCXT 采集验收替代。

2026-12-05，独立 Windows / Python 3.12.10、`ccxt==4.5.96`，直接执行本页代码块：Binance、OKX 公开现货市场发现、ticker、OHLCV 和盘口均通过；各取得 5 根已结束分钟 K 线，时间网格、OHLC/数量、盘口及 CSV 写入后回读一致性检查通过。区间按交易所服务器时间确定；无交易凭据，原工程包清单与依赖/配置哈希未变。此前直连失败后显式使用已有代理，两所读取通过；案例环境和参数不是默认设置。

仅验证小样本 REST 读取，未验收长历史分页、合约、WebSocket、长期运行或原生执行。复核时机沿用通用来源记录，详细产物留在项目。

官方入口：[仓库与许可证](https://github.com/ccxt/ccxt)、[REST 手册](https://github.com/ccxt/ccxt/wiki/manual)、[WebSocket 手册](https://github.com/ccxt/ccxt/wiki/ccxt.pro.manual)。按选定版本核对；交易所专有 `params` 不直接跨所复用。
