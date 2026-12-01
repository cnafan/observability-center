# 异步诊断与流式抢通改造

## 目标

四进程运行 WAIMO、Transport、West 和 East。诊断任务使用 A2A `SendMessage` 下发，Transport 返回任务已接收后继续执行诊断；诊断完成后通过预先配置的 WAIMO webhook 推送诊断结果。预订阅属于 Demo 工作流之外的环境前置条件，不在 PSOP 或 trace 中伪造注册步骤。

WAIMO 收到诊断结果并决定继续后，使用 `SendStreamingMessage` 下发抢通任务；Transport 在同一条实际 SSE 响应中依次产生抢通方案和执行结果事件，流结束代表任务完成或失败。不能通过重复发送独立 `SendMessage` 或只改 Span 名模拟 SSE。流结束 Span 本身表示终止；抢通结果应先作为实际流事件传输，再由流的终止记录 `SendStreamingMessage-end`，避免把结束信号当作业务载荷。

## 改造前差距

- WAIMO PSOP 的“投诉诊断处置”一次性等待 Transport 完整工作流结束；Transport PSOP 包含诊断、授权、抢通和结果上报。需要拆分任务阶段，并让 WAIMO 在 webhook 到达后再驱动抢通和报结。
- `HttpMockAgentServer` 当前只接收 `/message:send`，Agent Card 的 streaming 和 pushNotifications 均为 false，推送发送器为空实现。
- `SocketA2AJavaClientRuntime` 当前使用同步 `RestTransport.sendMessage` 并将 HTTP 响应整体读完；需要支持 SDK 流式接口和逐事件消费。
- `LocalTaskWorkflowEngineClient` 当前通过独立 `SendMessage` 把四项通知发给 WAIMO；根因通知应改为实际 webhook，抢通方案及结果改为抢通任务 SSE 上的真实事件。
- webhook 需要一个启动时预置的可配置接收地址，并由 WAIMO 接收、校验任务关联和处理幂等；诊断任务需要以稳定 task ID 关联回调，不应将回调当作新任务的 `SendMessage`。

## 目标执行顺序

1. 在进程启动配置中提供已存在的 webhook 地址；不产生预订阅业务步骤。
2. WAIMO 下发诊断 `SendMessage`；Transport 返回已接收的任务，后台诊断，随后向 webhook 发送诊断结果，并在实际发送处记录 `SendPushNotification`（CLIENT）。WAIMO webhook 接收成功后推进工作流。
3. WAIMO 下发抢通 `SendStreamingMessage`；Transport 依次执行授权、方案生成、抢通、验证，通过真实 SSE 输出方案和结果事件并终止流；双方分别记录流调用及事件信号。
4. WAIMO 基于诊断回调和流中终态决定报结或人工修复；失败、超时、重复回调及断流应明确处理，不能误报成功。

## 验收

- 四进程从日志和网络记录证明诊断发送、任务接受、后台完成、真实 webhook POST 和 WAIMO 接收的因果关系；诊断结果不得经独立 `SendMessage` 上报。
- 抢通任务的 `/message:stream` 使用实际 SSE，方案和结果为两个可区分的真实事件，出现流结束；不得通过额外 `SendMessage` 上报这两项结果。
- 按 SDK 白名单及 Span Link 语义核验 `SendPushNotification`、`SendStreamingMessage`、`SendStreamingMessage-event`、`SendStreamingMessage-end`，检查双方真实产生的信号及跨异步边界关联。
- 验证成功、诊断失败、授权拒绝、webhook 失败、流中断；历史数据与本次运行通过 run ID、任务 ID 和时间窗口区分。
- 记录模拟业务结果及回调地址来自配置；不用虚构 token、无实际流量的 Span 或伪装同步执行为异步。
