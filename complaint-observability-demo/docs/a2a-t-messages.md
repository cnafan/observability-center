# Case 2 A2A-T 协作日志全文

> 跨地市集客专线 SLA 劣化投诉 · 端到端处置（投诉驱动）｜ 工单 WO-20261028-5829

## 1. 说明

- 本文按故事时序排列（序号与 `storyline.md` §5 的 17 条关键消息一一对应），行格式与协作日志区域（`src/storyline/overlays/LogTable.jsx`）一致：每行为「徽章 ｜ 时钟 ｜ 发送方 → 接收方 ｜ 摘要」，代码块为完整 Prompt 原文。
- 全文共 **17 条**：检索 2 条（非 A2A-T）+ A2A-T 15 条（Task-T 6 / Negotiation-T 2 / Authorization-T 2 / Notification-T 5）。
- #14、#16 为 传输投诉处理智能体 → WAIMO投诉处理智能体 的 Notification-T 转发：协作日志区无独立行（仅回放连线胶囊呈现），时钟标「—」，报文内容与被转发消息一致。
- 时钟为业务时间线定稿值（`src/storyline/cases.js` CLOCKS.c2），Prompt 原文取自 `src/i18n/zh.json` 的 `msg.c2.*` 键。

## 2. 消息索引

| # | 时刻 | 徽章 | 方向 | 摘要 |
|---|------|------|------|------|
| 1 | 10:31:18.526 | 检索 | WAIMO投诉处理智能体 → 注册中心 | 检索命中：传输投诉处理智能体 |
| 2 | 10:32:11.158 | Task-T请求 | WAIMO投诉处理智能体 → 传输投诉处理智能体 | 进行集客专线业务投诉场景网络侧故障诊断，达成诊断目标，电路编号：广汕VC-8526。故障现象：专线质差。 |
| 3 | 10:34:49.053 | 检索 | 传输投诉处理智能体 → 注册中心 | 检索命中：粤东SPN网络智能、粤西SPN网络智能 |
| 4 | 10:35:52.211 | Task-T请求 | 传输投诉处理智能体 → 粤东SPN网络智能 | 对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。接入端口名称：P10004-D01-1-1-ETH.353 |
| 5 | 10:36:02.737 | Task-T请求 | 传输投诉处理智能体 → 粤西SPN网络智能 | 对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。接入端口名称：P10003-C01-1-1-ETH |
| 6 | 10:37:58.526 | Negotiation-T请求 | 粤西SPN网络智能 → 传输投诉处理智能体 | 接入端口名称不唯一，该端口下存在多个业务接入口，请提供具体的子接口ID或VLAN ID以确认唯一的业务 |
| 7 | 10:38:51.158 | Negotiation-T响应 | 传输投诉处理智能体 → 粤西SPN网络智能 | 接入端口名称：P10003-C01-1-1-ETH (cvlan=409) |
| 8 | 10:40:28.663 | Task-T响应 | 粤东SPN网络智能 → 传输投诉处理智能体 | 诊断结果未发现业务质差 |
| 9 | 10:41:32.127 | Task-T响应 | 粤西SPN网络智能 → 传输投诉处理智能体 | 检测到链路存在光路隐患，建议下发调优 |
| 10 | 10:43:55.054 | Task-T响应 | 传输投诉处理智能体 → WAIMO投诉处理智能体 | 跨城故障协同诊断汇总结果：粤西SPN网络智能端口收光弱光，发光正常，原因是光纤整体损耗大。 |
| 11 | 10:45:06.518 | Authorization-T请求 | 传输投诉处理智能体 → 粤西SPN网络智能 | 新增动网操作授权 |
| 12 | 10:46:17.982 | Authorization-T响应 | 粤西SPN网络智能 → 传输投诉处理智能体 | 授权操作执行结果：成功 |
| 13 | 10:50:05.417 | Notification-T通知 | 粤西SPN网络智能 → 传输投诉处理智能体 | 抢通方案上报 |
| 14 | — | Notification-T通知 | 传输投诉处理智能体 → WAIMO投诉处理智能体 | 抢通方案上报（转发 #13） |
| 15 | 10:52:14.548 | Notification-T通知 | 粤西SPN网络智能 → 传输投诉处理智能体 | 业务抢通执行成功 |
| 16 | — | Notification-T通知 | 传输投诉处理智能体 → WAIMO投诉处理智能体 | 抢通结果上报（转发 #15） |
| 17 | 10:54:41.684 | Notification-T通知 | 传输投诉处理智能体 → WAIMO投诉处理智能体 | 专线业务已经完成抢通修复，经过验证业务的SLA已经恢复正常。 |

