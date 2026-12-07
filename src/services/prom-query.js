/**
 * 已定稿指标（docs/指标展示定稿.md §1/§2）取数层 —— 经查询服务（Observability Workflow
 * Query Service）的 metrics 接口整页共享 run 级快照（一次 getMetrics 拉全量、按序列名
 * 索引，见 loadRunSnapshot），浏览器不再直查 Prometheus。注意：任一指标查询失败会让
 * 快照整体失败，整页指标卡共享同一错误态。
 *
 * demo 每 run 启动新 JVM：Prometheus 原始累计值 = 本 run 值（_sum = 本 run 总耗时，
 * _count = 本 run 观测数），序列首样本即终值（累计在首个 60s 导出周期内完成）→
 * 禁用 rate / increase / histogram_quantile（结果恒为 0 或空，已实测）。
 * metric 无 run_id 标签，跨 run 隔离靠服务端按 run 推导的查询窗口
 * （_metric_window 的 run 窗口分支：startedAt-15s ~ startedAt+duration+30s）。
 */

import { t } from '../i18n/index.js';

/** Prometheus 指标保留期；超期显示「指标已过期」降级提示，不算查询失败。 */
export const METRIC_RETENTION_MS = 48 * 60 * 60 * 1000;

const WF_DURATION_BASE = 'gen_ai_agent_a2at_workflow_duration_milliseconds';

/**
 * Run 级指标快照：一次 getMetrics（不带 metric 过滤）拉回服务端全部指标序列并按
 * 序列名索引，18 张定稿卡共享 —— 每卡一请求（~23 个 HTTP 并发）收敛为整页 1 个；
 * 快照带 TTL 缓存（run 数据不可变，60s 仅防进行中 run 追加样本），页签来回切换 /
 * 重选同一 run 直接命中（0 请求）。失败不缓存，下次挂载即重试。
 * windowMin: 0 覆盖 obs-api 默认注入的 5 分钟固定窗 → 服务端 _metric_window 走
 * run 窗口分支（startedAt-15s ~ startedAt+duration+30s）；step 沿用 obs-api 默认 15s。
 */
const SNAPSHOT_TTL_MS = 60_000;
const snapshotCache = new Map(); // runId → { promise, ts }

function loadRunSnapshot(client, runId) {
    const hit = snapshotCache.get(runId);
    if (hit && Date.now() - hit.ts < SNAPSHOT_TTL_MS) return hit.promise;
    if (snapshotCache.size > 20) snapshotCache.clear();
    const entry = { promise: null, ts: Date.now() };
    entry.promise = client.getMetrics(runId, { windowMin: 0 })
        .then((res) => {
            if (res?.error) throw new Error(res.error?.message || t('rs.query.unavailable'));
            const byMetric = new Map();
            for (const signal of res?.signals || []) {
                if (signal?.metric && !byMetric.has(signal.metric)) byMetric.set(signal.metric, signal.series || []);
            }
            return byMetric;
        })
        .catch((e) => {
            snapshotCache.delete(runId);
            throw e;
        });
    snapshotCache.set(runId, entry);
    return entry.promise;
}

/**
 * 单指标取数：从 run 快照按序列名取（快照整页共享，见 loadRunSnapshot）。
 * 成功返回该序列（Prom range 序列，与逐指标直查时同形，聚合层零改动；
 * 空序列 = 指标存在但无采样，返回 []）；数据源不可用 / 未返回该指标抛 Error，
 * 调用方显示错误态，不静默清零。
 */
export async function fetchSeries(client, runId, metricName) {
    const byMetric = await loadRunSnapshot(client, runId);
    const series = byMetric.get(metricName);
    if (!series) throw new Error(t('rs.query.missing', { name: metricName }));
    return series;
}

const labelKeyOf = (metric) => JSON.stringify(
    Object.entries(metric || {}).filter(([k]) => k !== '__name__').sort(([a], [b]) => a.localeCompare(b)),
);

