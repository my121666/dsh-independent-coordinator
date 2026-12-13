# Changelog

## 0.5.0

- 新增 independent_plan：为已绑定成员登记依赖任务；上游通过验收且成员空闲时放行，保留原任务编号。
- 新增 independent_review：记录 accept/reject、检查证据及结构化 handoff。
- 分离执行状态、回执确认和验收；支持等待任务恢复、同成员串行以及已提交输入的历史核对。
- errors 通知模式在成功上游存在等待下游时发送 acceptance-required；测试任务保持静默。
- 面板展示依赖、等待、验收、交接与检查字段。
- 公开副本采用相对 stateFile，补充安装、Host 依赖、开发测试、单 writer 和 process.cwd() 说明；排除运行状态与桌面证据。运行实现和三份既有测试保持原样。

兼容性仅在 DSH 0.2.2-rc.3 核对。当前验证与历史实机验证分别见 [VERIFICATION.md](VERIFICATION.md)。
