/**
 * 单次执行的业务指标，全部从该次执行的 Trace 聚合（依据《业务指标视图.md》）。
 *
 * 统计规则：
 * - A2A 协议操作由调用方（CLIENT）和接收方（SERVER）各记录一个 Span。以 A2A 协议 Span 为来源的
 *   计数、耗时和 token 求和只取 SERVER 一侧，避免重复计数；只有 CLIENT 一侧的操作按 CLIENT 统计。
 * - 流式 / 订阅调用的 -event、-end Span 是调用 Span 的子 Span，不算独立的调用，随调用归入所属步骤。
 * - 成败优先读取应用写入的终态属性；未写入终态的，以 Span 状态是否为 error 判定。
 * - 步骤、子步骤的 token 是该 Span 之下（含所有子 Span）按上述规则统计的 token 求和。
 */

const CALL_NAMES = new Set(['SendMessage', 'SendStreamingMessage', 'SubscribeToTask', 'SendPushNotification', 'GetExtendedAgentCard']);
const CLIENT_ONLY_NAMES = new Set(['GetExtendedAgentCard', 'SendPushNotification']);

const ATTR = {
    operation: 'gen_ai.agent.a2a.operation.name',
    extension: 'gen_ai.agent.a2at.extension.name',
    agent: 'gen_ai.agent.name',
    taskType: 'gen_ai.agent.a2at.task.type',
    taskStatus: 'gen_ai.agent.a2at.task.status',
    negotiationId: 'gen_ai.agent.a2at.negotiation.id',
    negotiationResult: 'gen_ai.agent.a2at.negotiation.result',
    negotiationRound: 'gen_ai.agent.a2at.negotiation.round',
    negotiationTotalRounds: 'gen_ai.agent.a2at.negotiation.total_rounds',
    notificationTopic: 'gen_ai.agent.a2at.notification.topic',
    notificationResult: 'gen_ai.agent.a2at.notification.result',
    authorizationStage: 'gen_ai.agent.a2at.authorization.stage',
    authorizationOperation: 'gen_ai.agent.a2at.authorization.policy.operation.type',
    authorizationResult: 'gen_ai.agent.a2at.authorization.result',
    inputTokens: 'gen_ai.usage.input_tokens',
    outputTokens: 'gen_ai.usage.output_tokens',
    provider: 'gen_ai.provider.name',
    model: 'gen_ai.response.model',
    stepName: 'gen_ai.agent.a2at.workflow.step.name',
    stepOwner: 'gen_ai.agent.a2at.workflow.step.owner_agent',
    stepStatus: 'gen_ai.agent.a2at.workflow.step.status',
    stepAutomated: 'gen_ai.agent.a2at.workflow.step.automated',
    substepName: 'gen_ai.agent.a2at.substep.name',
    substepStatus: 'gen_ai.agent.a2at.substep.status',
    substepAutomated: 'gen_ai.agent.a2at.substep.automated',
};

const STEP_PREFIX = /^(?:a2at\.)?step\./;
const SUBSTEP_PREFIX = /^(?:a2at\.)?substep\./;

const tagsOf = (span) => span.tags || {};
const parentIdOf = (span) => span.parentSpanId || span.parentSpanID || '';
const isStep = (span) => STEP_PREFIX.test(span.operationName || '');
const isSubstep = (span) => SUBSTEP_PREFIX.test(span.operationName || '');
const isWorkflow = (span) => span.operationName === 'workflow' || span.operationName === 'a2at.workflow';
const isA2aCall = (span) => CALL_NAMES.has(span.operationName);

const STREAMING_EVENT_SUFFIX = /-event$/;
const STREAMING_SUFFIX = /-(?:event|end)$/;
const ATTR_STREAMING_EVENT = 'gen_ai.agent.a2a.streaming-event';

/** 流式事件 Span：名称以 -event 结尾，或带有流式事件属性。 */
export const isStreamingEventSpan = (span) => STREAMING_EVENT_SUFFIX.test(span.operationName || '') || ATTR_STREAMING_EVENT in tagsOf(span);

