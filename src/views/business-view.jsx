import React, { useState } from 'react';
import { AGENT_LABELS, TASK_TYPE_LABELS } from '../lib/constants';
import { fmtAgo, fmtMs, fmtTime } from '../lib/format';
import { BizKpi, StatusPill } from '../ui/common';

/* ────────────────────────── helpers ────────────────────────── */

function DimBlock({ name, note, children }) {
    return (
        <div className="obs-dimblock">
            <div className="obs-dimblock-head">
                <span className="obs-dimblock-name">{name}</span>
                {note && <span className="obs-dimblock-note">{note}</span>}
            </div>
            {children}
        </div>
    );
}

function Panel({ title, note, children }) {
    const isElement = note && typeof note === 'object' && note.$$typeof;
    return (
        <div className="obs-panel">
            <div className="obs-panel-title">
                <h3>{title}</h3>
                {note && (isElement
                    ? <>{note}</>
                    : <span className="obs-panel-note" style={{ margin: 0 }}>{note}</span>)}
            </div>
            {children}
        </div>
    );
}

function msBar(ratio, err) {
    return (
        <span className="obs-biz-step-track">
            <i className={err ? 'err' : ''} style={{ width: `${(ratio * 100).toFixed(0)}%` }} />
        </span>
    );
}

function tokBar(inTok, outTok, maxTotal, err) {
    const tot = inTok + outTok;
    if (!tot) return <span className="obs-bar-track" />;
    return (
        <span className={`obs-bar-track ${err ? 'obs-bar-err' : ''}`}>
            <span className="obs-bar obs-bar-in" style={{ width: `${maxTotal ? (inTok / maxTotal * 100).toFixed(1) : 0}%` }} />
            <span className="obs-bar obs-bar-out" style={{ width: `${maxTotal ? (outTok / maxTotal * 100).toFixed(1) : 0}%` }} />
        </span>
    );
}

function StepRow({ s, idx, bar, right }) {
    return (
        <div className="obs-biz-step">
            <span className="obs-biz-step-idx">{idx + 1}</span>
            <div style={{ minWidth: 0 }}>
                <div className="obs-biz-step-name">{s.name}</div>
                <div className="obs-biz-step-owner">{(s.owner || s.agent || '') + ' · T+' + fmtMs(s.startOffsetMs || s.offset || 0)}</div>
            </div>
            {bar}
            <span className="obs-biz-step-auto"><AutoBadge automated={s.automated} /></span>
            <div className="obs-biz-step-dur">{right}</div>
        </div>
    );
}

function fmtInt(n) { return Math.round(n).toLocaleString('zh-CN'); }

/** 自动/转人工 徽章（workflow.step.automated / substep.automated 属性）。 */
function AutoBadge({ automated }) {
    const cls = automated === false ? 'obs-pill-warn' : 'obs-pill-neutral';
    const text = automated === false ? '转人工' : automated === true ? '自动' : '未上报';
    return <span className={`obs-pill obs-pill-sm ${cls}`}>{text}</span>;
}

/* ────────────────────────── Workflow Tab ────────────────────────── */

function SortSeg({ mode, onChange }) {
    const opts = [['time', '按发生时间'], ['desc', '倒序'], ['asc', '正序']];
    return (
        <div className="obs-subtabs">
            {opts.map(([k, l]) => (
                <button key={k} className={`obs-subtab ${mode === k ? 'obs-subtab-active' : ''}`} onClick={() => onChange(k)}>{l}</button>
            ))}
        </div>
    );
}

