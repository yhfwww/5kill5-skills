# 交易所原生接口：常用行情获取方式

用于需要交易所特有字段、原始序列或更新语义，以及已有原生采集器的场景。公开行情可直接用原生 REST/WebSocket 或官方 SDK；公开接口按其认证要求调用，不加载无关交易凭据。实际接口、市场与版本记录在项目来源说明中，本参考不维护所有交易所端点的副本。

接入 Binance 并设计请求预算、长期订阅或限流恢复时，读 [Binance API 限流与恢复](binance-api-rate-limits.md)。

## 常用模式

| 需求 | 常见方式 | 需保留的差异 |
|---|---|---|
| 市场发现与时间 | 市场/合约规格、服务器时间接口 | 原生 symbol、市场类型、精度/过滤器、合约单位；现货与衍生品不能仅换域名。 |
| K 线及历史成交 | REST 时间或 ID 游标分页，长历史另评估官方归档 | 起止是否包含、时间单位、最大窗口/批量、去重及可取得的历史范围。 |
| 当前价格/盘口 | REST ticker、best bid/ask、depth 快照 | 统计价、可交易报价和深度分别解释；快照不证明历史覆盖。 |
| 实时成交/K 线 | 原生 WebSocket 订阅 | 事件时间、K 线关闭标志、重连和可恢复范围，不能让旧缓存冒充实时。 |
| 连续 L2 盘口 | REST 快照 + WebSocket 增量，或平台规定的等价流程 | 按本所序列规则衔接和校验，缺口后重建；细节沿用 [盘口重放](microstructure-research.md)。 |
| 衍生品上下文 | 对应市场的 mark/index、funding、OI 接口 | 费率观察/结算、OI 单位与发布时间；以该市场官方文档为准。 |

下面仅示范 Binance **现货**公开 REST K 线，端点和字段已于 2026-12-05 按 [官方 REST 文档](https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md) 核对；不作为其他交易所或合约市场的默认模板。`native_symbol`、`timeframe`、`start_ms`、`end_ms`、`batch_size` 均由本次需求确定：

```python
import requests

response = requests.get(
    "https://api.binance.com/api/v3/klines",
    params={"symbol": native_symbol, "interval": timeframe,
            "startTime": start_ms, "endTime": end_ms, "limit": batch_size},
    timeout=10,
)
response.raise_for_status()
rows = response.json()
```

原生返回每行包含 open time、OHLC、base volume、close time 及其他统计字段；不要当作 CCXT 六列直接解包。价格/数量字符串与时间整数按契约解析；HTTP 成功后仍要检查业务响应及覆盖。示例只是一批公开读取；目标环境的超时、代理和限流按实际配置。

实时接入读对应市场的官方流文档，例如 [Binance 现货 WebSocket](https://github.com/binance/binance-spot-api-docs/blob/master/web-socket-streams.md)，不跨市场套用路径、序列或订阅参数。研究采集走 [通用质量闸门](market-data-quality-gates.md)；用于实时决策再验时效与恢复，实盘账户/订单另按 [原生执行边界](execution-and-runtime.md) 验收。

## 小样本实测记录

2026-12-05，独立 Windows / Python 3.12.10、`requests==2.34.2`，先核对 Binance 现货市场身份和服务器时间，再原文执行本页 K 线代码块。取得目标区间 5 根已结束分钟 K 线；检查时间网格、OHLC/数量、每行 12 个原生字段及价格字符串，JSON 保存后回读一致。未加载交易凭据，原工程包清单和依赖/配置哈希未变。

仅此现货 REST 样本通过；本页其他取数模式、合约市场、WebSocket、长历史分页及真实账户/订单执行未在本次验收。原生接口返回字段不能按 CCXT 六列强行解释，HTTP 成功也不能代替产物检查。
