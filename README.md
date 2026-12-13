# 独立六席协作 · 0.5.0

面向 DSH 的 Host + Web 插件：向持久的独立根会话派工、续派、收集回执，并在上游验收后放行依赖任务。当前版本 **0.5.0**；兼容性仅在 **DSH 0.2.2-rc.3** 核对，其他版本待验证。

代码采用 [MIT License](LICENSE)，Copyright (c) 2026 Ren。仓库地址：https://github.com/my121666/dsh-independent-coordinator 。`private: true` 保留以防止误发 npm；不影响 GitHub 公开托管。

## 安装与状态文件

1. 将此目录下载或克隆到自己的固定目录；包名仍为 `@local/dsh-independent-coordinator`，`private: true` 保持不变。
2. 先阅读并调整 [cordis.patch.yml](cordis.patch.yml)。默认配置 `stateFile: '.dsh-independent-coordinator/tasks.json'` 是普通 YAML 字符串，无需 `!!js`、环境变量插值或机器专属盘符。
3. 通过 DSH 的插件管理器安装本地目录。工具调用示例（`BUNDLE_DIR` 替换为本机绝对目录，使用正斜杠）：

   ```js
   plugin_manager({action:'install_bundle',target:'file:BUNDLE_DIR'})
   ```

   也可在终端执行安装文档支持的命令，将 `PROFILE` 和路径替换为本机值：

   ```text
   dsh plugin --profile PROFILE add file:/absolute/path/to/dsh-independent-coordinator-public
   ```

4. 核对管理结果中的 application、失败诊断或重启提示；回到对应 profile 后检查工具和输入框下的“独立成员”面板。此公开副本本轮未安装到运行 profile。

**路径语义：** 插件把 stateFile 原样传给 Node `mkdirSync/readFileSync/writeFileSync/renameSync`，因此相对路径基准是 **DSH 宿主进程的 `process.cwd()`**，不是插件目录、patch 文件目录或某个会话 cwd。启动方式不同可能改变该基准。请固定宿主启动 cwd，或在自己的本地配置中改为绝对路径；每个 profile/部署使用独立文件。状态目录自动创建。`config.cwd` 仅是新建根会话目录的后备值，不改变状态文件基准。

同一 stateFile 同时只允许一个插件实例/宿主进程写入；文件原子替换不等于跨进程锁。停用旧插件后再启用新插件。保持运行状态文件和 `.tmp` 文件在公开仓库之外，状态会保存任务 prompt、结果、会话绑定和交接信息。此仓库不含状态快照、桌面证据或真实会话编号。

DSH 提供 Host 依赖 `@deepseek-ai/dsh-tools`；Web 端 React、slot、remote、locale 和会话 UI 由 DSH 注入。此目录不是可独立启动的 Web 应用，也没有需要执行的构建脚本。安装由 DSH 管理依赖，不要求在此运行 `npm install`。

## 依赖与验收闭环

`independent_plan` 给已有成员登记计划任务，dependsOn 填同一总控已有任务编号。任务先持久化为 waiting；所有上游验收通过且成员空闲后，沿用原任务编号派发。只引用已存在任务，使新增依赖保持有向无环。成员串行执行，等待任务不占执行席位。

```js
independent_plan({member:'window-02',prompt:'基于上游交接完成后续工作',dependsOn:['UPSTREAM_TASK_ID'],idempotencyKey:'project-step-2'})
independent_review({action:'accept',taskId:'UPSTREAM_TASK_ID',summary:'交接结论',artifacts:['产物路径'],checks:['验证通过的证据']})
independent_review({action:'reject',taskId:'TASK_ID',summary:'具体待解决问题'})
```

accept 要求执行 completed、非空 summary 和 checks；验收信息存为结构化交接。下游输入包含依赖任务的交接信息。reject 保持依赖阻塞；修复任务使用新任务编号，或在证据补齐后重新验收原回执。确认回执 acknowledge 只管理通知，不释放依赖。

默认 errors 模式下，成功上游若仍有 waiting 下游，会投递 acceptance-required 精简事件，提醒总控验收；test 和 silent 继续静默。恢复核对历史执行，不盲目重发不确定输入。面板展示等待任务、交接与验收，并在运行状态变化时更新快照；仍保留手动刷新。


调度独立、持久的 DSH 根会话。保留现有成员 sessionId 和创建归属；不建立 subagent parent 关系。六席 window-01 至 window-06 优先显示，其他历史成员仍保留。

## 派单

```js
// 新建：名称已绑定时返回错误，不产生第二个窗口。
independent_task({action:'create',member:'new-member',prompt:'完成指定任务',idempotencyKey:'project-create-1'})
// 续接：按固定名称定位；可以额外给 sessionId 核对绑定。
independent_task({action:'continue',member:'window-01',prompt:'继续指定任务',idempotencyKey:'project-task-1'})
// 兼容接口：有同名绑定时续接；没有时新建。
independent_dispatch({member:'window-01',prompt:'继续指定任务',idempotencyKey:'project-task-2'})
independent_status({taskId:'TASK_ID'})
independent_task({action:'acknowledge',taskId:'TASK_ID'})
```