function SortableTable({ columns, rows, emptyText, rowAttrs }) {
    const [sort, setSort] = useState(null);
    const sorted = sort ? [...rows].sort((a, b) => {
        const va = columns[sort.col].value(a), vb = columns[sort.col].value(b);
        const c = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
        return sort.dir === 'asc' ? c : -c;
    }) : rows;
    return (
        <table className="obs-biz-table">
            <thead><tr>
                {columns.map((c, i) => {
                    const on = sort && sort.col === i;
                    return (
                        <th key={i} className={`${c.num ? 'num ' : ''}sortable${on ? ' active' : ''}`}
                            onClick={() => setSort(on ? { col: i, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { col: i, dir: c.num ? 'desc' : 'asc' })}>
                            {c.label}{on ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : <span className="sort-hint">⇅</span>}
                        </th>
                    );
                })}
            </tr></thead>
            <tbody>
                {sorted.length > 0 ? sorted.map((r, i) => (
                    <tr key={i} {...(rowAttrs ? rowAttrs(r) : {})}>
                        {columns.map((c) => <td key={c.label} className={c.num ? 'num' : ''}>{c.render(r)}</td>)}
                    </tr>
                )) : <tr><td colSpan={columns.length} className="obs-sig-none">{emptyText || '无数据'}</td></tr>}
            </tbody>
        </table>
    );
}

function sortSteps(arr, value, mode) {
    const order = new Map(arr.map((s, i) => [s, i]));
    return [...arr].sort((a, b) => mode === 'desc' ? value(b) - value(a) : mode === 'asc' ? value(a) - value(b) : order.get(a) - order.get(b));
}

function WorkflowTab({ task }) {
    const [msSort, setMsSort] = useState('time');
    const [tokSort, setTokSort] = useState('time');
    const steps = task.steps || [];
    const n = steps.length;
    const failed = steps.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const spans = task.trace?.spans || [];
    const maxMs = Math.max(...steps.map((s) => s.durationMs), 1);

    const agentAutomated = {};
    const stepAutomated = {};
    for (const s of spans) {
        const subAuto = s.tags?.['gen_ai.agent.a2at.substep.automated'];
        const stepAuto = s.tags?.['gen_ai.agent.a2at.workflow.step.automated'];
        if (subAuto !== undefined && s.service) agentAutomated[s.service] = subAuto;
        if (stepAuto !== undefined && s.service) stepAutomated[s.service] = stepAuto;
    }
    const stepsWithAuto = steps.map((s) => ({
        ...s,
        automated: s.automated !== undefined ? s.automated : (stepAutomated[s.owner] !== undefined ? stepAutomated[s.owner] : agentAutomated[s.owner]),
    }));

    const agentTokMap = {};
    for (const t of tokens) {
        if (!agentTokMap[t.agent]) agentTokMap[t.agent] = { total: 0, in: 0, out: 0 };
        agentTokMap[t.agent].total += t.tokens;
        if (t.tokenType === 'input') agentTokMap[t.agent].in += t.tokens;
        else agentTokMap[t.agent].out += t.tokens;
    }
    const stepTokMap = {};
    for (const s of steps) {
        const a = agentTokMap[s.owner];
        stepTokMap[s.name] = a ? a.total : 0;
    }
    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);
    const tokAll = tokIn + tokOut;
    const maxTok = Math.max(...Object.values(stepTokMap), 1);

    const msSorted = sortSteps(stepsWithAuto, (s) => s.durationMs, msSort);
    const tokSorted = sortSteps(stepsWithAuto, (s) => stepTokMap[s.name] || 0, tokSort);

    return (
        <DimBlock name="Step 指标" note="按 workflow.step.name">
            <div className="obs-biz-kpis">
                <BizKpi label="步骤数" value={n} />
                <BizKpi label="失败步骤数" value={failed} cls={failed ? 'err' : 'ok'} />
                <BizKpi label="最慢步骤耗时" value={fmtMs(maxMs)} />
                <BizKpi label="步骤 token 消耗" value={fmtInt(tokAll)} sub={`输入 ${fmtInt(tokIn)} · 输出 ${fmtInt(tokOut)}`} />
                <BizKpi label="步骤成功率" value={n ? `${Math.round(((n - failed) / n) * 100)}%` : '—'} cls={failed ? 'err' : 'ok'} sub={n ? `${n - failed}/${n}` : ''} />
            </div>
            <div className="obs-biz-grid">
                <Panel title="各步骤耗时" note={<SortSeg mode={msSort} onChange={setMsSort} />}>
                    <div className="obs-biz-steps">
                        {msSorted.map((s) => {
                            const i = stepsWithAuto.indexOf(s);
                            return (
                                <StepRow key={i} s={s} idx={i} bar={msBar(s.durationMs / maxMs, s.status === 'error')}
                                    right={<>{fmtMs(s.durationMs)} <StatusPill status={s.status} /></>} />
                            );
                        })}
                    </div>
                </Panel>
                <Panel title="各步骤 token" note={<SortSeg mode={tokSort} onChange={setTokSort} />}>
                    <div className="obs-biz-steps">
                        {tokSorted.map((s) => {
                            const i = stepsWithAuto.indexOf(s);
                            const tok = stepTokMap[s.name] || 0;
                            const a = agentTokMap[s.owner] || { in: 0, out: 0 };
                            const sIn = a.in;
                            const sOut = a.out;
                            return (
                                <StepRow key={i} s={s} idx={i} bar={tokBar(sIn, sOut, maxTok, s.status === 'error')}
                                    right={<><b>{fmtInt(tok)}</b> <span className="obs-list-hint">({tokAll ? Math.round(tok / tokAll * 100) : 0}%)</span><div className="obs-cell-sub">入 {fmtInt(sIn)} · 出 {fmtInt(sOut)}</div></>} />
                            );
                        })}
                    </div>
                </Panel>
            </div>
        </DimBlock>
    );
}

