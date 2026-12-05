# Qlib：可选的自动化研究后端

用于需要特征、模型训练、组合回测及实验记录的研究，通过 Python API 或 `qrun` 自动运行；简单分析或专用撮合回放可沿用轻量工具。输入可来自任意已验收来源，不依赖 CCXT；分工见 [数据源适配](market-data-source-adapters.md)，研究结论仍按 [研究与验证](research-and-validation.md) 准入。

## 1. 环境与工作流

使用独立研究环境，显式定位数据、缓存、MLflow 记录和产物，不安装进实盘环境或读取交易凭据。记录 Python/OS、Qlib 及完整依赖快照、配置与转换脚本版本/哈希；示例、文档和代码匹配选定版本，升级后重新验收。

1. **导入**：核验来源契约、质量及授权，用对应版本的官方转换工具将自有数据导入本地 provider，再核对回读值；不假定示例下载源长期可用。CSV/Parquet 等输入按转换器支持情况预处理。
2. **特征与训练**：明确特征、未来标签、预处理拟合区间和按时间划分的 train/valid/test，按标签跨度处理边界重叠；不能泄漏预处理统计或未来信息。
3. **运行**：用工作流 YAML 配合 `python -m qlib.cli.run workflow.yaml --experiment_name <name>` 或等价 `qrun` 完成训练、预测及组合评估。先以小数据、CPU 小模型确认链路，不默认安装全部可选模型。
4. **读取与验收**：初始化相同 provider 与实验存储，按 experiment/recorder 标识读取模型、预测、标签、指标和组合报告，检查终态、维度、有限数值、区间与成本，并用新进程重读产物。导出可解析结果、失败日志和运行标识；能导入包或退出为零不足以证明完整链路成功。

日历、交易单位、成本、涨跌停、资金与组合规则均需匹配目标市场；股票示例不能直接证明卖空、保证金、资金费、多腿或真实执行有效。只加载本次可信工作流生成且受控存储的模型/对象。

## 2. 已验证范围与可复用经验

2026-12-05，独立 Windows x64 / Python 3.12.10、`pyqlib==0.9.7` 已完成合成 OHLCV 转换/回读、Alpha158 特征、LightGBM CPU 训练、含成本的组合回测，以及新进程按 recorder 重读模型和结果。原工程依赖/配置未变，研究子进程使用最小环境变量并禁止外部 socket 连接。完整依赖、样本参数与产物保留在项目验收记录，不作为默认安装或策略参数。

遇到 Windows 深路径下原生模块读取失败、非 ASCII 本地 MLflow URI/文件锁定位不一致时，先核对路径和实际产物位置；独立短路径及正确本地 URI 已验证可用。MLflow/PyArrow 等依赖约束需同时通过解析、运行时导入和端到端验收。

合成数据只证明工具链可自动运行，不证明市场数据适用、因子有效、净收益、容量或成交质量；GPU/强化学习、跨平台及真实执行未验收。

官方入口：[项目](https://github.com/microsoft/qlib)、[验收版本与 qrun 入口](https://github.com/microsoft/qlib/blob/v0.9.7/pyproject.toml)、[数据转换](https://github.com/microsoft/qlib/blob/v0.9.7/scripts/dump_bin.py)、[LightGBM 工作流](https://github.com/microsoft/qlib/blob/v0.9.7/examples/benchmarks/LightGBM/workflow_config_lightgbm_Alpha158.yaml)。示例链接是验收版本定位，采用其他版本时重新核对。