/** 流式 / 订阅调用的子 Span：流式事件 Span，或名称以 -end 结尾的结束 Span。 */
export const isStreamingChildSpan = (span) => isStreamingEventSpan(span) || STREAMING_SUFFIX.test(span.operationName || '');

/**
 * 该 Span 是否计入统计，即是否算一次 A2A 调用：它得是 A2A 协议调用 Span，不是流式等子 Span，
 * 并且取在按规则计入的一侧（只有 CLIENT 一侧的操作按 CLIENT，其余一律只取 SERVER 一侧）。
 * 子 Span 不只靠采集端给出的名称识别：
 * - 名称以 -event / -end 结尾，或带有流式事件属性的 Span 是子 Span；
 * - 同一侧的调用 Span 之下再出现同一侧的协议 Span（如接收方流式调用之下的接收方事件）是子 Span。
 * 两侧不同的嵌套不算子 Span：接收方那一侧的 Span 可以挂在发送方 Span 之下，它们同属一次调用。
 * parent 是该 Span 的父 Span，没有时传 undefined。
 */
export const isCountedA2aSpan = (span, parent) => {
    if (isStreamingChildSpan(span)) return false;
    if (parent && isA2aCall(parent) && parent.kind === span.kind) return false;
    if (!isA2aCall(span)) return false;
    return CLIENT_ONLY_NAMES.has(span.operationName) ? span.kind === 'CLIENT' : span.kind === 'SERVER';
};

/** Span 上的 gen_ai.agent.name。 */
export const spanAgentName = (span) => (span.tags || {})[ATTR.agent] || '';