## 3. 消息明细

### 1 ｜ 检索 ｜ 10:31:18.526 ｜ WAIMO投诉处理智能体 → 注册中心（非 A2A-T）

摘要：检索命中：传输投诉处理智能体

```text
## 检索请求
agent.skill = 专线投诉诊断

## 检索结果
1. 传输投诉处理智能体（传输工作台）
   - 技能：任务规划 / 并行调度 / 综合研判
```

### 2 ｜ Task-T请求 ｜ 10:32:11.158 ｜ WAIMO投诉处理智能体 → 传输投诉处理智能体

摘要：进行集客专线业务投诉场景网络侧故障诊断，达成诊断目标，电路编号：广汕VC-8526。故障现象：专线质差。

```text
{
    "message": {
        "messageId": "f8351758-852f-4ab5-8073-02e18291bbd1",
        "contextId": "12b5525f-1adf-4389-866f-bf0e7bc4c1d4",
        "role": "ROLE_USER",
        "parts": [
            {
                "text": "发起专线投诉诊断",
                "metadata": { }
            }
        ],
        "metadata": {
            "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
## 任务类型(Task Type)
集客专线业务投诉诊断
## 任务描述(Task Description)
基于<任务对象>、<任务上下文> 进行集客专线业务投诉场景网络侧故障根因诊断, 达成<任务目标>中定义的投诉诊断目标，按照<预期输出>中定义的结构返回任务处理结果。
## 任务目标(Task Target)
基于用户的投诉上下文信息，对网络侧故障进行根因诊断，返回故障根因、修复建议等诊断结果信息。
## 任务对象(Task Object)
电路编号：广汕VC-8526。产品编号：30122075634。A端接入端口：P10003-C01-1-1-ETH。
Z端接入端口：P10004-D01-1-1-ETH.353。
## 任务上下文(Task Context)
故障发生时间：2026-10-28 10:20:08。故障现象：专线质差。投诉工单编号：WO-20261028-5829。投诉所在城市：广州。
## 预期输出(Expected Output)
要求投诉诊断任务的结果包含如下信息：1. 诊断结果；参数的取值范围包括：成功、失败；(必选)2. 诊断结果详细信息； (必选)3. 修复建议； (可选)4. 故障根因列表，每个故障根因包含故障根因名称、详细描述、修复建议、故障根因点位置等信息； (可选)",
            "templateUri": "Task-T/network-layer/complaint-diagnosis/v1"
        },
        "extensions": [
            "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1"
        ]
    },
    "metadata": { }
}
```

### 3 ｜ 检索 ｜ 10:34:49.053 ｜ 传输投诉处理智能体 → 注册中心（非 A2A-T）

摘要：检索命中：粤东SPN网络智能、粤西SPN网络智能

```text
## 检索请求
agent.skill = 专线故障定位·抢通

## 检索结果
1. 粤东SPN网络智能（专线故障定位·抢通）
2. 粤西SPN网络智能（专线故障定位·抢通）
```

### 4 ｜ Task-T请求 ｜ 10:35:52.211 ｜ 传输投诉处理智能体 → 粤东SPN网络智能

摘要：对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。接入端口名称：P10004-D01-1-1-ETH.353