/** query_range 序列 → values 数组最后一个 [ts, value] 的数值（字符串转数值，空序列/非有限值 null）。 */
const lastValue = (series) => {
    const v = series?.values;
    if (!Array.isArray(v) || !v.length) return null;
    const n = Number(v[v.length - 1][1]);
    // 非有限值（NaN/Infinity，如脏样本、x/0）按缺失处理，避免毒化整卡图表。
    return Number.isFinite(n) ? n : null;
};

/** 固定服务顺序（与四服务配色一致、跨 run 稳定，两卡类目对齐便于对照）；未知服务按名称排后。 */
const SERVICE_ORDER = ['complaint-waimo', 'complaint-transport', 'complaint-west', 'complaint-east'];
const byServiceOrder = (a, b) => {
    const oa = SERVICE_ORDER.indexOf(a.service);
    const ob = SERVICE_ORDER.indexOf(b.service);
    return (oa < 0 ? SERVICE_ORDER.length : oa) - (ob < 0 ? SERVICE_ORDER.length : ob)
        || a.service.localeCompare(b.service);
};

/**
 * workflow.duration 定稿数据（§2）：柱值 = _sum / _count（两条序列 label 一致，按标签对齐逐序列相除），
 * _sum/_count 同窗口各自查原始值；_bucket 不查（观测数 ≤2，分布无统计意义）。
 * @returns [{ service, workflowType, status, count, sum, avg }]，固定服务顺序；空序列跳过。
 */
export async function fetchWorkflowDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${WF_DURATION_BASE}_sum`),
        fetchSeries(client, runId, `${WF_DURATION_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const rows = [];
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        rows.push({
            service: r.metric?.service_name || '(unknown)',
            workflowType: r.metric?.gen_ai_agent_a2at_workflow_type || '',
            status: r.metric?.gen_ai_agent_a2at_workflow_status || '',
            count,
            sum,
            avg: sum / count,
        });
    }
    return rows.sort(byServiceOrder);
}

/**
 * workflow.count 定稿数据（§3 修正块：count 类统一堆叠口径）：counter 单值——每 run 新 JVM，
 * 窗口末值 = 本 run 执行次数；x 类目 = service（聚合），按 status 拆分计
 * （completed 段 service 色 + failed 段红色堆叠，单 status 退化整柱一色），workflow_type 随行返回供 tooltip。
 * @returns [{ service, total, workflowTypes: [type…], statuses: [{ status, count }] }]，固定服务顺序。
 */
export async function fetchWorkflowCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_workflow_count_total');
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const service = m.service_name || '(unknown)';
        const g = groups.get(service) || { service, total: 0, workflowTypes: [], statuses: [] };
        g.total += count;
        const type = m.gen_ai_agent_a2at_workflow_type || '';
        if (type && !g.workflowTypes.includes(type)) g.workflowTypes.push(type);
        const status = m.gen_ai_agent_a2at_workflow_status || '(unknown)';
        g.statuses.push({ status, count });
        groups.set(service, g);
    }
    return [...groups.values()].sort(byServiceOrder);
}

const STEP_DURATION_BASE = 'gen_ai_agent_a2at_step_duration_milliseconds';

/** 类目固定顺序排序器：在清单内的按序，未知类目按 key 排后（跨 run 对比稳定）。 */
const byCategoryOrder = (order, keyOf) => (a, b) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    const ia = order.indexOf(ka);
    const ib = order.indexOf(kb);
    return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib) || ka.localeCompare(kb);
};

/** step 类目固定顺序（定稿 §4：WAIMO → Transport(waimo) → Transport(transport) → Selected OMC → West-GD）。 */
const STEP_CATEGORY_ORDER = [
    'WAIMO Complaint Agent|complaint-waimo',
    'Transport Complaint Agent|complaint-waimo',
    'Transport Complaint Agent|complaint-transport',
    'Selected OMC Agent|complaint-transport',
    'West-GD NETSpirit|complaint-transport',
];
const byStepCategoryOrder = byCategoryOrder(STEP_CATEGORY_ORDER, (r) => `${r.agent}|${r.service}`);