/* ────────────────────────── A2A-T Tab ────────────────────────── */

function A2ATTab({ task }) {
    const neg = task.negotiation;
    const notif = task.notification;
    const signals = task.signals || [];
    const spans = task.trace?.spans || [];

    const preauthCount = signals.filter((s) => s.metric === 'gen_ai.agent.a2at.authorization.preauthorize.count').reduce((a, s) => a + (s.samples || []).reduce((b, x) => b + (x.value || 0), 0), 0);
    const execCount = signals.filter((s) => s.metric === 'gen_ai.agent.a2at.authorization.execute.count').reduce((a, s) => a + (s.samples || []).reduce((b, x) => b + (x.value || 0), 0), 0);

    const groups = [
        { title: 'Task-T 任务', items: [{ status: task.status === 'success' ? 'completed' : 'failed', type: task.taskType, inTok: 0, outTok: 0 }], fail: (i) => i.status !== 'completed', failLabel: '失败任务数', rateLabel: '任务成功率', dim: 'type', dimLabel: 'task.type' },
        { title: 'Negotiation-T 协商', items: neg ? [{ result: neg.result, rounds: neg.rounds, inTok: 0, outTok: 0 }] : [], fail: (i) => i.result !== 'accepted', failLabel: '被拒协商数', rateLabel: '协商成功率', dim: 'result', dimLabel: 'negotiation.result' },
        { title: 'Notification-T 通知', items: notif ? Array.from({ length: notif.count || 1 }, () => ({ result: 'sent', topic: notif.topic, inTok: 0, outTok: 0 })) : [], fail: (i) => i.result !== 'sent', failLabel: '失败通知数', rateLabel: '通知成功率', dim: 'topic', dimLabel: 'notification.topic' },
        { title: 'Authorization-T 授权', items: Array.from({ length: preauthCount }, (_, i) => ({ result: i < execCount ? 'allowed' : 'denied', op: 'write', inTok: 0, outTok: 0 })), fail: (i) => i.result !== 'allowed', failLabel: '拒绝数', rateLabel: '授权通过率', dim: 'op', dimLabel: 'authorization.policy.operation.type' },
    ];
    const total = groups.reduce((a, g) => a + g.items.length, 0);
    const failedCount = groups.reduce((a, g) => a + g.items.filter(g.fail).length, 0);
    const rounds = neg ? neg.rounds : 0;

    const opMap = {};
    for (const s of spans) {
        const op = s.tags?.['gen_ai.agent.a2a.operation.name'];
        if (!op) continue;
        const isClientOnly = op === 'GetExtendedAgentCard' || op === 'SendPushNotification';
        if (!isClientOnly && s.kind !== 'SERVER') continue;
        if (!opMap[op]) opMap[op] = { n: 0, err: 0, ms: 0, max: 0 };
        opMap[op].n++;
        if (s.status === 'error') opMap[op].err++;
        opMap[op].ms += s.durationMs;
        opMap[op].max = Math.max(opMap[op].max, s.durationMs);
    }
    const serverSpans = spans.filter((s) => s.kind === 'SERVER' || s.operationName === 'GetExtendedAgentCard' || s.operationName === 'SendPushNotification');
    const streamEventSpans = spans.filter((s) => s.operationName?.endsWith('-event') && s.kind === 'SERVER');
    const streamParent = spans.find((s) => s.operationName === 'SendStreamingMessage' && s.kind === 'CLIENT');
    const streamEvents = streamEventSpans.slice().sort((a, b) => a.startOffsetMs - b.startOffsetMs);
    const firstStreamEvent = streamEvents[0];
    const streamFirstLatency = (streamParent && firstStreamEvent) ? firstStreamEvent.startOffsetMs - streamParent.startOffsetMs : null;
    const pushSpans = spans.filter((s) => s.operationName === 'SendPushNotification');
    const callErrs = serverSpans.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);

    return (
        <>
        <DimBlock name="A2A-T 扩展" note="带 extension.name 的 A2A-T 消息">
            <div className="obs-biz-kpis">
                <BizKpi label="A2A-T 消息数" value={total} />
                <BizKpi label="A2A-T 消息成功率" value={total ? `${Math.round(((total - failedCount) / total) * 100)}%` : '—'} cls={failedCount ? 'err' : 'ok'} sub={total ? `${total - failedCount}/${total}` : ''} />
                <BizKpi label="协商总轮数" value={rounds} />
                <BizKpi label="A2A-T 消息 token" value={fmtInt(tokIn + tokOut)} sub={`输入：${fmtInt(tokIn)} + 输出：${fmtInt(tokOut)}`} />
            </div>
            <div className="obs-biz-grid obs-type-cards">
                {groups.map((g) => {
                    const gn = g.items.length;
                    const gf = g.items.filter(g.fail).length;
                    return (
                        <div className="obs-biz-kpi" key={g.title}>
                            <div className="obs-type-card-head">
                                <span className="obs-type-card-title">{g.title}</span>
                                <span className={`obs-pill ${gn ? (gf ? 'obs-pill-err' : 'obs-pill-ok') : 'obs-pill-neutral'}`}>{gn ? `${Math.round(((gn - gf) / gn) * 100)}%` : '—'}</span>
                            </div>
                            <div className="obs-type-card-rows">
                                <div><span className="obs-list-hint">{g.failLabel}</span> <b>{gf}</b> / {gn}</div>
                                <div><span className="obs-list-hint">token 消耗</span> <b>{fmtInt(g.items.reduce((s, i) => s + (i.inTok || 0) + (i.outTok || 0), 0))}</b></div>
                                {g.title.includes('协商') && <div><span className="obs-list-hint">平均轮数</span> <b>{gn ? (rounds / gn).toFixed(1) : '—'}</b></div>}
                            </div>
                        </div>
                    );
                })}
            </div>
            <Panel title="按维度分解">
                {groups.map((g) => {
                    const by = {};
                    g.items.forEach((i) => {
                        const v = by[i[g.dim]] = by[i[g.dim]] || { n: 0, f: 0, tok: 0, rounds: 0 };
                        v.n++;
                        if (g.fail(i)) v.f++;
                        v.tok += (i.inTok || 0) + (i.outTok || 0);
                        if (i.rounds) v.rounds += i.rounds;
                    });
                    const isNeg = g.title.includes('协商');
                    const rows = Object.entries(by).map(([k, v]) => ({ k, ...v }));
                    const cols = [
                        { label: g.dimLabel, value: (r) => r.k, render: (r) => <span className="obs-prom-mono">{r.k}</span> },
                        { label: '数量', num: true, value: (r) => r.n, render: (r) => r.n },
                        ...(isNeg ? [{ label: '协商轮数', num: true, value: (r) => r.rounds, render: (r) => r.rounds }] : []),
                        { label: g.failLabel, num: true, value: (r) => r.f, render: (r) => r.f },
                        { label: g.rateLabel, num: true, value: (r) => r.n ? (r.n - r.f) / r.n : 0, render: (r) => <span style={{ color: r.n ? (r.f ? '#dc2626' : '#16a34a') : '' }}>{r.n ? Math.round(((r.n - r.f) / r.n) * 100) : '—'}% <span className="obs-cell-sub">({r.n - r.f}/{r.n})</span></span> },
                        { label: 'token', num: true, value: (r) => r.tok, render: (r) => fmtInt(r.tok) },
                    ];
                    return (
                        <React.Fragment key={g.title}>
                            <div className="obs-section-title">{g.title} · 按 {g.dimLabel}</div>
                            <SortableTable columns={cols} rows={rows} />
                        </React.Fragment>
                    );
                })}
            </Panel>
        </DimBlock>

        <DimBlock name="A2A 协议操作" note="全部 A2A 协议 Span，含不带扩展的调用">
            <div className="obs-biz-kpis">
                <BizKpi label="协议调用数" value={serverSpans.length} sub={`A2A-T 消息 ${serverSpans.filter((s) => s.tags?.['gen_ai.agent.a2at.extension.name']).length}`} />
                <BizKpi label="调用错误率" value={serverSpans.length ? `${(callErrs / serverSpans.length * 100).toFixed(1)}%` : '—'} cls={callErrs ? 'err' : 'ok'} sub={serverSpans.length ? `${callErrs} / ${serverSpans.length} 出错` : ''} />
                <BizKpi label="流式事件数" value={streamEventSpans.length} />
                <BizKpi label="流式首事件时延" value={streamFirstLatency != null ? fmtMs(streamFirstLatency) : '—'} sub={streamFirstLatency != null ? '首个事件相对流式调用起点的时延' : '无流式调用'} />
                <BizKpi label="推送通知数" value={pushSpans.length} sub={pushSpans.filter((s) => s.status === 'error').length ? `${pushSpans.filter((s) => s.status === 'error').length} 条失败` : ''} />
                <BizKpi label="调用 token" value={fmtInt(tokIn + tokOut)} sub={`输入 ${fmtInt(tokIn)} · 输出 ${fmtInt(tokOut)}`} />
            </div>
            <div className="obs-biz-grid">
                <Panel title="按 operation.name">
                    <SortableTable columns={[
                        { label: '操作', value: (r) => r.op, render: (r) => <span className="obs-prom-mono">{r.op}</span> },
                        { label: '调用数', num: true, value: (r) => r.n, render: (r) => r.n },
                        { label: '平均耗时', num: true, value: (r) => r.ms / r.n, render: (r) => fmtMs(r.ms / r.n) },
                        { label: '最大耗时', num: true, value: (r) => r.max, render: (r) => fmtMs(r.max) },
                        { label: '错误数', num: true, value: (r) => r.err, render: (r) => r.err },
                        { label: '错误率', num: true, value: (r) => r.err / r.n, render: (r) => <span style={{ color: r.err ? '#dc2626' : '#16a34a' }}>{(r.err / r.n * 100).toFixed(0)}%</span> },
                    ]} rows={Object.entries(opMap).map(([op, o]) => ({ op, ...o }))} emptyText="无 Span 数据" />
                </Panel>
                <Panel title="token 按提供方 / 模型">
                    <SortableTable columns={[
                        { label: 'provider / model', value: (r) => r.k, render: (r) => <span className="obs-prom-mono">{r.k}</span> },
                        { label: '输入', num: true, value: (r) => r.in, render: (r) => fmtInt(r.in) },
                        { label: '输出', num: true, value: (r) => r.out, render: (r) => fmtInt(r.out) },
                        { label: '合计', num: true, value: (r) => r.in + r.out, render: (r) => fmtInt(r.in + r.out) },
                    ]} rows={Object.entries(tokens.reduce((acc, t) => {
                        const k = t.model;
                        if (!acc[k]) acc[k] = { in: 0, out: 0 };
                        if (t.tokenType === 'input') acc[k].in += t.tokens;
                        else acc[k].out += t.tokens;
                        return acc;
                    }, {})).map(([k, v]) => ({ k, ...v }))} emptyText="无 Token 数据" />
                </Panel>
            </div>
        </DimBlock>
        </>
    );
}