```text
POST https://OMCIP:8080/a2a/json/message:stream
Content-Type: application/json
Authorization: Bearer token
A2A-Extensions: https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1
A2A-Version: 1.0
{
  "message": {
    "messageId": "9ed8fe06-b0ff-4327-934a-d784ef3df350",
    "role": "ROLE_USER",
    "parts": [
      {
        "text": "创建专线业务投诉诊断任务"
      }
    ],
    "metadata": {
      "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
## 任务类型(Task Type)
传输专线业务投诉诊断

## 任务描述(Task Description)
基于<任务对象>、<任务上下文> 进行投诉场景的网络侧故障根因诊断, 达成<任务目标>中定义的投诉诊断目标，按照<预期输出>中定义的结构返回任务处理结果。

## 任务目标(Task Target)
对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。

## 任务对象(Task Object)
接入端口名称：P10004-D01-1-1-ETH.353

## 任务上下文(Task Context)
投诉分类：专线质差；问题发生时间：2026-10-28T10:20:08；OSS侧事件流水号：WO-20261028-5829；投诉详情：专线质差，本智能体负责片区为粤东，片区内告警：告警区域GD-NMS
",
      "templateUri": "Task-T/private-line-complaint/v1"
    }
  }
}
```

### 5 ｜ Task-T请求 ｜ 10:36:02.737 ｜ 传输投诉处理智能体 → 粤西SPN网络智能

摘要：对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。接入端口名称：P10003-C01-1-1-ETH

```text
POST https://OMCIP:8080/a2a/json/message:stream
Content-Type: application/json
Authorization: Bearer token
A2A-Extensions: https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1
A2A-Version: 1.0
{
  "message": {
    "messageId": "9ed8fe06-b0ff-4327-934a-d784ef3df350",
    "role": "ROLE_USER",
    "parts": [
      {
        "text": "创建专线业务投诉诊断任务"
      }
    ],
    "metadata": {
      "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
## 任务类型(Task Type)
传输专线业务投诉诊断

## 任务描述(Task Description)
基于<任务对象>、<任务上下文> 进行投诉场景的网络侧故障根因诊断, 达成<任务目标>中定义的投诉诊断目标，按照<预期输出>中定义的结构返回任务处理结果。

## 任务目标(Task Target)
对网络侧故障进行诊断，返回故障根因和修复建议等诊断结果信息。

      ## 任务对象(Task Object)
      接入端口名称：P10003-C01-1-1-ETH

      ## 任务上下文(Task Context)
      投诉分类：专线质差；问题发生时间：2026-10-28T10:20:08；OSS侧事件流水号：WO-20261028-5829；投诉详情：专线质差，本智能体负责片区为粤西，片区内告警：告警区域GX-NMS
      ",
      "templateUri": "Task-T/private-line-complaint/v1"
    }
  }
}
```

### 6 ｜ Negotiation-T请求 ｜ 10:37:58.526 ｜ 粤西SPN网络智能 → 传输投诉处理智能体

摘要：接入端口名称不唯一，该端口下存在多个业务接入口，请提供具体的子接口ID或VLAN ID以确认唯一的业务

```text
{
    "message": {
        "messageId": "1b96a84a-185e-46eb-95b7-058d84202f94",
        "contextId": "8dbc62ee-b78a-4e61-8f7e-a7b9addd78d2",
        "role": "ROLE_AGENT",
        "parts": [
            {
                "text": "存在信息缺失，请补充信息",
                "metadata": { }
            }
        ],
        "metadata": {
            "templateUri": "Negotiation-T/information-negotiation/propose/v1",
            "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Negotiation-T/v1": "## 信息协商请根据<所需信息项>补充相关内容## 所需信息项1. 接入端口名称不唯一，该端口下存在多个业务接入口，请提供具体的子接口ID或VLAN ID以确认唯一的业务，示例："网元名-端口名(cvlan=xx)"",
            "negotiationContext": {
                "id": "f0da5eb4-f1c2-4262-9662-cbb520e3b063",
                "performative": "PROPOSE",
                "round": 1,
                "maxRounds": 5
            }
        }
    }
}
```

### 7 ｜ Negotiation-T响应 ｜ 10:38:51.158 ｜ 传输投诉处理智能体 → 粤西SPN网络智能

摘要：接入端口名称：P10003-C01-1-1-ETH (cvlan=409)