/** substep / inference 族类目固定顺序（定稿 §16-§19：WAIMO → Transport → West-GD → East-GD；agent↔service 一一对应）。 */
const SUBSTEP_CATEGORY_ORDER = [
    'WAIMO Complaint Agent|complaint-waimo',
    'Transport Complaint Agent|complaint-transport',
    'West-GD NETSpirit|complaint-west',
    'East-GD NETSpirit|complaint-east',
];
const bySubstepCategoryOrder = byCategoryOrder(SUBSTEP_CATEGORY_ORDER, (r) => `${r.agent}|${r.service}`);

/**
 * step.duration 定稿数据（§4）：柱值 = _sum / _count，x 类目 = (agent, service) 组合。
 * metric 无步骤名 label（SDK 缺口）；同 (agent, service) 出现多 status 序列时合并
 * （count、sum 相加后求均，statuses 保留各 status 计数供 tooltip）；run 内序列数随 case 变化，缺序列不补位。
 * @returns [{ agent, service, count, sum, avg, statuses: [{ status, count, sum }] }]，类目固定顺序。
 */
export async function fetchStepDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${STEP_DURATION_BASE}_sum`),
        fetchSeries(client, runId, `${STEP_DURATION_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const groups = new Map();
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        const m = r.metric || {};
        const agent = m.gen_ai_agent_name || '(unknown)';
        const service = m.service_name || '(unknown)';
        const status = m.gen_ai_agent_a2at_workflow_step_status || '(unknown)';
        const g = groups.get(`${agent}|${service}`) || { agent, service, count: 0, sum: 0, statuses: [] };
        g.count += count;
        g.sum += sum;
        g.statuses.push({ status, count, sum });
        groups.set(`${agent}|${service}`, g);
    }
    return [...groups.values()]
        .map((g) => ({ ...g, avg: g.count > 0 ? g.sum / g.count : 0 }))
        .sort(byStepCategoryOrder);
}

/**
 * step.count 定稿数据（§5）：counter 单值——每 run 新 JVM，窗口末值 = 本 run 步骤执行次数。
 * x 类目与固定顺序、多 status 合并规则与 §4 step.duration 完全一致（两卡类目对齐）。
 * @returns [{ agent, service, count, statuses: [{ status, count }] }]，类目固定顺序。
 */
export async function fetchStepCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_step_count_total');
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const agent = m.gen_ai_agent_name || '(unknown)';
        const service = m.service_name || '(unknown)';
        const status = m.gen_ai_agent_a2at_workflow_step_status || '(unknown)';
        const g = groups.get(`${agent}|${service}`) || { agent, service, count: 0, statuses: [] };
        g.count += count;
        g.statuses.push({ status, count });
        groups.set(`${agent}|${service}`, g);
    }
    return [...groups.values()].sort(byStepCategoryOrder);
}

const CLIENT_OP_BASE = 'gen_ai_client_operation_duration_seconds';
const STREAMING_BASE = 'gen_ai_agent_a2a_streaming_duration_seconds';

/** A2A 操作类目固定顺序（定稿 §6/§9：client.operation 与 a2a.streaming 两卡共用，类目一致便于交叉对账）。 */
const CLIENT_OP_CATEGORY_ORDER = [
    'SendMessage|complaint-transport',
    'SendMessage|complaint-waimo',
    'SendMessage|complaint-west',
    'SendStreamingMessage|complaint-waimo',
];
const byClientOpCategoryOrder = byCategoryOrder(CLIENT_OP_CATEGORY_ORDER, (r) => `${r.operation}|${r.service}`);

/**
 * client.operation.duration 定稿数据（§6）：柱值 = _sum / _count（秒，metric 原单位不换算）。
 * label 维度 = service_name × operation_name（gen_ai_system 恒为 a2a），无 status 维度、无合并问题；
 * 本指标族无独立 count counter，count 仅随行返回供 tooltip。
 * @returns [{ operation, service, count, sum, avg }]，类目固定顺序；空序列跳过。
 */
export async function fetchClientOperationDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${CLIENT_OP_BASE}_sum`),
        fetchSeries(client, runId, `${CLIENT_OP_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const rows = [];
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        rows.push({
            operation: r.metric?.gen_ai_agent_a2a_operation_name || '(unknown)',
            service: r.metric?.service_name || '(unknown)',
            count,
            sum,
            avg: sum / count,
        });
    }
    return rows.sort(byClientOpCategoryOrder);
}

