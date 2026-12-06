# Binance API 限流与恢复

主要适用于 Binance USDⓈ-M 合约，规则核对于 2026-12-06。现货及 COIN-M 需按各自文档复核产品、端点、权重与响应语义。

## 设计请求预算

- 区分出口 IP 的请求次数与权重、账户下单频率、单端点专用窗口，以及 WebSocket 的连接和控制消息限制。模拟、实盘、采集器和手工探测若共用 NAT 或代理出口，会共享 IP 额度。API Key 提供权限，配 Key 或更换 Key 无法解除同一 IP 的封禁。
- USDⓈ-M 用 `/fapi/v1/exchangeInfo` 的 `rateLimits`、各端点当前文档和响应头交叉核实。采集 `X-MBX-USED-WEIGHT-*` 和可用的 `X-MBX-ORDER-COUNT-*`，按窗口留出对账和降险预算。公开校时 `/fapi/v1/time` 也消耗请求权重。参数会改变配额，例如 `/fapi/v1/fundingRate` 的 `limit` 超过 200 时进入较严格的专用窗口。短期补账优先按游标分页、去重，历史批量下载按单独预算安排。 [合约限流规则](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/general-info#limits) · [合约端点权重](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/market-data#check-server-time) · [资金费历史](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/market-data#get-funding-rate-history)

## 处理限流与未知结果

| 信号 | 动作 |
| --- | --- |
| HTTP 429、`-1003` 或下单频率错误 | 结合 HTTP 状态、业务码、端点及响应头确认触发的是哪类额度。暂停对应队列，按可用的 `Retry-After` 或已知额度窗口退避，缺少等待信息时采用有抖动的保守退避。 |
| HTTP 418、已识别的封禁截止时间 | 暂停受影响出口的 Binance REST 请求，含校时和探活。合并响应头及可解析的解封时间，按最晚的有效时间恢复。需要跨进程或重启时持久化冷却截止时间。 |
| 已可能提交的订单，返回 503 且结果未知，或发生发送后超时 | 保留原客户订单号和待核实状态，用订单回报或经授权的查询对账。按已确认的结果处理，避免重复下单。 |

审计日志保留市场、路由、HTTP 状态、业务码、额度计数和 UTC 冷却截止时间，避免记录签名、凭据或完整请求地址。同一故障的重复日志可合并。冷却结束后先恢复必要读请求，确认行情时效及订单、仓位一致再恢复新增风险。文档中的 `-1008` 是系统并发保护，适用端点的减仓豁免需单独核验。 [合约错误码](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/error-code) · [合约 503 处理](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/general-info#http-503-status-message-variants--handling) · [现货限流与 Retry-After](https://developers.binance.com/en/docs/products/spot/rest-api#limits)

## 用 WebSocket 减轻轮询

- 持续行情优先订阅，USDⓈ-M 盘口走 `/public`，标记价和 K 线走 `/market`。按需接入有授权的用户数据流获取账户和订单回报。REST 保留启动快照、缺口补齐、签名校时和权威对账。
- 合并订阅、遵守控制消息预算，处理 ping/pong、计划性断开、带抖动重连和重新订阅。断线使相关缓存失效，重新验证事件时间、双腿同步和盘口序列。验收至少覆盖旧缓存拒绝、限流期间无出站重试、重启仍冷却，以及恢复时无重复下单。 [合约 WebSocket 连接规则](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/websocket-market-streams/Connect) · [路由对照](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/websocket-market-streams/Important-WebSocket-Change-Notice)