```text
{
    "message": {
        "taskId": "1b96a84a-185e-46eb-95b7-058d84202f94",
        "role": "ROLE_USER",
        "parts": [
            {
                "text": "已补充信息"
            }
        ],
        "metadata": {
            "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Negotiation-T": "
## 信息协商结果内容
接入端口名称：P10003-C01-1-1-ETH (cvlan=409)"
        },
        "messageId": "58f6b98d-2a94-45f7-9e57-5b91dbaffdd1",
        "contextId": "8dbc62ee-b78a-4e61-8f7e-a7b9addd78d2"
    }
}
```

### 8 ｜ Task-T响应 ｜ 10:40:28.663 ｜ 粤东SPN网络智能 → 传输投诉处理智能体

摘要：诊断结果未发现业务质差

```text
data: {"artifactUpdate": {"taskId": "ade60a03-0a34-4810-ab1f-be4be81d530b","contextId": "524ae43b-1200-46f0-bf55-dfb866be1815","artifact": {"artifactId": "ebbb7cad-f911-4bba-85b6-c90f64950bee","name": "private-line-service-complain-diagnosis","parts": [{"text": "业务投诉诊断任务诊断结果消息","metadata": {}}],"metadata": {"https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
1. 诊断结果：成功
2. 诊断结果详情：未诊断到业务质差，请人工接管
3. 修复建议：未诊断到业务质差，请人工接管"}},"metadata": {}}}
```

### 9 ｜ Task-T响应 ｜ 10:41:32.127 ｜ 粤西SPN网络智能 → 传输投诉处理智能体

摘要：检测到链路存在光路隐患，建议下发调优

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "6c815664-beaf-46f3-a0f9-8b845c8f9029",
        "artifact": {
            "artifactId": "391db225-734c-4436-a0b0-0fb6196a9061",
            "parts": [
                {
                    "text": "专线业务投诉诊断任务诊断结果消息"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
1. 诊断结果：成功
2. 诊断结果详情：网元NE-2002的端口1-3(PORT-3)到网元NE-2001_NE-2003-的端口1-3(PORT-3)链路存在光路隐患。当前业务流在保护隧道，保护隧道存在光路隐患，建议进行调优操作。
隐患位置及隐患详情如下：
NE-2002 收光方向0.226km处存在纤损
NE-2001_NE-2003-收光方向 0.309km处存在纤损
3. 修复建议：确认思维链结果后下发调优，检查告警是否清除。
4. 故障根因列表：
   - 故障根因名称：光路隐患，详细描述：网元NE-2002的端口1-3(PORT-3)到网元NE-2001的端口1-3(PORT-3)链路存在光路隐患。当前业务流在保护隧道，保护隧道存在光路隐患，建议进行调优操作。
隐患位置及隐患详情如下：
NE-2002收光方向0.226km处存在纤损
NE-2001收光方向0.309km处存在纤损
，修复建议：确认思维链结果后下发调优，检查告警是否清除。，故障根因点位置：链路6813dd4e-e850-4fc3-ac38-3254628f3812，故障对象标识：6813dd4e-e850-4fc3-ac38-3254628f3812，故障对象类型：LINK
"            }
        }
    }
}
```

### 10 ｜ Task-T响应 ｜ 10:43:55.054 ｜ 传输投诉处理智能体 → WAIMO投诉处理智能体

摘要：跨城故障协同诊断汇总结果：粤西SPN网络智能端口收光弱光，发光正常，原因是光纤整体损耗大。

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "6c815664-beaf-46f3-a0f9-8b845c8f9029",
        "artifact": {
            "artifactId": "391db225-734c-4436-a0b0-0fb6196a9061",
            "parts": [
                {
                    "text": "专线业务投诉诊断任务诊断结果消息"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Task-T/v1": "
1. 诊断结果：成功
2. 诊断结果详情：跨城故障协同诊断汇总结果：粤西SPN网络智能端口收光弱光，发光正常，原因是光纤整体损耗大；粤东SPN网络智能未发现故障。
3. 修复建议：确认思维链结果后下发隧道调优，检查告警是否清除。
4. 故障根因列表：
   - 故障根因名称：光路隐患，详细描述：网元NE-2002的端口1-3(PORT-3)到网元NE-2001的端口1-3(PORT-3)链路存在光路隐患。当前业务流在保护隧道，保护隧道存在光路隐患，建议进行调优操作。
隐患位置及隐患详情如下：
NE-2002收光方向0.226km处存在纤损
NE-2001收光方向0.309km处存在纤损
，修复建议：确认思维链结果后下发调优，检查告警是否清除。，故障根因点位置：链路6813dd4e-e850-4fc3-ac38-3254628f3812，故障对象标识：6813dd4e-e850-4fc3-ac38-3254628f3812，故障对象类型：LINK
"            }
        }
    }
}
```