同一总控内，重复 idempotencyKey 和相同参数返回原任务；参数不同会报错。不同操作、成员、prompt、显式 sessionId、cwd 属于不同参数。失败回执也会保留：重试返回失败回执，确认需要再次执行时使用新键。任务编号由插件生成。新建和续接均有并发锁；历史重名需要明确 sessionId，显式 continue 还会核对名称。兼容接口允许已有 sessionId 加任务标签，成员目录保持创建时的固定名称。

新建 cwd 默认继承总控当前目录，续接保留原根会话目录。新根继承当前模型选择，不复制总控对话。所有成员共享宿主文件系统，派单时应分开写入范围。

## 回执

created 表示登记/等待认领，running 表示输入已认领；completed、interrupted、blocked、error、dispatch-failed、unknown 等沿用 DSH 回合原因。以 status、endReason、result 和成员日志共同核对结果，completed 不代表总控验收。

acknowledgedAt 单独记录总控确认回执时间（独立于 review 验收），不覆盖执行状态。重复确认保持第一次时间；执行中任务和其他总控的回执禁止确认。确认回执后停止通知重试。notified/delivered 只代表已进入总控队列。消费前按持久化 notificationRequestId 和总控身份重新核对，已确认、已消费和静默回执从该步骤移除；其他用户输入保留。consumedAt 在 user/message 提交后记录，预处理取消时仍可重试。通知请求有固定 requestId；插件不承诺跨崩溃的恰好一次消费。

读取状态不会因普通未通知回执而主动排入新通知；投递失败的回执在查询时重试，确认回执后跳过。恢复核对已派发任务的执行历史，不重新发送不确定输入；尚未派发的 waiting 任务在满足依赖与席位条件后继续放行。成员日志是执行事实来源；插件状态文件保存绑定、请求身份和验收元数据。状态文件损坏时停止加载，不覆盖原文件。

通知参数：purpose 为 task（默认）或 test；test 始终静默，包括执行错误。notificationMode 为 errors（默认）、always、silent。普通任务完成后只更新回执；errors 在非 completed 结束时通知，成功但存在 waiting 下游需要验收时额外提醒一次；always 每次结束均通知，silent 全部只存回执。静默回执标记 notificationStatus=suppressed；结果仍可在面板或 independent_status 中读取。

```js
independent_task({action:'continue',member:'window-01',prompt:'只回复 TEST_OK',purpose:'test',idempotencyKey:'test-unique-key'})
```

自动通知只含来源、taskId、成员名和状态，不含业务 prompt、完整结果、内部令牌或整条 JSON。当前 Host 的 prompt 通道仍存为 user/message，因此正文明确标记程序事件；不伪造新的消息角色。旧版已入队通知只要请求身份仍在状态库中，同样适用消费核对。已经展示的历史气泡保留。

## 当前界面

输入框下的独立成员面板按需展开；显示运行状态、任务状态、任务编号、最近结果和验收状态。任务快照在展开和运行标记变化时更新，也可手动刷新；仅验收元数据变化时请点刷新任务。运行标记订阅 DSH 状态。打开会话定位原 sessionId；不会创建新的 OS 窗口。成功读取过成员的客户端会在 sessionStorage 保存返回总控关联。

`/independent-members [sessionId]` 和 independent_members 共用后端目录。列表不会唤醒未加载的 Agent。未知队列长度返回 null。

## 测试与部署

开发测试使用 Node 24.9+（本轮 Node 24.22.0），并从已安装的 DSH 0.2.2-rc.3 借用 Host 依赖。测试前可临时建立 `node_modules` 目录链接，指向安装中实际包含 `@deepseek-ai/dsh-tools` 的 node_modules；不要复制生产依赖或提交该链接。PowerShell 示例（在本项目目录运行；先确认 node_modules 尚不存在）：

```powershell
$runtimeModules = 'DSH_NODE_MODULES_ABSOLUTE_PATH'
New-Item -ItemType Junction -Path node_modules -Target $runtimeModules
New-Item -ItemType Directory -Force .test-tmp | Out-Null
$oldTmp = $env:TMP
$oldTemp = $env:TEMP
try {
  $env:TMP = Join-Path $PWD '.test-tmp'
  $env:TEMP = $env:TMP
  npm test
  if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
} finally {
  $env:TMP = $oldTmp
  $env:TEMP = $oldTemp
  # 仅移除本次建立的 Junction 本身，保留它指向的宿主依赖。
  cmd /c rmdir node_modules
  Remove-Item .test-tmp -Recurse -Force
}
```

运行 `npm test` 依次执行 smoke-test.mjs、lifecycle-test.mjs、panel-test.mjs，验证绑定、幂等、并发、验收、恢复、归属隔离、资源清理及面板工厂的 ARIA/字段展示。测试使用临时状态和模拟 Host，不派发实际业务任务；面板工厂测试不等同于浏览器实测。client.js 为可直接加载的浏览器工厂，无编译步骤。

当前包名为 @local/dsh-independent-coordinator，与旧 @local/dsh-independent-team 分离。停用旧插件后安装新包，沿用原状态文件，避免同时启动两个写入者。回滚时先停用新插件，再启用旧插件。旧版忽略新元数据，但旧版省略 sessionId 会新建根会话，回滚后继续派单必须显式传 sessionId。备份文件仅作灾难恢复；正常回滚保留最新状态，避免丢弃新增任务。
