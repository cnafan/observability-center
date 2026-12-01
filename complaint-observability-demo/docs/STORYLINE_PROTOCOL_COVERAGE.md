# 协商、授权与通知故事线覆盖

本 Demo 采用 Case 2 的跨地市专线 SLA 劣化故事线：WAIMO 下发诊断，Transport 编排 A/Z 端 OMC 诊断；A 端发现缺少 VLAN/子接口信息后发起 Negotiation-T，Transport 提供 `cvlan=409` 后继续诊断。根因汇总后，Transport 依次执行授权校验和授权请求；授权成功后上报抢通方案、执行隧道调优、上报修复结果，并完成 SLA 验证。

## 协议与可观测信号

| 环节 | SDK 调用或传输 | Trace / Log | Metric |
| --- | --- | --- | --- |
| 诊断任务 | Task-T 提示生成 + A2A `SendMessage` | `extension.name=task-t`，任务、消息、上下文、角色、传输属性 | `task.duration`、`substep.duration` |
| 参数协商 | Negotiation-T 运行时创建协商 ID；West 通过 A2A `SendMessage` 向 Transport 请求信息并接收回复 | 实际的 West CLIENT → Transport SERVER `SendMessage`，包含 `negotiation-t` 和协商 ID；相关日志记录请求和接收结果 | `negotiation.rounds`（一问一答为一轮）、`negotiation.count` |
| 授权校验 | Authorization-T 提示生成 + A2A `SendMessage` | `extension.name=authorization-t`，`authorization.stage=preauthorize` | `authorization.preauthorize.count`、`authorization.preauthorize.duration` |
| 授权请求 | Authorization-T 提示生成 + A2A `SendMessage` | `extension.name=authorization-t`，`authorization.stage=execute` | `authorization.execute.count` |
| 根因、方案、结果和 SLA 通知 | Notification-T 提示生成；Transport 通过 A2A `SendMessage` 上报 WAIMO 并等待响应 | `extension.name=notification-t`、通知主题；不虚构推送 URL | `notification.count` |

成功路径会执行 Transport PSOP 的授权校验和授权请求。`authorization-denied` 场景在授权请求处失败；`diagnosis-failed` 在 West 诊断处失败。当前引擎遇到失败后终止，因此不会伪造失败结果上报或继续执行后续步骤。

协商在 West 处理诊断任务期间发生；固定的 CVLAN 回复和处理结果均为模拟业务数据。四 JVM 运行时，A2A HTTP 请求通过 W3C `traceparent` 传播上下文，协商及通知的客户端、服务端 Span 位于同一 Trace。一次请求及其响应构成一轮信息协商；当前不使用流式协议或真实模型。