/**
 * a2a.streaming.duration 定稿数据（§9）：柱值 = _sum / _count（秒，metric 原单位不换算）。
 * label 维度 = service_name × operation_name（gen_ai_system 恒为 a2a），无 status 维度、无合并问题；
 * success run 恒 1 条序列（count=1，柱值即本次流式调用时长），denied / diagnosis-failed run 无序列不渲染。
 * 与 §6 client.operation.duration 的 SendStreamingMessage 柱同源同值（同一调用的两个视角，交叉对账）。
 * @returns [{ operation, service, count, sum, avg }]，A2A 操作类目固定顺序；空序列跳过。
 */
export async function fetchStreamingDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${STREAMING_BASE}_sum`),
        fetchSeries(client, runId, `${STREAMING_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const rows = [];
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        rows.push({
            operation: r.metric?.gen_ai_agent_a2a_operation_name || '(unknown)',
            service: r.metric?.service_name || '(unknown)',
            count,
            sum,
            avg: sum / count,
        });
    }
    return rows.sort(byClientOpCategoryOrder);
}

const TASK_DURATION_BASE = 'gen_ai_agent_a2at_task_duration_milliseconds';

/**
 * task 类目排序：(service 固定顺序 → task_type → task_object)。
 * task_object 每 run 变化，无法预置固定清单，取确定性字典序保证跨 run 稳定、两卡对齐。
 */
const byTaskCategoryOrder = (a, b) => {
    const oa = SERVICE_ORDER.indexOf(a.service);
    const ob = SERVICE_ORDER.indexOf(b.service);
    return (oa < 0 ? SERVICE_ORDER.length : oa) - (ob < 0 ? SERVICE_ORDER.length : ob)
        || a.type.localeCompare(b.type)
        || a.object.localeCompare(b.object);
};

/**
 * task.duration 定稿数据（§7）：柱值 = _sum / _count，**无聚合**逐序列相除
 * （每序列 count=1，柱值即单任务耗时；denied run 抢通任务无序列，不渲染）。
 * x 类目 = (task_type, service_name, task_object) 三元原始值；
 * (type, service, object) 唯一标识任务，无多 status 合并问题，status 仅随行返回供 tooltip。
 * @returns [{ type, service, object, status, count, sum, avg }]
 */
export async function fetchTaskDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${TASK_DURATION_BASE}_sum`),
        fetchSeries(client, runId, `${TASK_DURATION_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const rows = [];
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        rows.push({
            type: r.metric?.gen_ai_agent_a2at_task_type || '(unknown)',
            service: r.metric?.service_name || '(unknown)',
            object: r.metric?.gen_ai_agent_a2at_task_object || '(unknown)',
            status: r.metric?.gen_ai_agent_a2at_task_status || '',
            count,
            sum,
            avg: sum / count,
        });
    }
    return rows.sort(byTaskCategoryOrder);
}

/**
 * task.count 定稿数据（§8）：counter 单值——每 run 新 JVM，窗口末值 = 本 run 任务执行次数。
 * 与 §7 task.duration 序列同构（同 label 维度、同排序），两卡类目对齐；status 仅随行返回供 tooltip。
 * @returns [{ type, service, object, status, count }]
 */
export async function fetchTaskCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_task_count_total');
    const rows = [];
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        rows.push({
            type: r.metric?.gen_ai_agent_a2at_task_type || '(unknown)',
            service: r.metric?.service_name || '(unknown)',
            object: r.metric?.gen_ai_agent_a2at_task_object || '(unknown)',
            status: r.metric?.gen_ai_agent_a2at_task_status || '',
            count,
        });
    }
    return rows.sort(byTaskCategoryOrder);
}

/**
 * negotiation.rounds 定稿数据（§10 修订版）：非时间指标，**柱值 = _sum 原始值**（直读总量，不做 sum/count 相除）。
 * 只查 _sum 一条 PromQL；x 类目 = (negotiation_id, service_name) 原始值，**每次协商一根柱**
 * （指标语义为"单次协商的轮数分布"，id 是该观测的归属标识，合并求和会破坏指标定义；
 * 同 run 多次协商（同 result）时自然出现多柱）；
 * negotiation_result → tooltip（同 status 待遇）。
 * @returns [{ service, result, negotiationId, rounds }]，service 固定顺序 → negotiation_id。
 */