/* ────────────────────────── Agent Tab ────────────────────────── */

function AgentTab({ task }) {
    const [selectedAgent, setSelectedAgent] = useState(null);
    const substeps = task.substeps || [];
    const tokens = task.tokens || [];
    const steps = task.steps || [];
    const spans = task.trace?.spans || [];

    const agentMap = {};
    for (const s of substeps) {
        if (!agentMap[s.agent]) agentMap[s.agent] = { name: s.agent, substeps: [], owned: 0, ownedFailed: 0, subFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
        agentMap[s.agent].substeps.push(s);
        if (s.status === 'error') agentMap[s.agent].subFailed++;
    }
    for (const t of tokens) {
        if (!agentMap[t.agent]) agentMap[t.agent] = { name: t.agent, substeps: [], owned: 0, ownedFailed: 0, subFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
        if (t.tokenType === 'input') agentMap[t.agent].inTok += t.tokens;
        else agentMap[t.agent].outTok += t.tokens;
        agentMap[t.agent]._tokens.push(t);
    }
    for (const s of steps) {
        const a = agentMap[s.owner];
        if (a) { a.owned++; if (s.status === 'error') a.ownedFailed++; }
        else if (!agentMap[s.owner]) { agentMap[s.owner] = { name: s.owner, substeps: [], owned: 1, ownedFailed: s.status === 'error' ? 1 : 0, subFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] }; }
    }
    for (const s of spans) {
        if (!agentMap[s.service]) agentMap[s.service] = { name: s.service, substeps: [], owned: 0, ownedFailed: 0, subFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
        agentMap[s.service].calls.push(s);
    }
    const agents = Object.values(agentMap);
    const maxTotal = Math.max(...agents.map((a) => a.substeps.reduce((s, x) => s + x.durationMs, 0)), 1);
    const activeAgent = agents.find((a) => a.name === selectedAgent) || agents[0];

    return (
        <>
        <div className="obs-dimblock-head">
            <span className="obs-dimblock-name">全部 Agent</span>
            <span className="obs-dimblock-note">参与 Agent 数 {agents.length} · 点击行查看单个 Agent</span>
        </div>
        <div className="obs-biz-kpis">
            <BizKpi label="参与 Agent 数" value={agents.length} />
            <BizKpi label="子步骤合计" value={agents.reduce((a, r) => a + r.substeps.length, 0)} />
            <BizKpi label="失败子步骤合计" value={agents.reduce((a, r) => a + r.substeps.filter((s) => s.status === 'error').length, 0)} />
            <BizKpi label="负责步骤合计" value={agents.reduce((a, r) => a + r.owned, 0)} />
            <BizKpi label="A2A 调用合计" value={agents.reduce((a, r) => a + r.calls.length, 0)} />
            <BizKpi label="token 合计" value={fmtInt(agents.reduce((a, r) => a + r.inTok + r.outTok, 0))} />
        </div>
        <Panel title="全部 Agent" note="点击行查看单个 Agent">
            <SortableTable
                columns={[
                    { label: 'Agent', value: (r) => r.a.name, render: (r) => <div className="obs-cell-main">{AGENT_LABELS[r.a.name] || r.a.name}</div> },
                    { label: '子步骤数', num: true, value: (r) => r.sub, render: (r) => r.sub },
                    { label: '失败子步骤数', num: true, value: (r) => r.fail, render: (r) => r.fail },
                    { label: '子步骤成功率', num: true, value: (r) => r.sub ? (r.sub - r.fail) / r.sub : 0, render: (r) => <span style={{ color: r.sub ? (r.fail ? '#dc2626' : '#16a34a') : '' }}>{r.sub ? Math.round(((r.sub - r.fail) / r.sub) * 100) : '—'}%</span> },
                    { label: '子步骤耗时合计', num: true, value: (r) => r.total, render: (r) => <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '160px' }}><span className="obs-bar-track"><span className={`obs-bar ${r.fail ? 'obs-bar-err' : ''} obs-bar-in`} style={{ width: `${(r.total / maxTotal * 100).toFixed(0)}%`, background: r.fail ? '#dc2626' : '#2563eb' }} /></span><span className="obs-list-hint" style={{ whiteSpace: 'nowrap' }}>{fmtMs(r.total)}</span></div> },
                    { label: '负责步骤数', num: true, value: (r) => r.a.owned, render: (r) => `${r.a.owned}${r.a.ownedFailed ? ` <span className="obs-pill obs-pill-err">${r.a.ownedFailed} 失败</span>` : ''}` },
                    { label: 'A2A 调用数', num: true, value: (r) => r.a.calls.length, render: (r) => r.a.calls.length },
                    { label: 'token', num: true, value: (r) => r.a.inTok + r.a.outTok, render: (r) => fmtInt(r.a.inTok + r.a.outTok) },
                ]}
                rows={agents.map((a) => {
                    const sub = a.substeps.length;
                    const fail = a.substeps.filter((s) => s.status === 'error').length;
                    const total = a.substeps.reduce((s, x) => s + x.durationMs, 0);
                    return { a, sub, fail, total };
                })}
                rowAttrs={(r) => ({ className: `selectable ${activeAgent?.name === r.a.name ? 'selected' : ''}`, onClick: () => setSelectedAgent(r.a.name) })}
            />
        </Panel>

        {activeAgent && <AgentDetail agent={activeAgent} spans={spans} />}
        </>
    );
}

