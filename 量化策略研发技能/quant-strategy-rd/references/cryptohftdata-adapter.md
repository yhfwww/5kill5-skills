# CryptoHFTData：可选的历史数据来源

用于历史加密资产研究与回放，可按来源实际覆盖选择 trades、L2 orderbook、ticker、mark/funding、open interest、liquidations 等数据。常见访问方式为 Python SDK、REST 或 S3/Flat File，历史文件通常按 UTC 小时拆分；格式和路径以当前官方说明及实际对象为准，不作为其他来源默认。

选用时核对所需交易所、市场、区间、数据授权、实际 schema 和发布/修订状态；按规模选择访问方式、并发与存储。使用记录、快照及验收统一沿用 [数据源适配](market-data-source-adapters.md) 和 [质量闸门](market-data-quality-gates.md)，不另建清单。官方入口及最小脱敏调用记录在项目来源说明中。

该来源提供数据，不承担交易或回测执行。实时 liquidation feed 可用于当前观察或监控；历史研究使用具备覆盖证据的历史数据，不能把实时缓冲区当完整历史。