export async function fetchNegotiationRounds(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_negotiation_rounds_sum');
    const rows = [];
    for (const r of series) {
        const rounds = lastValue(r);
        if (rounds == null) continue;
        rows.push({
            service: r.metric?.service_name || '(unknown)',
            result: r.metric?.gen_ai_agent_a2at_negotiation_result || '(unknown)',
            negotiationId: r.metric?.gen_ai_agent_a2at_negotiation_id || '',
            rounds,
        });
    }
    return rows.sort((a, b) => byServiceOrder(a, b) || a.negotiationId.localeCompare(b.negotiationId));
}

/**
 * negotiation.count 定稿数据（§11 修正块）：x 类目 = (service) 聚合（count 类统一堆叠口径）。
 * counter 无 negotiation_id label（仅 rounds 直方图携带），同 result 多次协商在同一条序列上累计；
 * 按 service 聚合出总次数与各 result 计数，供"accepted 段 + rejected 红色段"堆叠与 tooltip。
 * @returns [{ service, total, results: [{ result, count }] }]，service 固定顺序。
 */
export async function fetchNegotiationCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_negotiation_count_total');
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const service = m.service_name || '(unknown)';
        const result = m.gen_ai_agent_a2at_negotiation_result || '(unknown)';
        const g = groups.get(service) || { service, total: 0, results: [] };
        g.total += count;
        g.results.push({ result, count });
        groups.set(service, g);
    }
    return [...groups.values()].sort(byServiceOrder);
}

/**
 * notification.count 定稿数据（§12）：x 类目 = (notification_topic, service_name) 聚合。
 * counter 无高基数 label，同 (topic, service, result) 的多次发送在同一条序列上累计；
 * result 二值 sent/failed，按 (topic, service) 聚合出总次数与 sent/failed 分计，
 * 供"failed 段红色柱底 + sent 段 service 色"堆叠与 tooltip（demo 固定故事线通知恒成功，failed 为前向兼容路径）。
 * @returns [{ topic, service, total, sent, failed }]，service 固定顺序 → topic。
 */
export async function fetchNotificationCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_notification_count_total');
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const topic = m.gen_ai_agent_a2at_notification_topic || '(unknown)';
        const service = m.service_name || '(unknown)';
        const result = m.gen_ai_agent_a2at_notification_result || '';
        const g = groups.get(`${topic}|${service}`) || { topic, service, total: 0, sent: 0, failed: 0 };
        g.total += count;
        if (result === 'failed') g.failed += count;
        else g.sent += count;
        groups.set(`${topic}|${service}`, g);
    }
    return [...groups.values()].sort((a, b) => byServiceOrder(a, b) || a.topic.localeCompare(b.topic));
}

const AUTH_PREAUTH_COUNT = 'gen_ai_agent_a2at_authorization_preauthorize_count_total';
const AUTH_EXECUTE_COUNT = 'gen_ai_agent_a2at_authorization_execute_count_total';
const AUTH_PREAUTH_DURATION_BASE = 'gen_ai_agent_a2at_authorization_preauthorize_duration_milliseconds';

/** authorization 类目排序：(service 固定顺序 → policy.operation.type)，§13/§14/§15 三卡类目对齐。 */
const byAuthorizationCategoryOrder = (a, b) =>
    byServiceOrder(a, b) || a.operationType.localeCompare(b.operationType);

/**
 * authorization count 定稿数据（§13/§14）：x 类目 = (policy.operation.type, service) 聚合
 * （除 result 外全部维度），result 三值 allowed/denied/error 拆分计供堆叠（denied/error 失败段红色）
 * 与 tooltip。授权指标由 complaint-west 记录（OMC Agent 执行授权技能）。
 * @returns [{ operationType, service, total, results: [{ result, count }] }]
 */