### 11 ｜ Authorization-T请求 ｜ 10:45:06.518 ｜ 传输投诉处理智能体 → 粤西SPN网络智能

摘要：新增动网操作授权

```text
{
    "message": {
        "messageId": "d4fd4e9d-5300-434b-9dbf-988608004047",
        "role": "ROLE_USER",
        "parts": [
            {
                "text": "新增动网操作授权"
            }
        ],
        "metadata": {
            "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Authorization-T/v1": "
## 授权策略的操作类型
新增授权策略

## 授权策略的操作描述
请根据<授权策略的操作类型>和<动网操作的授权策略列表>完成相应的授权操作，按照<预期输出>中定义的结构返回授权策略的操作执行结果。<预期输出>表示预期返回内容。

## 动网操作的授权策略列表
  - 动网操作的授权策略1
    - 动网操作的业务场景：业务投诉诊断
    - 动网操作的处置类型：业务抢通
    - 动网操作名称：隧道调优
    - 有效期：2026-10-28T12:00:00Z ~ 2030-10-28T12:00:00Z

## 预期输出
1. 授权操作执行结果，取值范围：成功、失败、部分成功；
2. 授权操作执行成功时，返回执行成功的<动网操作的授权策略列表>；
3. 授权操作执行失败或部分成功时，返回失败列表，包含授权策略和失败原因；
",
            "templateUri": "Authorization-T/authorization-policy-management/v1"
        }
    }
}
```

### 12 ｜ Authorization-T响应 ｜ 10:46:17.982 ｜ 粤西SPN网络智能 → 传输投诉处理智能体

摘要：授权操作执行结果：成功

```text
data: {
    "artifactUpdate": {
        "taskId": "f4cdc410-350f-4801-b2d9-66c2c58123f1",
        "contextId": "d77ae60a-91c7-447c-992e-dc03d058b634",
        "artifact": [
            {
                "parts": [
                    {
                        "text": "动网操作授权结果"
                    }
                ],
                "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Authorization-T/v1": "
## 授权操作执行结果
    授权操作执行结果：成功

## 动网操作的授权策略列表
  - 动网操作的授权策略1
      - 动网操作的授权策略标识：495c2341-5868-45e3-9305-38a2a300f88e
      - 动网操作的业务场景：业务投诉诊断
      - 动网操作的处置类型：业务抢通
      - 动网操作名称：隧道调优
      - 有效期：2026-10-28T12:00:00Z ~ 2030-10-28T12:00:00Z
      - 创建时间：2026-10-28T12:00:00Z
      - 最后修改时间：2026-10-28T12:00:00Z
"
            }
        ]
    }
}
```

### 13 ｜ Notification-T通知 ｜ 10:50:05.417 ｜ 粤西SPN网络智能 → 传输投诉处理智能体

