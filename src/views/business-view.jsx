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
    return (
        <div className="obs-panel">
            <div className="obs-panel-title">
                <h3>{title}</h3>
                {note && <span className="obs-panel-note" style={{ margin: 0 }}>{note}</span>}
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
    for (const s of spans) {
        const v = s.tags?.['gen_ai.agent.a2at.substep.automated'];
        if (v !== undefined && s.service) agentAutomated[s.service] = v;
    }
    const stepsWithAuto = steps.map((s) => ({ ...s, automated: s.automated !== undefined ? s.automated : agentAutomated[s.owner] }));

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
                <BizKpi label="失败步骤数" value={failed} cls={failed ? 'err' : ''} />
                <BizKpi label="最慢步骤耗时" value={fmtMs(maxMs)} />
                <BizKpi label="步骤 token 消耗" value={fmtInt(tokAll)} sub={`输入 ${fmtInt(tokIn)} · 输出 ${fmtInt(tokOut)}`} />
                <BizKpi label="步骤成功率" value={n ? `${Math.round(((n - failed) / n) * 100)}%` : '—'} cls={failed ? 'warn' : 'ok'} sub={n ? `${n - failed}/${n}` : ''} />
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
        { title: 'Negotiation-T 协商', items: neg ? [{ result: neg.result, rounds: neg.rounds, inTok: 0, outTok: 0 }] : [], fail: (i) => i.result !== 'agree', failLabel: '被拒协商数', rateLabel: '协商成功率', dim: 'result', dimLabel: 'negotiation.result' },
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
        if (!opMap[op]) opMap[op] = { n: 0, err: 0, ms: 0, max: 0 };
        opMap[op].n++;
        if (s.status === 'error') opMap[op].err++;
        opMap[op].ms += s.durationMs;
        opMap[op].max = Math.max(opMap[op].max, s.durationMs);
    }
    const streamSpans = spans.filter((s) => s.operationName?.includes('SendStreamingMessage'));
    const pushSpans = spans.filter((s) => s.operationName === 'SendPushNotification');
    const callErrs = spans.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);

    return (
        <>
        <DimBlock name="A2A-T 扩展" note="带 extension.name 的 A2A-T 消息">
            <div className="obs-biz-kpis">
                <BizKpi label="A2A-T 消息数" value={total} />
                <BizKpi label="A2A-T 消息成功率" value={total ? `${Math.round(((total - failedCount) / total) * 100)}%` : '—'} cls={failedCount ? 'warn' : 'ok'} sub={total ? `${total - failedCount}/${total}` : ''} />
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
                                <span className={`obs-pill ${gn ? (gf ? 'obs-pill-warn' : 'obs-pill-ok') : 'obs-pill-neutral'}`}>{gn ? `${Math.round(((gn - gf) / gn) * 100)}%` : '—'}</span>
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
            {groups.filter((g) => g.items.length).length > 0 ? (
                <Panel title="按维度分解">
                    {groups.filter((g) => g.items.length).map((g) => {
                        const by = {};
                        g.items.forEach((i) => {
                            const v = by[i[g.dim]] = by[i[g.dim]] || { n: 0, f: 0, tok: 0 };
                            v.n++;
                            if (g.fail(i)) v.f++;
                            v.tok += 1000;
                        });
                        return (
                            <React.Fragment key={g.title}>
                                <div className="obs-section-title">{g.title} · 按 {g.dimLabel}</div>
                                <table className="obs-biz-table">
                                    <thead><tr><th>{g.dimLabel}</th><th className="num">数量</th><th className="num">{g.failLabel}</th><th className="num">{g.rateLabel}</th><th className="num">token</th></tr></thead>
                                    <tbody>
                                        {Object.entries(by).map(([k, v]) => (
                                            <tr key={k}>
                                                <td className="obs-prom-mono">{k}</td>
                                                <td className="num">{v.n}</td>
                                                <td className="num">{v.f}</td>
                                                <td className="num">{v.n ? `${Math.round(((v.n - v.f) / v.n) * 100)}%` : '—'} <span className="obs-cell-sub">({v.n - v.f}/{v.n})</span></td>
                                                <td className="num">{fmtInt(v.tok)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </React.Fragment>
                        );
                    })}
                </Panel>
            ) : <div className="obs-panel-note">该次执行没有 A2A-T 消息</div>}
        </DimBlock>

        <DimBlock name="A2A 协议操作" note="全部 A2A 协议 Span，含不带扩展的调用">
            <div className="obs-biz-kpis">
                <BizKpi label="协议调用数" value={spans.length} sub={`A2A-T 消息 ${spans.filter((s) => s.tags?.['gen_ai.agent.a2at.extension.name']).length}`} />
                <BizKpi label="调用错误率" value={spans.length ? `${(callErrs / spans.length * 100).toFixed(1)}%` : '—'} cls={callErrs ? 'err' : 'ok'} sub={spans.length ? `${callErrs} / ${spans.length} 出错` : ''} />
                <BizKpi label="流式事件数" value={streamSpans.length} />
                <BizKpi label="推送通知数" value={pushSpans.length} sub={pushSpans.filter((s) => s.status === 'error').length ? `${pushSpans.filter((s) => s.status === 'error').length} 条失败` : ''} />
                <BizKpi label="调用 token" value={fmtInt(tokIn + tokOut)} sub={`输入 ${fmtInt(tokIn)} · 输出 ${fmtInt(tokOut)}`} />
            </div>
            <div className="obs-biz-grid">
                <Panel title="按 operation.name">
                    <table className="obs-biz-table">
                        <thead><tr><th>操作</th><th className="num">调用数</th><th className="num">平均耗时</th><th className="num">最大耗时</th><th className="num">错误数</th><th className="num">错误率</th></tr></thead>
                        <tbody>
                            {Object.entries(opMap).map(([op, o]) => (
                                <tr key={op}>
                                    <td className="obs-prom-mono">{op}</td>
                                    <td className="num">{o.n}</td>
                                    <td className="num">{fmtMs(o.ms / o.n)}</td>
                                    <td className="num">{fmtMs(o.max)}</td>
                                    <td className="num">{o.err}</td>
                                    <td className="num">{(o.err / o.n * 100).toFixed(0)}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Panel>
                <Panel title="token 按提供方 / 模型">
                    <table className="obs-biz-table">
                        <thead><tr><th>provider / model</th><th className="num">输入</th><th className="num">输出</th><th className="num">合计</th></tr></thead>
                        <tbody>
                            {Object.entries(tokens.reduce((acc, t) => {
                                const k = t.model;
                                if (!acc[k]) acc[k] = { in: 0, out: 0 };
                                if (t.tokenType === 'input') acc[k].in += t.tokens;
                                else acc[k].out += t.tokens;
                                return acc;
                            }, {})).map(([k, v]) => (
                                <tr key={k}>
                                    <td className="obs-prom-mono">{k}</td>
                                    <td className="num">{fmtInt(v.in)}</td>
                                    <td className="num">{fmtInt(v.out)}</td>
                                    <td className="num">{fmtInt(v.in + v.out)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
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
        if (!agentMap[s.agent]) agentMap[s.agent] = { name: s.agent, substeps: [], owned: 0, ownedFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
        agentMap[s.agent].substeps.push(s);
        if (s.status === 'error') agentMap[s.agent].ownedFailed++;
    }
    for (const t of tokens) {
        if (!agentMap[t.agent]) agentMap[t.agent] = { name: t.agent, substeps: [], owned: 0, ownedFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
        if (t.tokenType === 'input') agentMap[t.agent].inTok += t.tokens;
        else agentMap[t.agent].outTok += t.tokens;
        agentMap[t.agent]._tokens.push(t);
    }
    for (const s of steps) {
        const a = agentMap[s.owner];
        if (a) { a.owned++; if (s.status === 'error') a.ownedFailed++; }
        else if (!agentMap[s.owner]) { agentMap[s.owner] = { name: s.owner, substeps: [], owned: 1, ownedFailed: s.status === 'error' ? 1 : 0, inTok: 0, outTok: 0, calls: [], _tokens: [] }; }
    }
    for (const s of spans) {
        if (!agentMap[s.service]) agentMap[s.service] = { name: s.service, substeps: [], owned: 0, ownedFailed: 0, inTok: 0, outTok: 0, calls: [], _tokens: [] };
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
            <table className="obs-biz-table">
                <thead><tr><th>Agent</th><th className="num">子步骤数</th><th className="num">失败子步骤数</th><th className="num">子步骤成功率</th><th className="num">子步骤耗时合计</th><th className="num">负责步骤数</th><th className="num">A2A 调用数</th><th className="num">token</th></tr></thead>
                <tbody>
                    {agents.map((a) => {
                        const sub = a.substeps.length;
                        const fail = a.substeps.filter((s) => s.status === 'error').length;
                        const tot = a.substeps.reduce((s, x) => s + x.durationMs, 0);
                        return (
                            <tr key={a.name} className={`selectable ${activeAgent?.name === a.name ? 'selected' : ''}`} onClick={() => setSelectedAgent(a.name)}>
                                <td><div className="obs-cell-main">{AGENT_LABELS[a.name] || a.name}</div></td>
                                <td className="num">{sub}</td>
                                <td className="num">{fail}</td>
                                <td className="num">{sub ? `${Math.round(((sub - fail) / sub) * 100)}%` : '—'} <span className="obs-cell-sub">({sub - fail}/{sub})</span></td>
                                <td className="num">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '160px' }}>
                                        <span className="obs-bar-track"><span className={`obs-bar ${fail ? 'obs-bar-err' : ''} obs-bar-in`} style={{ width: `${(tot / maxTotal * 100).toFixed(0)}%`, background: fail ? '#dc2626' : '#2563eb' }} /></span>
                                        <span className="obs-list-hint" style={{ whiteSpace: 'nowrap' }}>{fmtMs(tot)}</span>
                                    </div>
                                </td>
                                <td className="num">{a.owned}{a.ownedFailed ? ` <span className="obs-pill obs-pill-err">${a.ownedFailed} 失败</span>` : ''}</td>
                                <td className="num">{a.calls.length}</td>
                                <td className="num">{fmtInt(a.inTok + a.outTok)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </Panel>

        {activeAgent && <AgentDetail agent={activeAgent} spans={spans} />}
        </>
    );
}

function AgentDetail({ agent, spans }) {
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
        if (!byExt[ext]) byExt[ext] = { n: 0, err: 0 };
        byExt[ext].n++;
        if (s.status === 'error') byExt[ext].err++;
    }

    const byModel = {};
    for (const t of (agent._tokens || [])) {
        const k = t.model || 'unknown';
        if (!byModel[k]) byModel[k] = { in: 0, out: 0 };
        if (t.tokenType === 'input') byModel[k].in += t.tokens;
        else byModel[k].out += t.tokens;
    }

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
                <Panel title="各子步骤耗时">
                    {agent.substeps.length > 0 ? (
                        <div className="obs-biz-steps">
                            {agent.substeps.map((s, i) => (
                                <StepRow key={i} s={{ ...s, owner: s.agent, startOffsetMs: s.startOffsetMs }} idx={i}
                                    bar={msBar(s.durationMs / maxMs, s.status === 'error')}
                                    right={<>{fmtMs(s.durationMs)} <StatusPill status={s.status} /></>} />
                            ))}
                        </div>
                    ) : <div className="obs-sig-none">该 Agent 无子步骤记录</div>}
                </Panel>
                <Panel title="各子步骤 token">
                    {agent.substeps.length > 0 ? (
                        <div className="obs-biz-steps">
                            {agent.substeps.map((s, i) => {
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
                <Panel title="参与的 A2A 调用" note="按 extension.name">
                    {Object.keys(byExt).length > 0 ? (
                        <table className="obs-biz-table">
                            <thead><tr><th>extension.name</th><th className="num">调用数</th><th className="num">错误数</th></tr></thead>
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
    const wf = task.workflow || {};
    const steps = task.steps || [];
    const failedSteps = steps.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const tokenTotal = tokens.reduce((a, t) => a + t.tokens, 0);
    const ready = task && !task._summary;

    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);
    const agents = new Set(tokens.map((t) => t.agent));

    const spans = task.trace?.spans || [];
    const a2atMessages = spans.filter((s) => s.tags?.['gen_ai.agent.a2at.extension.name']).length
        + (task.negotiation ? 1 : 0) + (task.notification ? 1 : 0);
    const manualSteps = steps.filter((s) => s.automated === false);

    const tabs = [
        ['workflow', 'Workflow'],
        ['a2at', 'A2A-T'],
        ['agents', 'Agent 执行'],
    ];

    return (
        <div className="obs-body">
            <div className="obs-detail-head">
                <button type="button" className="obs-btn" onClick={onBack}><span>‹ 返回列表</span></button>
                <div className="obs-detail-title">
                    <span className="obs-task-name">{task.title}</span>
                    <span className="obs-task-meta">
                        {TASK_TYPE_LABELS[task.taskType] || task.taskType} · {task.runId} · {task.taskId} · 开始 {fmtTime(task.startedAt)}（{fmtAgo(task.startedAt)}）· 总耗时 {fmtMs(task.durationMs)}
                    </span>
                </div>
                <StatusPill status={wf.status || task.status} />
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
                <BizKpi label="步骤成功率" value={steps.length ? `${Math.round(((steps.length - failedSteps) / steps.length) * 100)}%` : '—'} cls={failedSteps ? 'warn' : 'ok'} sub={steps.length ? `${steps.length - failedSteps}/${steps.length}` : ''} />
                <BizKpi label="转人工步骤" value={manualSteps.length ? `${manualSteps.length} 步` : '无'} cls={manualSteps.length ? 'warn' : ''} sub={manualSteps.length ? manualSteps.map((s) => s.name).join('、') : '全程无人工介入'} />
                <BizKpi label="A2A-T 消息数" value={a2atMessages} />
                <BizKpi label="参与 Agent 数" value={agents.size} />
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