async function fetchAuthorizationCountBy(client, runId, counter) {
    const series = await fetchSeries(client, runId, counter);
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const operationType = m.gen_ai_agent_a2at_authorization_policy_operation_type || '(unknown)';
        const service = m.service_name || '(unknown)';
        const result = m.gen_ai_agent_a2at_authorization_result || '(unknown)';
        const g = groups.get(`${operationType}|${service}`) || { operationType, service, total: 0, results: [] };
        g.total += count;
        g.results.push({ result, count });
        groups.set(`${operationType}|${service}`, g);
    }
    return [...groups.values()].sort(byAuthorizationCategoryOrder);
}

/**
 * authorization.preauthorize.count 定稿数据（§13）：柱高 = 总预授权次数，红/总即预授权通过率。
 * denied run = 同柱整柱红（1 次 denied）；diagnosis-failed run 授权未发生 → 无序列，走降级。
 */
export const fetchAuthorizationPreauthorizeCount = (client, runId) =>
    fetchAuthorizationCountBy(client, runId, AUTH_PREAUTH_COUNT);

/**
 * authorization.execute.count 定稿数据（§14）：与 §13 同 label 维度。
 * denied run 授权拒绝后不执行 → 本卡无序列（与 §13 红柱对照即"预授权被拒、执行未发生"）；
 * diagnosis-failed run 同样无序列。本指标族无 duration 配对。
 */
export const fetchAuthorizationExecuteCount = (client, runId) =>
    fetchAuthorizationCountBy(client, runId, AUTH_EXECUTE_COUNT);

/**
 * authorization.preauthorize.duration 定稿数据（§15）：柱值 = _sum / _count 逐序列相除
 * （count=1，柱值即该次授权耗时）；x 类目与 §13 count 卡对齐（同族 duration/count 配对）。
 * result → tooltip（不堆叠不着色：授权拒绝也记录耗时）；同类目多 result 不处理
 * （demo 每 run 恰好 1 次授权、无重试）。
 * @returns [{ operationType, service, result, count, sum, avg }]，与 §13 类目对齐排序。
 */
export async function fetchAuthorizationPreauthorizeDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${AUTH_PREAUTH_DURATION_BASE}_sum`),
        fetchSeries(client, runId, `${AUTH_PREAUTH_DURATION_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const rows = [];
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        rows.push({
            operationType: r.metric?.gen_ai_agent_a2at_authorization_policy_operation_type || '(unknown)',
            service: r.metric?.service_name || '(unknown)',
            result: r.metric?.gen_ai_agent_a2at_authorization_result || '',
            count,
            sum,
            avg: sum / count,
        });
    }
    return rows.sort(byAuthorizationCategoryOrder);
}

const SUBSTEP_DURATION_BASE = 'gen_ai_agent_a2at_substep_duration_milliseconds';

/**
 * substep.duration 定稿数据（§16）：柱值 = _sum / _count，x 类目 = (agent, service)。
 * substep 由执行方记录，agent 与 service 一一对应 → success run 每 (agent, service) 恰一条序列；
 * 同 (agent, service) 多 status 序列时合并（同 §4 规则：count、sum 相加求均，statuses 保留分计）。
 * metric 无子步骤名 label（SDK 缺口同 §4），明细看 trace 的 substep.<name> span。
 * @returns [{ agent, service, count, sum, avg, statuses: [{ status, count, sum }] }]
 */
export async function fetchSubstepDuration(client, runId) {
    const [sums, counts] = await Promise.all([
        fetchSeries(client, runId, `${SUBSTEP_DURATION_BASE}_sum`),
        fetchSeries(client, runId, `${SUBSTEP_DURATION_BASE}_count`),
    ]);
    const sumByKey = new Map(sums.map((r) => [labelKeyOf(r.metric), lastValue(r)]));
    const groups = new Map();
    for (const r of counts) {
        const count = lastValue(r);
        const sum = sumByKey.get(labelKeyOf(r.metric));
        if (!count || sum == null) continue;
        const m = r.metric || {};
        const agent = m.gen_ai_agent_name || '(unknown)';
        const service = m.service_name || '(unknown)';
        const status = m.gen_ai_agent_a2at_substep_status || '(unknown)';
        const g = groups.get(`${agent}|${service}`) || { agent, service, count: 0, sum: 0, statuses: [] };
        g.count += count;
        g.sum += sum;
        g.statuses.push({ status, count, sum });
        groups.set(`${agent}|${service}`, g);
    }
    return [...groups.values()]
        .map((g) => ({ ...g, avg: g.count > 0 ? g.sum / g.count : 0 }))
        .sort(bySubstepCategoryOrder);
}