摘要：抢通方案上报

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "3d78aa87-100b-44be-9c50-1e5c23f7e5bd",
        "artifact": {
            "artifactId": "1e722480-b4d0-4672-8f97-7b3502dc8811",
            "parts": [
                {
                    "text": "业务抢通事件"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Notification-T/v1": "
### 业务抢通事件
1. 业务抢通方案执行状态：未启动
2. 投诉诊断任务流水号；331d37d4-81e9-4f9e-892b-698df62cc4ea
3. OSS侧事件流水号；WO-20261028-5829
4. 接入端口名称；P10003-C01-1-1-ETH.409
5. 是否已授权OMC自动抢通；是
6. 业务抢通方案名称；隧道调优
7. 业务抢通方案详情；
    场景: PROTECT_PATH_FAULT; 抢通方案已就绪，已自动下发执行
    调优前：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)-NE-2002_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-14(TO-NE-2002)，宿网元:NE-2002，宿端口：1-7(PORT-7)，时延：28ms
          - 链路1：NE-2002_1-3(PORT-3)-NE-2001_1-3(PORT-3)，源网元:NE-2002，源端口：1-3(PORT-3)，宿网元:NE-2001，宿端口：1-3(PORT-3)，时延：28ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2001_1-3(PORT-3)-NE-2002_1-3(PORT-3)，源网元:NE-2001，源端口：1-3(PORT-3)，宿网元:NE-2002，宿端口：1-3(PORT-3)，时延：28ms
          - 链路1：NE-2002_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)，源网元:NE-2002，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-14(TO-NE-2002)，时延：28ms
    调优后：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)-NE-2001_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-13(TO-NE-2001)，宿网元:NE-2001，宿端口：1-7(PORT-7)，时延：5ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2001_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)，源网元:NE-2001，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-13(TO-NE-2001)，时延：5ms
" }
        }
    }
}
```

### 14 ｜ Notification-T通知 ｜ — ｜ 传输投诉处理智能体 → WAIMO投诉处理智能体（转发）

摘要：抢通方案上报

转发 #13（粤西SPN网络智能 → 传输投诉处理智能体）的报文，内容一致；数据源中无独立报文，回放连线胶囊文案为「抢通方案上报」。

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "3d78aa87-100b-44be-9c50-1e5c23f7e5bd",
        "artifact": {
            "artifactId": "1e722480-b4d0-4672-8f97-7b3502dc8811",
            "parts": [
                {
                    "text": "业务抢通事件"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Notification-T/v1": "
### 业务抢通事件
1. 业务抢通方案执行状态：未启动
2. 投诉诊断任务流水号；331d37d4-81e9-4f9e-892b-698df62cc4ea
3. OSS侧事件流水号；WO-20261028-5829
4. 接入端口名称；P10003-C01-1-1-ETH.409
5. 是否已授权OMC自动抢通；是
6. 业务抢通方案名称；隧道调优
7. 业务抢通方案详情；
    场景: PROTECT_PATH_FAULT; 抢通方案已就绪，已自动下发执行
    调优前：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)-NE-2002_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-14(TO-NE-2002)，宿网元:NE-2002，宿端口：1-7(PORT-7)，时延：28ms
          - 链路1：NE-2002_1-3(PORT-3)-NE-2001_1-3(PORT-3)，源网元:NE-2002，源端口：1-3(PORT-3)，宿网元:NE-2001，宿端口：1-3(PORT-3)，时延：28ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2001_1-3(PORT-3)-NE-2002_1-3(PORT-3)，源网元:NE-2001，源端口：1-3(PORT-3)，宿网元:NE-2002，宿端口：1-3(PORT-3)，时延：28ms
          - 链路1：NE-2002_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)，源网元:NE-2002，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-14(TO-NE-2002)，时延：28ms
    调优后：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)-NE-2001_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-13(TO-NE-2001)，宿网元:NE-2001，宿端口：1-7(PORT-7)，时延：5ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2001_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)，源网元:NE-2001，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-13(TO-NE-2001)，时延：5ms
" }
        }
    }
}
```

### 15 ｜ Notification-T通知 ｜ 10:52:14.548 ｜ 粤西SPN网络智能 → 传输投诉处理智能体