function AgentDetail({ agent, spans }) {
    const [msSort, setMsSort] = useState('time');
    const [tokSort, setTokSort] = useState('time');
    const sub = agent.substeps.length;
    const fail = agent.substeps.filter((s) => s.status === 'error').length;
    const maxMs = Math.max(...agent.substeps.map((s) => s.durationMs), 1);
    const tokAll = agent.inTok + agent.outTok;
    const maxTok = Math.max(...agent.substeps.map((s) => {
        const ratio = s.durationMs / (agent.substeps.reduce((a, x) => a + x.durationMs, 0) || 1);
        return Math.round(tokAll * ratio);
    }), 1);

    const agentSpans = spans.filter((s) => s.service === agent.name);
    const byExt = {};
    for (const s of agentSpans) {
        const ext = s.tags?.['gen_ai.agent.a2at.extension.name'];
        if (!ext) continue;
        const op = s.tags?.['gen_ai.agent.a2a.operation.name'] || s.operationName || '(unknown)';
        const key = `${ext} / ${op}`;
        if (!byExt[key]) byExt[key] = { n: 0, err: 0 };
        byExt[key].n++;
        if (s.status === 'error') byExt[key].err++;
    }

    const byModel = {};
    for (const t of (agent._tokens || [])) {
        const k = t.model || 'unknown';
        if (!byModel[k]) byModel[k] = { in: 0, out: 0 };
        if (t.tokenType === 'input') byModel[k].in += t.tokens;
        else byModel[k].out += t.tokens;
    }

    const msSorted = sortSteps(agent.substeps, (s) => s.durationMs, msSort);
    const tokSorted = sortSteps(agent.substeps, (s) => {
        const ratio = s.durationMs / (agent.substeps.reduce((a, x) => a + x.durationMs, 0) || 1);
        return Math.round(tokAll * ratio);
    }, tokSort);

    return (
        <DimBlock name={`单个 Agent · ${AGENT_LABELS[agent.name] || agent.name}`} note={`子步骤 ${sub} · 失败 ${fail}`}>
            <div className="obs-biz-kpis">
                <BizKpi label="子步骤数" value={sub} />
                <BizKpi label="子步骤成功率" value={sub ? `${Math.round(((sub - fail) / sub) * 100)}%` : '—'} cls={fail ? 'err' : 'ok'} sub={sub ? `${sub - fail}/${sub}` : ''} />
                <BizKpi label="子步骤 token 消耗" value={fmtInt(tokAll)} sub={`输入 ${fmtInt(agent.inTok)} · 输出 ${fmtInt(agent.outTok)}`} />
                <BizKpi label="负责步骤数" value={agent.ownedFailed ? `${agent.owned} (${agent.ownedFailed} 失败)` : `${agent.owned}`} />
                <BizKpi label="A2A 调用数" value={agent.calls.length} />
            </div>
            <div className="obs-biz-grid">
                <Panel title="各子步骤耗时" note={<SortSeg mode={msSort} onChange={setMsSort} />}>
                    {msSorted.length > 0 ? (
                        <div className="obs-biz-steps">
                            {msSorted.map((s) => {
                                const i = agent.substeps.indexOf(s);
                                return (
                                    <StepRow key={i} s={{ ...s, owner: s.agent, startOffsetMs: s.startOffsetMs }} idx={i}
                                        bar={msBar(s.durationMs / maxMs, s.status === 'error')}
                                        right={<>{fmtMs(s.durationMs)} <StatusPill status={s.status} /></>} />
                                );
                            })}
                        </div>
                    ) : <div className="obs-sig-none">该 Agent 无子步骤记录</div>}
                </Panel>
                <Panel title="各子步骤 token" note={<SortSeg mode={tokSort} onChange={setTokSort} />}>
                    {tokSorted.length > 0 ? (
                        <div className="obs-biz-steps">
                            {tokSorted.map((s) => {
                                const i = agent.substeps.indexOf(s);
                                const ratio = s.durationMs / (agent.substeps.reduce((a, x) => a + x.durationMs, 0) || 1);
                                const sTok = Math.round(tokAll * ratio);
                                const sIn = Math.round(sTok * 0.6);
                                const sOut = Math.round(sTok * 0.4);
                                return (
                                    <StepRow key={i} s={{ ...s, owner: s.agent, startOffsetMs: s.startOffsetMs }} idx={i}
                                        bar={tokBar(sIn, sOut, maxTok, s.status === 'error')}
                                        right={<><b>{fmtInt(sTok)}</b> <span className="obs-list-hint">({tokAll ? Math.round(sTok / tokAll * 100) : 0}%)</span><div className="obs-cell-sub">入 {fmtInt(sIn)} · 出 {fmtInt(sOut)}</div></>} />
                                );
                            })}
                        </div>
                    ) : <div className="obs-sig-none">该 Agent 无子步骤记录</div>}
                </Panel>
            </div>
            <div className="obs-biz-grid">
                <Panel title="参与的 A2A 调用" note="按 extension.name / operation.name">
                    {Object.keys(byExt).length > 0 ? (
                        <table className="obs-biz-table">
                            <thead><tr><th>extension / 操作</th><th className="num">调用数</th><th className="num">错误数</th></tr></thead>
                            <tbody>
                                {Object.entries(byExt).map(([k, v]) => (
                                    <tr key={k}><td className="obs-prom-mono">{k}</td><td className="num">{v.n}</td><td className="num">{v.err}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <div className="obs-sig-none">无 A2A 调用记录</div>}
                </Panel>
                <Panel title="token 按提供方 / 模型">
                    {Object.keys(byModel).length > 0 ? (
                        <table className="obs-biz-table">
                            <thead><tr><th>model</th><th className="num">输入</th><th className="num">输出</th><th className="num">合计</th></tr></thead>
                            <tbody>
                                {Object.entries(byModel).map(([k, v]) => (
                                    <tr key={k}><td className="obs-prom-mono">{k}</td><td className="num">{fmtInt(v.in)}</td><td className="num">{fmtInt(v.out)}</td><td className="num">{fmtInt(v.in + v.out)}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <div className="obs-sig-none">无 Token 记录</div>}
                </Panel>
            </div>
        </DimBlock>
    );
}

/* ────────────────────────── Main View ────────────────────────── */

export function BusinessObservationView({ task, onBack, loading = false, error = null }) {
    const [tab, setTab] = useState('workflow');
    const steps = task.steps || [];
    const failedSteps = steps.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const tokenTotal = tokens.reduce((a, t) => a + t.tokens, 0);
    const ready = task && !task._summary;

    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);

    const spans = task.trace?.spans || [];
    const substeps = task.substeps || [];
    const allAgents = new Set([
        ...tokens.map((t) => t.agent),
        ...steps.map((s) => s.owner),
        ...substeps.map((s) => s.agent),
        ...spans.map((s) => s.service),
    ]);
    const a2atMessages = spans.filter((s) => s.tags?.['gen_ai.agent.a2at.extension.name']).length;
    const manualSteps = [
        ...steps.filter((s) => s.automated === false),
        ...substeps.filter((s) => s.automated === false),
    ];

    const tabs = [
        ['workflow', 'Workflow'],
        ['a2at', 'A2A-T'],
        ['agents', 'Agent 执行'],
    ];

    return (
        <div className="obs-body">
            <div className="obs-detail-head obs-biz-head">
                <button type="button" className="obs-btn" onClick={onBack}><span>‹ 返回列表</span></button>
                <span className="obs-task-meta">
                    {TASK_TYPE_LABELS[task.taskType] || task.taskType} · 开始 {fmtTime(task.startedAt)}（{fmtAgo(task.startedAt)}）
                </span>
                <div className="obs-biz-head-tags">
                    <span className="obs-btn obs-task-action obs-task-action-biz obs-biz-head-name">{task.title}</span>
                    <StatusPill status={task.status} />
                    <span className={`obs-pill ${task.automated === true ? 'obs-pill-ok' : task.automated === false ? 'obs-pill-warn' : 'obs-pill-neutral'}`}>
                        {task.automated === true ? '全自动' : task.automated === false ? '含人工' : '未上报'}
                    </span>
                    <span className="obs-type-tag" title={task.taskType}>{TASK_TYPE_LABELS[task.taskType] || task.taskType}</span>
                    <span className="obs-task-meta">{task.workflowId || task.workflow?.id || '—'}</span>
                </div>
            </div>

            {loading && (
                <div className="obs-panel"><span className="obs-panel-note">正在加载该运行的工作流 / Trace / 指标…</span></div>
            )}
            {error && (
                <div className="obs-panel obs-detail-state-error">
                    <div className="obs-panel-title"><h3>无法加载该运行的业务观测数据</h3></div>
                    <p className="obs-panel-note">{error}</p>
                </div>
            )}

            {!loading && !error && ready && (
            <>
            <div className="obs-biz-kpis">
                <BizKpi label="E2E 时长" value={fmtMs(task.durationMs)} />
                <BizKpi label="步骤数" value={steps.length} />
                <BizKpi label="步骤成功率" value={steps.length ? `${Math.round(((steps.length - failedSteps) / steps.length) * 100)}%` : '—'} cls={failedSteps ? 'err' : 'ok'} sub={steps.length ? `${steps.length - failedSteps}/${steps.length}` : ''} />
                <BizKpi label="转人工步骤" value={manualSteps.length ? `${manualSteps.length} 步` : '无'} cls={manualSteps.length ? 'warn' : ''} sub={manualSteps.length ? manualSteps.map((s) => s.name).join('、') : '全程无人工介入'} />
                <BizKpi label="A2A-T 消息数" value={a2atMessages} />
                <BizKpi label="参与 Agent 数" value={allAgents.size} />
                <BizKpi label="token 消耗" value={fmtInt(tokenTotal)} sub={`输入 ${fmtInt(tokIn)} · 输出 ${fmtInt(tokOut)}`} />
            </div>

            <div className="obs-dim-tabs">
                {tabs.map(([k, l]) => (
                    <button key={k} className={`obs-dim-tab ${tab === k ? 'obs-dim-tab-active' : ''}`} onClick={() => setTab(k)}>{l}</button>
                ))}
            </div>

            {tab === 'workflow' && <WorkflowTab task={task} />}
            {tab === 'a2at' && <A2ATTab task={task} />}
            {tab === 'agents' && <AgentTab task={task} />}
            </>
            )}
        </div>
    );
}