/**
 * substep.count 定稿数据（§17）：counter 单值，x 类目与 §16 对齐。
 * statuses 保留分计供"failed 段红底 + success 段 service 色"堆叠（denied run 红段真实渲染）。
 * @returns [{ agent, service, count, statuses: [{ status, count }] }]
 */
export async function fetchSubstepCount(client, runId) {
    const series = await fetchSeries(client, runId, 'gen_ai_agent_a2at_substep_count_total');
    const groups = new Map();
    for (const r of series) {
        const count = lastValue(r);
        if (!count) continue;
        const m = r.metric || {};
        const agent = m.gen_ai_agent_name || '(unknown)';
        const service = m.service_name || '(unknown)';
        const status = m.gen_ai_agent_a2at_substep_status || '(unknown)';
        const g = groups.get(`${agent}|${service}`) || { agent, service, count: 0, statuses: [] };
        g.count += count;
        g.statuses.push({ status, count });
        groups.set(`${agent}|${service}`, g);
    }
    return [...groups.values()].sort(bySubstepCategoryOrder);
}

/** inference usage 的候选区分维度 label（除 agent/service 恒定类目与 job/__name__ 冗余外）。 */
const INFERENCE_DIM_CANDIDATES_EXCLUDED = ['__name__', 'job', 'service_name', 'gen_ai_agent_name'];

/**
 * inference usage tokens 定稿数据（§18/§19）：counter 原始值直读（JVM 私有 = 本 run 消耗）。
 * **动态区分维度规则**：逐 label 检查全部返回序列的取值集合，>1 个值的 label 才进类目
 * （categoryDims，供卡上追加标签行）；恒定 label 只进 tooltip（dims 放全部维度完整原始值）。
 * demo 四维度全恒定（chat / demo.mock / demo-static-model / text）→ 类目退化为 (agent, service)，
 * 与 §16/§17 substep 卡对齐；生产数据下自动展开，零 demo 定制。
 * @param direction 'input' | 'output'
 * @returns [{ agent, service, tokens, categoryDims: [{ label, value }], dims: {...五维度+service 完整值} }]
 */
export async function fetchInferenceTokens(client, runId, direction) {
    const series = await fetchSeries(client, runId, `gen_ai_client_inference_usage_${direction}_tokens_total`);
    const valuesByLabel = new Map();
    for (const r of series) {
        for (const [k, v] of Object.entries(r.metric || {})) {
            if (INFERENCE_DIM_CANDIDATES_EXCLUDED.includes(k)) continue;
            if (!valuesByLabel.has(k)) valuesByLabel.set(k, new Set());
            valuesByLabel.get(k).add(String(v));
        }
    }
    const dimLabels = [...valuesByLabel.entries()].filter(([, vs]) => vs.size > 1).map(([k]) => k).sort();
    const rows = [];
    for (const r of series) {
        const tokens = lastValue(r);
        if (!tokens) continue;
        const m = r.metric || {};
        rows.push({
            agent: m.gen_ai_agent_name || '(unknown)',
            service: m.service_name || '(unknown)',
            tokens,
            categoryDims: dimLabels.map((l) => ({ label: l, value: String(m[l] ?? '') })),
            dims: {
                agent: m.gen_ai_agent_name || '',
                operation: m.gen_ai_operation_name || '',
                provider: m.gen_ai_provider_name || '',
                requestModel: m.gen_ai_request_model || '',
                tokenModality: m.gen_ai_token_modality || '',
                service: m.service_name || '',
            },
        });
    }
    return rows.sort((a, b) => bySubstepCategoryOrder(a, b)
        || a.categoryDims.map((d) => d.value).join('|').localeCompare(b.categoryDims.map((d) => d.value).join('|')));
}