摘要：业务抢通执行成功

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "3d78aa87-100b-44be-9c50-1e5c23f7e5bd",
        "artifact": {
            "artifactId": "5002d217-4f7d-43bd-b405-2bb609626cfb",
            "parts": [
                {
                    "text": "业务抢通事件"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Notification-T/v1": "
### 业务抢通事件
1. 业务抢通方案执行状态：已结束
2. 投诉诊断任务流水号；331d37d4-81e9-4f9e-892b-698df62cc4ea
3. OSS侧事件流水号；WO-20261028-5829
4. 接入端口名称；P10003-C01-1-1-ETH.409
5. 是否已授权OMC自动抢通；是
6. 业务抢通方案名称；隧道调优
7. 业务抢通方案详情；
    场景: PROTECT_PATH_FAULT; 调优下发: 成功
    调优前：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)-NE-2002_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-14(TO-NE-2002)，宿网元:NE-2002，宿端口：1-7(PORT-7)，时延：28ms
          - 链路1：NE-2002_1-3(PORT-3)-NE-2001_1-3(PORT-3)，源网元:NE-2002，源端口：1-3(PORT-3)，宿网元:NE-2001，宿端口：1-3(PORT-3)，时延：28ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2001_1-3(PORT-3)-NE-2002_1-3(PORT-3)，源网元:NE-2001，源端口：1-3(PORT-3)，宿网元:NE-2002，宿端口：1-3(PORT-3)，时延：28ms
          - 链路1：NE-2002_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)，源网元:NE-2002，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-14(TO-NE-2002)，时延：28ms
    调优后：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)-NE-2001_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-13(TO-NE-2001)，宿网元:NE-2001，宿端口：1-7(PORT-7)，时延：5ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2001_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)，源网元:NE-2001，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-13(TO-NE-2001)，时延：5ms
8. 业务抢通方案执行结束时间；2026-10-28T10:47:05.000000000Z
9. 业务抢通方案执行结果：成功
" }
        }
    }
}
```

### 16 ｜ Notification-T通知 ｜ — ｜ 传输投诉处理智能体 → WAIMO投诉处理智能体（转发）

摘要：抢通结果上报

转发 #15（粤西SPN网络智能 → 传输投诉处理智能体）的报文，内容一致；数据源中无独立报文，回放连线胶囊文案为「抢通结果上报」。

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "3d78aa87-100b-44be-9c50-1e5c23f7e5bd",
        "artifact": {
            "artifactId": "5002d217-4f7d-43bd-b405-2bb609626cfb",
            "parts": [
                {
                    "text": "业务抢通事件"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Notification-T/v1": "
### 业务抢通事件
1. 业务抢通方案执行状态：已结束
2. 投诉诊断任务流水号；331d37d4-81e9-4f9e-892b-698df62cc4ea
3. OSS侧事件流水号；WO-20261028-5829
4. 接入端口名称；P10003-C01-1-1-ETH.409
5. 是否已授权OMC自动抢通；是
6. 业务抢通方案名称；隧道调优
7. 业务抢通方案详情；
    场景: PROTECT_PATH_FAULT; 调优下发: 成功
    调优前：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)-NE-2002_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-14(TO-NE-2002)，宿网元:NE-2002，宿端口：1-7(PORT-7)，时延：28ms
          - 链路1：NE-2002_1-3(PORT-3)-NE-2001_1-3(PORT-3)，源网元:NE-2002，源端口：1-3(PORT-3)，宿网元:NE-2001，宿端口：1-3(PORT-3)，时延：28ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2001_1-3(PORT-3)-NE-2002_1-3(PORT-3)，源网元:NE-2001，源端口：1-3(PORT-3)，宿网元:NE-2002，宿端口：1-3(PORT-3)，时延：28ms
          - 链路1：NE-2002_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)，源网元:NE-2002，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-14(TO-NE-2002)，时延：28ms
    调优后：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)-NE-2001_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-13(TO-NE-2001)，宿网元:NE-2001，宿端口：1-7(PORT-7)，时延：5ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2001_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)，源网元:NE-2001，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-13(TO-NE-2001)，时延：5ms
8. 业务抢通方案执行结束时间；2026-10-28T10:47:05.000000000Z
9. 业务抢通方案执行结果：成功
" }
        }
    }
}
```

### 17 ｜ Notification-T通知 ｜ 10:54:41.684 ｜ 传输投诉处理智能体 → WAIMO投诉处理智能体