/** 属性值转非负数；缺失、布尔或非数值按 0 计。 */
function count(value) {
    if (typeof value === 'boolean') return 0;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function addTokens(total, span) {
    const tags = tagsOf(span);
    total.input += count(tags[ATTR.inputTokens]);
    total.output += count(tags[ATTR.outputTokens]);
}

/** 已写入终态时按终态判定；否则以 Span 自身（以及它的子 Span）是否出错判定。 */
function isFailed(span, status, failedValues, okValues, subtree) {
    if (status && failedValues.includes(status)) return true;
    if (status && okValues.includes(status)) return false;
    return subtree.some((s) => s.status === 'error');
}

export function deriveBusinessMetrics(spans) {
    const list = spans || [];
    const byId = new Map(list.filter((s) => s.spanID).map((s) => [s.spanID, s]));

    // 父子关系：已建好树的 Span（带 children）直接使用；否则由 parentSpanId 推导
    const childrenOf = new Map();
    if (list.some((s) => Array.isArray(s.children))) {
        for (const s of list) childrenOf.set(s.spanID, s.children || []);
    } else {
        for (const s of list) {
            const parentId = parentIdOf(s);
            if (!parentId || !byId.has(parentId)) continue;
            if (!childrenOf.has(parentId)) childrenOf.set(parentId, []);
            childrenOf.get(parentId).push(s);
        }
    }
    const parentOf = new Map();
    for (const [parentId, kids] of childrenOf) for (const kid of kids) parentOf.set(kid.spanID, parentId);
    // 判断一个 Span 是否算一次 A2A 调用时带上它的父 Span：父 Span 是调用的 Span 是子 Span，不算调用
    const counted = (span) => isCountedA2aSpan(span, byId.get(parentOf.get(span.spanID)));

    const subtreeOf = (span) => {
        const out = [];
        const walk = (current) => {
            for (const child of childrenOf.get(current.spanID) || []) {
                out.push(child);
                walk(child);
            }
        };
        walk(span);
        return out;
    };
    const nearest = (span, predicate) => {
        let current = byId.get(parentOf.get(span.spanID));
        const seen = new Set();
        while (current && !seen.has(current.spanID)) {
            if (predicate(current)) return current;
            seen.add(current.spanID);
            current = byId.get(parentOf.get(current.spanID));
        }
        return null;
    };

    const workflows = list.filter(isWorkflow);
    const root = workflows.find((s) => !parentOf.has(s.spanID)) || workflows[0] || null;
    // 根工作流下的步骤：最近的 workflow 祖先是根工作流；没有 workflow 祖先的步骤也计入
    const ownSteps = list.filter((s) => isStep(s) && (!root || nearest(s, isWorkflow) === root));

    const steps = ownSteps.map((span) => {
        const tags = tagsOf(span);
        const subtree = [span, ...subtreeOf(span)];
        return {
            name: tags[ATTR.stepName] || span.operationName.replace(STEP_PREFIX, ''),
            owner: tags[ATTR.stepOwner] || '',
            status: isFailed(span, tags[ATTR.stepStatus], ['failed'], ['success', 'completed'], subtree) ? 'error' : 'completed',
            automated: typeof tags[ATTR.stepAutomated] === 'boolean' ? tags[ATTR.stepAutomated] : undefined,
            startOffsetMs: span.startOffsetMs || 0,
            durationMs: span.durationMs || 0,
            tokens: subtree.reduce((total, s) => { if (counted(s)) addTokens(total, s); return total; }, { input: 0, output: 0 }),
        };
    });

    const substeps = list.filter(isSubstep).map((span) => {
        const tags = tagsOf(span);
        const subtree = [span, ...subtreeOf(span)];
        return {
            name: tags[ATTR.substepName] || span.operationName.replace(SUBSTEP_PREFIX, ''),
            agent: tags[ATTR.agent] || '',
            status: isFailed(span, tags[ATTR.substepStatus], ['failed'], ['success', 'completed'], subtree) ? 'error' : 'completed',
            automated: typeof tags[ATTR.substepAutomated] === 'boolean' ? tags[ATTR.substepAutomated] : undefined,
            startOffsetMs: span.startOffsetMs || 0,
            durationMs: span.durationMs || 0,
            tokens: subtree.reduce((total, s) => { if (counted(s)) addTokens(total, s); return total; }, { input: 0, output: 0 }),
        };
    });

    // A2A 协议调用 Span（不含流式等子 Span）中按规则计入的那些
    const calls = list.filter(counted);

    const messages = calls.filter((s) => tagsOf(s)[ATTR.extension]).map((span) => {
        const tags = tagsOf(span);
        const extension = tags[ATTR.extension];
        const subtree = [span, ...subtreeOf(span)];
        let failed;
        if (extension === 'task-t') failed = isFailed(span, tags[ATTR.taskStatus], ['failed', 'cancelled'], ['completed'], subtree);
        else if (extension === 'negotiation-t') failed = isFailed(span, tags[ATTR.negotiationResult], ['rejected'], ['accepted'], subtree);
        else if (extension === 'notification-t') failed = isFailed(span, tags[ATTR.notificationResult], ['failed'], ['sent'], subtree);
        else if (extension === 'authorization-t') failed = isFailed(span, tags[ATTR.authorizationResult], ['denied', 'error'], ['allowed'], subtree);
        else failed = subtree.some((s) => s.status === 'error');
        return {
            extension,
            operation: tags[ATTR.operation] || span.operationName,
            agent: tags[ATTR.agent] || '',
            type: tags[ATTR.taskType] || '',
            topic: tags[ATTR.notificationTopic] || '',
            stage: tags[ATTR.authorizationStage] || '',
            authorizationOperation: tags[ATTR.authorizationOperation] || '',
            negotiationId: tags[ATTR.negotiationId] || '',
            round: count(tags[ATTR.negotiationRound]),
            totalRounds: count(tags[ATTR.negotiationTotalRounds]),
            provider: tags[ATTR.provider] || '',
            model: tags[ATTR.model] || '',
            inTok: count(tags[ATTR.inputTokens]),
            outTok: count(tags[ATTR.outputTokens]),
            failed,
            startOffsetMs: span.startOffsetMs || 0,
            durationMs: span.durationMs || 0,
        };
    });

    // 协商按 negotiation.id 去重；轮数优先取 total_rounds，没有时取该协商出现过的最大轮次
    const negotiations = [];
    for (const message of messages.filter((m) => m.extension === 'negotiation-t')) {
        const id = message.negotiationId || `span-${messages.indexOf(message)}`;
        let negotiation = negotiations.find((n) => n.id === id);
        if (!negotiation) {
            negotiation = { id, rounds: 0, failed: false, inTok: 0, outTok: 0 };
            negotiations.push(negotiation);
        }
        negotiation.rounds = Math.max(negotiation.rounds, message.totalRounds, message.round);
        negotiation.failed = negotiation.failed || message.failed;
        negotiation.inTok += message.inTok;
        negotiation.outTok += message.outTok;
    }

    // token：所有按规则计入的 A2A 协议 Span 上的用量
    const tokens = calls.flatMap((span) => {
        const tags = tagsOf(span);
        const base = {
            agent: tags[ATTR.agent] || '',
            provider: tags[ATTR.provider] || '',
            model: tags[ATTR.model] || '',
            operation: tags[ATTR.operation] || span.operationName,
            extension: tags[ATTR.extension] || '',
        };
        const input = count(tags[ATTR.inputTokens]);
        const output = count(tags[ATTR.outputTokens]);
        const out = [];
        if (input) out.push({ ...base, tokenType: 'input', tokens: input });
        if (output) out.push({ ...base, tokenType: 'output', tokens: output });
        return out;
    });

    // 各 Agent 负责的步骤：该次执行的全部步骤 Span 按 workflow.step.owner_agent 分组，包含被委派的子工作流里的步骤
    const ownedSteps = new Map();
    for (const span of list.filter(isStep)) {
        const owner = tagsOf(span)[ATTR.stepOwner] || '';
        const entry = ownedSteps.get(owner) || { owner, owned: 0, failed: 0 };
        entry.owned++;
        if (isFailed(span, tagsOf(span)[ATTR.stepStatus], ['failed'], ['success', 'completed'], [span, ...subtreeOf(span)])) entry.failed++;
        ownedSteps.set(owner, entry);
    }

    // 参与 Agent：substep / A2A 协议 Span 上的 gen_ai.agent.name 与步骤的 owner_agent 去重
    const agents = [];
    const addAgent = (name) => { if (name && !agents.includes(name)) agents.push(name); };
    for (const span of list) {
        if (isSubstep(span) || isA2aCall(span)) addAgent(tagsOf(span)[ATTR.agent]);
    }
    for (const owner of ownedSteps.keys()) addAgent(owner);

    return { root, steps, substeps, messages, negotiations, tokens, agents, calls, ownedSteps: [...ownedSteps.values()] };
}

/**
 * 页面使用的业务指标。Trace 里有相应信息时以 Trace 为准；
 * Trace 里没有的（例如模拟数据的 Span 不带步骤、子步骤和用量）回退到任务上已有的同名字段。
 */
export function businessMetrics(task) {
    const derived = deriveBusinessMetrics(task?.trace?.spans);
    const noTokens = { input: 0, output: 0 };
    const legacyTokens = (Array.isArray(task?.tokens) ? task.tokens : []).map((tk) => ({
        agent: tk.agent, provider: '', model: tk.model || '', tokenType: tk.tokenType, tokens: tk.tokens,
    }));
    // 回退数据的 token 只按 Agent 给出：步骤取负责人（owner）、子步骤取所属 Agent 的合计
    const tokensOfAgent = {};
    for (const tk of legacyTokens) {
        const total = tokensOfAgent[tk.agent] = tokensOfAgent[tk.agent] || { input: 0, output: 0 };
        if (tk.tokenType === 'input') total.input += tk.tokens;
        else if (tk.tokenType === 'output') total.output += tk.tokens;
        else { total.input += tk.tokens / 2; total.output += tk.tokens / 2; }
    }
    return {
        ...derived,
        steps: derived.steps.length ? derived.steps : (Array.isArray(task?.steps) ? task.steps : []).map((s) => ({ ...s, tokens: s.tokens || tokensOfAgent[s.owner] || noTokens })),
        substeps: derived.substeps.length ? derived.substeps : (Array.isArray(task?.substeps) ? task.substeps : []).map((s) => ({ ...s, tokens: s.tokens || tokensOfAgent[s.agent] || noTokens })),
        tokens: derived.tokens.length ? derived.tokens : legacyTokens,
        agents: derived.agents.length ? derived.agents : (Array.isArray(task?.agents) ? task.agents : []),
    };
}
