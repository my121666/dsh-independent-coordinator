# 验证记录

## 本轮公开副本核验

日期：2026-12-14。测试对象为本公开目录中的 0.5.0 副本；安装版 DSH manifest 的 name 为 `@deepseek-ai/dsh`、version 为 `0.2.2-rc.3`。Node 版本 `v24.22.0`。**兼容性仅在 DSH 0.2.2-rc.3 核对。**

| 检查 | 本轮结果 | 证据/边界 |
| --- | --- | --- |
| `node smoke-test.mjs` | PASS，退出码 0 | 模拟 Host：绑定、幂等、并发、归属隔离、通知过滤、恢复和资源清理 |
| `node lifecycle-test.mjs` | PASS，退出码 0 | 模拟 Host：验收门禁、结构化 handoff、同成员串行、等待恢复、prompt 提交后异常核对 |
| `node panel-test.mjs` | PASS，退出码 0 | React/Host 接缝：折叠展开 ARIA、执行/验收区分、等待和交接字段；不是浏览器验证 |
| YAML 状态路径 | PASS，退出码 0 | 用安装版 `js-yaml` 解析 patch，再调用安装版 Cordis loader 的 `interpolate({}, config)`，断言 stateFile 仍为 `.dsh-independent-coordinator/tasks.json` |

测试借用安装 DSH 的 node_modules Junction，并将 TMP/TEMP 定向到本目录下 `.test-tmp`。测试结束后清除 Junction 与 scratch；未安装公开副本到活动 profile，也未向真实成员派发业务输入。

测试输出摘要：

```text
PASS: v0.4.1 silent tests, errors-only default, compact events, RPC source matching, late/duplicate filtering, mixed human input, persisted consumption
PASS: v0.4 binding, name locks, idempotency, explicit create/continue, persistent acknowledgment, no retry after acknowledgment
PASS: original core smoke; member metadata migration/persistence; stable names; ownership isolation; shared command/tool; unloaded directory without wake; independent live/busy status; queued counts; short receipts; disposal
PASS: setup resolve failure stays retryable; committed prompt transport failure is reconciled without resubmission
PASS: completion/ack/reject hold dependencies; acceptance releases original task with structured handoff; acceptance-required wake exactly once
PASS: idempotency, unknown/foreign isolation, same-member chains and multiple ready siblings serialize per member, restart without resend, waiting recovery, test silence
PASS panel factory: collapsed/expanded aria linkage, completed/review distinction, waiting/handoff fields; not browser validation
PASS: installed Cordis loader preserves plain YAML stateFile
```

## 配置依据

安装版 `@deepseek-ai/cordis-plugin-loader` 实现中，`interpolate` 只对 `!!js` 表达式求值；普通字符串直接返回。DSH 的 Host plugin 文档使用 `insert`、`id`、`name`、`config` 结构，公开 patch 沿用该结构，并使用普通字符串。

插件 [index.js](index.js) 在 `apply` 中直接将 config.stateFile 传给 Node 同步文件 API；未调用 patch 目录拼接或会话工作目录解析。因此相对路径按宿主 `process.cwd()` 解析。不同启动目录、profile 或并发进程须由部署者使用独立且稳定的 stateFile；实现中没有跨进程文件锁。详细操作见 [README.md](README.md)。

## 历史实机验证（非本轮执行）

原 0.5 交付记录日期为 2026-12-13，记载了以下实机流程：上游完成后确认回执和 reject 均保持下游等待；accept 后按原任务编号放行；下游收到 accepted review 与 summary/checks；测试回执 suppressed；关闭再启用后任务与等待门禁保留；面板展示执行完成、验收通过及等待依赖。

以上属于历史交付记录转述，未在本轮重新执行。原始状态快照、桌面截图、面板导出、私有目录和真实会话编号均不随公开副本分发。此公开目录的安装激活、浏览器渲染、图标显示、重启恢复与其他 DSH 版本兼容性留待目标环境实测。

## 公开内容与发布状态

只复制运行入口、客户端、三份测试、两份 locale、图标、manifest、patch 和 README，并增加 changelog、本记录和 gitignore。运行代码、客户端、测试、locale 与图标保持源版本内容；manifest 补充公开文档文件清单及维护者指定的 MIT license/repository 元数据，patch 更换状态路径，README 增补使用说明。

`private: true` 保持；采用 [MIT LICENSE](LICENSE)（Copyright 2026 Ren），公开仓库为 https://github.com/my121666/dsh-independent-coordinator 。测试和历史记录不构成对其他版本的兼容承诺。