摘要：专线业务已经完成抢通修复，经过验证业务的SLA已经恢复正常。

```text
data: {
    "artifactUpdate": {
        "taskId": "331d37d4-81e9-4f9e-892b-698df62cc4ea",
        "contextId": "3d78aa87-100b-44be-9c50-1e5c23f7e5bd",
        "artifact": {
            "artifactId": "5002d217-4f7d-43bd-b405-2bb609626cfb",
            "parts": [
                {
                    "text": "业务抢通事件"
                }
            ],
            "metadata": { "https://projects.tmforum.org/a2aproject/telecommunication/extensions/Notification-T/v1": "
### 业务抢通事件
1. 业务抢通方案执行状态：已结束
2. 投诉诊断任务流水号；331d37d4-81e9-4f9e-892b-698df62cc4ea
3. OSS侧事件流水号；WO-20261028-5829
4. 接入端口名称；P10003-C01-1-1-ETH.409
5. 是否已授权OMC自动抢通；是
6. 业务抢通方案名称；隧道调优
7. 业务抢通方案详情；
    场景: PROTECT_PATH_FAULT; 调优下发: 成功
    调优前：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)-NE-2002_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-14(TO-NE-2002)，宿网元:NE-2002，宿端口：1-7(PORT-7)，时延：28ms
          - 链路1：NE-2002_1-3(PORT-3)-NE-2001_1-3(PORT-3)，源网元:NE-2002，源端口：1-3(PORT-3)，宿网元:NE-2001，宿端口：1-3(PORT-3)，时延：28ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：down，时延：28ms，丢包率：0.9%
       - 隧道路由列表：
          - 链路0：NE-2001_1-3(PORT-3)-NE-2002_1-3(PORT-3)，源网元:NE-2001，源端口：1-3(PORT-3)，宿网元:NE-2002，宿端口：1-3(PORT-3)，时延：28ms
          - 链路1：NE-2002_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-14(TO-NE-2002)，源网元:NE-2002，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-14(TO-NE-2002)，时延：28ms
    调优后：
    - 隧道1：NE-2001_NE-2003-_20260922 Tunnel2，源网元:NE-2003-，宿网元:NE-2001，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)-NE-2001_1-7(PORT-7)，源网元:NE-2003-，源端口：2-CPE-03 ETH-13(TO-NE-2001)，宿网元:NE-2001，宿端口：1-7(PORT-7)，时延：5ms
    - 隧道2：NE-2001_NE-2003-_20260922 Tunnel12，源网元:NE-2001，宿网元:NE-2003-，主备类型：protect，状态：up，时延：5ms，丢包率：0.01%
       - 隧道路由列表：
          - 链路0：NE-2001_1-7(PORT-7)-NE-2003-_2-CPE-03 ETH-13(TO-NE-2001)，源网元:NE-2001，源端口：1-7(PORT-7)，宿网元:NE-2003-，宿端口：2-CPE-03 ETH-13(TO-NE-2001)，时延：5ms
8. 业务抢通方案执行结束时间；2026-10-28T10:47:05.000000000Z
9. 业务抢通方案执行结果：成功
" }
        }
    }
}
```

## 4. 口径说明

- 协作日志区实际呈现 13 行 A2A-T（`src/storyline/case-data.js` CASE_EVENTS.c2）；#14、#16 两条转发不在日志区，本文依据 `storyline.md` 交互⑭/⑯ 与回放连线胶囊（`src/storyline/cases.js` flowMsgs：`msg.planReport` / `msg.resultReport`）补录，代码未改动。
- Negotiation-T 响应（#7）补齐 cvlan=409 后，粤西SPN网络智能直接继续根因定位并回传 #9，不存在重发的诊断任务。

---

*数据来源：`src/storyline/case-data.js`（日志行定义 CASE_EVENTS.c2）、`src/storyline/cases.js`（时钟 CLOCKS.c2 / 连线消息 flowMsgs）、`src/i18n/zh.json`（徽章 `badge.*`、节点名 `agent.*`、摘要 `sum.c2.*`、报文 `msg.c2.*`）。*
