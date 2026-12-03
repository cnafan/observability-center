# Case 2 故事线与协议覆盖

## 报文内容和故事原文的关系

本 Demo 的 A2A 请求来自运行时生成的真实 `Message`；Span 的 `request` 与接收侧 `message` 日志使用同一份经脱敏的 JSON，包含 `message`、`messageId`、`contextId`、`role`、`parts`、协议扩展和 APL 元数据。`demo.*` 内部运行字段从观测报文副本中移除，原始网络请求与任务关联信息不因此改变。`response` 对实际 A2A 响应和流事件使用 SDK 序列化后的 JSON；业务执行器内部结果仍使用摘要，不能当作原始网络报文。

故事文件是业务和格式参考，Demo 并未逐字重放所有消息。例如 #2 使用当前 A2A-T SDK 的 `Task-T/network-layer/private-line-complaint/v1` 模板，故事文件写的是 `Task-T/network-layer/complaint-diagnosis/v1`；#4/#5 在 Demo 中使用实际的 `SendMessage`，故事文件示例为流式请求；#10 为 webhook 状态更新，#13/#15 为本地 fixture。协商使用当前 SDK 生成的 `Negotiation-T/NL/v1` 载荷，包含协商 ID、轮次、状态和信息项，其格式与故事文件中的 APL 文本不完全相同。这些差异不应在观测层伪装成已在网络上传输的故事报文。

当前 SDK 对 A2A `request`、`response` 和 `message` 日志正文进行脱敏后最多保留 16384 个字符；更长数据仍可能被截断。其他字符串字段的 2048 字符限制不变。演示数据不应包含真实凭证或真实客户敏感信息。

本 Demo 依据 [Case 2 A2A-T 协作日志](a2a-t-messages.md)补充固定业务上下文和消息级观测属性。成功路径覆盖广州专线投诉 `WO-20261028-5829`、电路 `广汕VC-8526`、产品 `30122075634`。粤西端口在协商前为 `P10003-C01-1-1-ETH`，Transport 回复 `cvlan=409` 后用于诊断和抢通；粤东端口为 `P10004-D01-1-1-ETH.353`。

## 故事消息与 Demo 执行映射

| 故事消息 | Demo 执行与遥测表现 |
| --- | --- |
| #1、#3 Agent 检索 | Workflow 内的 Agent Card Search 使用确定性本地结果，不访问真实注册中心；日志标记 `story.message.transport=local-fixture`。 |
| #2 Task-T 请求 | WAIMO → Transport 的 A2A `SendMessage`。提示词、Task-T 属性和遥测携带工单、电路、产品、投诉类型及发生时间。 |
| #4、#5 Task-T 请求 | Transport 并行向粤东、粤西 OMC 发送诊断任务。粤西上下文明确指出端口下有多个业务接入口，等待 VLAN 协商。 |
| #6、#7 Negotiation-T | 粤西 OMC → Transport 的信息请求及 Transport 返回的 `cvlan=409; subinterface=GigabitEthernet0/0/1.409`，走实际 A2A `SendMessage` 请求和响应。两侧记录协商 ID、轮次、结果和消息索引。 |
| #8、#9 Task-T 响应 | 粤东返回未发现业务质差；粤西返回收光弱光、光纤整体损耗大及两处纤损距离，并建议执行隧道调优。响应文本进入消息日志，服务端和客户端 Span 记录对应故事索引。 |
| #10 根因汇总 | Transport 通过配置的诊断回调 URL发送终态 `TaskStatusUpdateEvent`，摘要放在事件 metadata 中，并以 `SendPushNotification` Span 记录。它与源日志中的 Task-T 响应语义对应，但 Demo 在线路上使用 webhook 状态更新。 |
| #11、#12 Authorization-T | 先检查是否已有隧道调优授权，再发起新增授权请求。授权策略结果包含固定策略 ID、业务场景、操作名称和有效期。 |
| #13、#15 OMC Notification-T 原始报告 | Demo 使用与故事内容一致的本地固定报告数据，分别记录为 `story.forwarded_message.index=13/15`、`story.forwarded_message.transport=local-fixture`。当前没有单独模拟 OMC 发起的网络推送。 |
| #14、#16 转发报告 | Transport 在恢复任务的实际 A2A 流上发送 `TaskArtifactUpdateEvent`，携带完整抢通方案或执行结果。Span 标记 `story.message.index=14/16`、`story.message.transport=a2a-stream`，并关联对应的本地原始报告索引。 |
| #17 验证结果回复 | Transport 经 A2A `SendMessage` 向 WAIMO 发送 Notification-T 内容，说明抢通完成且 SLA 恢复正常；WAIMO 返回闭环确认。 |

本地报告使用故事中的隧道调优前后状态和指标。抢通结果为保护隧道 `up`、时延 `5ms`、丢包率 `0.01%`。Transport 的诊断回调及 OMC/WAIMO 任务均以协议 task/context ID 关联；`workflow.task_id`、`run_id`、`business.work_order_id` 和 `business.circuit_id` 保留各自的含义。

## 可查询的观测数据

- A2A CLIENT/SERVER Span 记录 `story.message.index` 或 `story.response.index`、业务标识、`workflow.task_id`、运行 ID，以及协议提供的真实 `task_id`、`context_id`。协商 Span 还记录 negotiation ID、performative、轮次和结果。
- `agent.task` 和 `demo.task` 日志记录固定业务响应正文、业务标识、故事消息索引与处理状态。诊断摘要通过 webhook 回调日志关联 WAIMO 的工作流任务。
- 现有指标继续记录 Task-T 耗时和次数、A2A 调用耗时、授权结果、通知次数以及流式任务耗时。指标维度不包含高基数的工单号或 run ID，查询单次运行请使用 Trace/Log。
- `authorization-denied` 在授权请求处失败；`diagnosis-failed` 在粤西诊断处失败。失败工作流不会继续生成成功路径中的抢通报告。

Agent 检索、OMC 诊断、授权决策、隧道调优和 SLA 查询均使用 Demo 固定数据；A2A HTTP 调用、Webhook 回调和恢复流则由 Demo 中的真实传输代码执行。尤其 #13/#15 是报告内容的本地 fixture，#14/#16 才是当前 Demo 发出的 A2A 流事件。这里记录的是消息内容与传输路径的对应关系，不表示已连接生产 OMC、注册中心、授权平台或 SLA 系统。

上述实际 A2A 协商路径对应 `RoleMain` 四进程运行模式。单进程内存模式和嵌入式 HTTP harness 会直接使用 MockAgent 的固定结果；它们不一定产生与四进程模式相同的跨 Agent 协议交互。
