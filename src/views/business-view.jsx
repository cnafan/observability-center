import React, { useState } from 'react';
import { agentLabel, taskTypeLabel, t, useLocale, workflowTitle } from '../i18n';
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

/** 自动化取值 → 文案键：true 全自动，false 含人工（步骤级显示为转人工），其余为未上报。 */
function automationKey(automated, stepLevel = false) {
    if (automated === true) return stepLevel ? 'common.auto.stepAuto' : 'common.auto.full';
    if (automated === false) return stepLevel ? 'common.auto.stepManual' : 'common.auto.manual';
    return 'common.auto.unreported';
}

/** 自动/转人工 徽章（workflow.step.automated / substep.automated 属性）。 */
function AutoBadge({ automated }) {
    const cls = automated === false ? 'obs-pill-warn' : 'obs-pill-neutral';
    return <span className={`obs-pill obs-pill-sm ${cls}`}>{t(automationKey(automated, true))}</span>;
}

/* ────────────────────────── Workflow Tab ────────────────────────── */

function SortSeg({ mode, onChange }) {
    const opts = [['time', 'bv.sort.byTime'], ['desc', 'bv.sort.desc'], ['asc', 'bv.sort.asc']];
    return (
        <div className="obs-subtabs">
            {opts.map(([k, key]) => (
                <button key={k} className={`obs-subtab ${mode === k ? 'obs-subtab-active' : ''}`} onClick={() => onChange(k)}>{t(key)}</button>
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
                )) : <tr><td colSpan={columns.length} className="obs-sig-none">{emptyText || t('bv.noData')}</td></tr>}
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
    const maxMs = Math.max(...steps.map((s) => s.durationMs), 1);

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

    const msSorted = sortSteps(steps, (s) => s.durationMs, msSort);
    const tokSorted = sortSteps(steps, (s) => stepTokMap[s.name] || 0, tokSort);

    return (
        <DimBlock name={t('bv.wf.title')} note={t('bv.wf.note')}>
            <div className="obs-biz-kpis">
                <BizKpi label={t('bv.wf.steps')} value={n} />
                <BizKpi label={t('bv.wf.failedSteps')} value={failed} cls={failed ? 'err' : 'ok'} />
                <BizKpi label={t('bv.wf.slowestStep')} value={fmtMs(maxMs)} />
                <BizKpi label={t('bv.wf.stepTokens')} value={fmtInt(tokAll)} sub={t('bv.kpi.tokenSub', { input: fmtInt(tokIn), output: fmtInt(tokOut) })} />
                <BizKpi label={t('bv.wf.stepSuccessRate')} value={n ? `${Math.round(((n - failed) / n) * 100)}%` : '—'} cls={failed ? 'err' : 'ok'} sub={n ? `${n - failed}/${n}` : ''} />
            </div>
            <div className="obs-biz-grid">
                <Panel title={t('bv.wf.stepDuration')} note={<SortSeg mode={msSort} onChange={setMsSort} />}>
                    <div className="obs-biz-steps">
                        {msSorted.map((s) => {
                            const i = steps.indexOf(s);
                            return (
                                <StepRow key={i} s={s} idx={i} bar={msBar(s.durationMs / maxMs, s.status === 'error')}
                                    right={<>{fmtMs(s.durationMs)} <StatusPill status={s.status} /></>} />
                            );
                        })}
                    </div>
                </Panel>
                <Panel title={t('bv.wf.stepTokenPanel')} note={<SortSeg mode={tokSort} onChange={setTokSort} />}>
                    <div className="obs-biz-steps">
                        {tokSorted.map((s) => {
                            const i = steps.indexOf(s);
                            const tok = stepTokMap[s.name] || 0;
                            const a = agentTokMap[s.owner] || { in: 0, out: 0 };
                            const sIn = a.in;
                            const sOut = a.out;
                            return (
                                <StepRow key={i} s={s} idx={i} bar={tokBar(sIn, sOut, maxTok, s.status === 'error')}
                                    right={<><b>{fmtInt(tok)}</b> <span className="obs-list-hint">({tokAll ? Math.round(tok / tokAll * 100) : 0}%)</span><div className="obs-cell-sub">{t('bv.inOut', { in: fmtInt(sIn), out: fmtInt(sOut) })}</div></>} />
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

    // titleKey / failLabelKey / rateLabelKey 是文案键，渲染时再翻译；
    // 判断类别一律用 key，不能依赖标题文案（标题会随语言变化）
    const groups = [
        { key: 'task', titleKey: 'bv.a2at.group.task', items: [{ status: task.status === 'success' ? 'completed' : 'failed', type: task.taskType, inTok: 0, outTok: 0 }], fail: (i) => i.status !== 'completed', failLabelKey: 'bv.a2at.failLabel.task', rateLabelKey: 'bv.a2at.rateLabel.task', dim: 'type', dimLabel: 'task.type' },
        { key: 'negotiation', titleKey: 'bv.a2at.group.negotiation', items: neg ? [{ result: neg.result, rounds: neg.rounds, inTok: 0, outTok: 0 }] : [], fail: (i) => i.result !== 'accepted', failLabelKey: 'bv.a2at.failLabel.negotiation', rateLabelKey: 'bv.a2at.rateLabel.negotiation', dim: 'result', dimLabel: 'negotiation.result' },
        { key: 'notification', titleKey: 'bv.a2at.group.notification', items: notif ? Array.from({ length: notif.count || 1 }, () => ({ result: 'sent', topic: notif.topic, inTok: 0, outTok: 0 })) : [], fail: (i) => i.result !== 'sent', failLabelKey: 'bv.a2at.failLabel.notification', rateLabelKey: 'bv.a2at.rateLabel.notification', dim: 'topic', dimLabel: 'notification.topic' },
        { key: 'authorization', titleKey: 'bv.a2at.group.authorization', items: Array.from({ length: preauthCount }, (_, i) => ({ result: i < execCount ? 'allowed' : 'denied', op: 'write', inTok: 0, outTok: 0 })), fail: (i) => i.result !== 'allowed', failLabelKey: 'bv.a2at.failLabel.authorization', rateLabelKey: 'bv.a2at.rateLabel.authorization', dim: 'op', dimLabel: 'authorization.policy.operation.type' },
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
    const pushFailed = pushSpans.filter((s) => s.status === 'error').length;
    const callErrs = serverSpans.filter((s) => s.status === 'error').length;
    const tokens = task.tokens || [];
    const tokIn = tokens.filter((t) => t.tokenType === 'input').reduce((a, t) => a + t.tokens, 0);
    const tokOut = tokens.filter((t) => t.tokenType === 'output').reduce((a, t) => a + t.tokens, 0);

    return (
        <>
        <DimBlock name={t('bv.a2at.title')} note={t('bv.a2at.note')}>
            <div className="obs-biz-kpis">
                <BizKpi label={t('bv.a2at.messages')} value={total} />
                <BizKpi label={t('bv.a2at.messageSuccessRate')} value={total ? `${Math.round(((total - failedCount) / total) * 100)}%` : '—'} cls={failedCount ? 'err' : 'ok'} sub={total ? `${total - failedCount}/${total}` : ''} />
                <BizKpi label={t('bv.a2at.negotiationRounds')} value={rounds} />
                <BizKpi label={t('bv.a2at.messageTokens')} value={fmtInt(tokIn + tokOut)} sub={t('bv.a2at.messageTokensSub', { input: fmtInt(tokIn), output: fmtInt(tokOut) })} />
            </div>
            <div className="obs-biz-grid obs-type-cards">
                {groups.map((g) => {
                    const gn = g.items.length;
                    const gf = g.items.filter(g.fail).length;
                    const title = t(g.titleKey);
                    return (
                        <div className="obs-biz-kpi" key={g.key}>
                            <div className="obs-type-card-head">
                                <span className="obs-type-card-title">{title}</span>
                                <span className={`obs-pill ${gn ? (gf ? 'obs-pill-err' : 'obs-pill-ok') : 'obs-pill-neutral'}`}>{gn ? `${Math.round(((gn - gf) / gn) * 100)}%` : '—'}</span>
                            </div>
                            <div className="obs-type-card-rows">
                                <div><span className="obs-list-hint">{t(g.failLabelKey)}</span> <b>{gf}</b> / {gn}</div>
                                <div><span className="obs-list-hint">{t('bv.a2at.tokenUsage')}</span> <b>{fmtInt(g.items.reduce((s, i) => s + (i.inTok || 0) + (i.outTok || 0), 0))}</b></div>
                                {g.key === 'negotiation' && <div><span className="obs-list-hint">{t('bv.a2at.avgRounds')}</span> <b>{gn ? (rounds / gn).toFixed(1) : '—'}</b></div>}
                            </div>
                        </div>
                    );
                })}
            </div>
            <Panel title={t('bv.a2at.byDimension')}>
                {groups.map((g) => {
                    const by = {};
                    g.items.forEach((i) => {
                        const v = by[i[g.dim]] = by[i[g.dim]] || { n: 0, f: 0, tok: 0, rounds: 0 };
                        v.n++;
                        if (g.fail(i)) v.f++;
                        v.tok += (i.inTok || 0) + (i.outTok || 0);
                        if (i.rounds) v.rounds += i.rounds;
                    });
                    const isNeg = g.key === 'negotiation';
                    const rows = Object.entries(by).map(([k, v]) => ({ k, ...v }));
                    const cols = [
                        { label: g.dimLabel, value: (r) => r.k, render: (r) => <span className="obs-prom-mono">{r.k}</span> },
                        { label: t('bv.a2at.count'), num: true, value: (r) => r.n, render: (r) => r.n },
                        ...(isNeg ? [{ label: t('bv.a2at.negotiationRoundsCol'), num: true, value: (r) => r.rounds, render: (r) => r.rounds }] : []),
                        { label: t(g.failLabelKey), num: true, value: (r) => r.f, render: (r) => r.f },
                        { label: t(g.rateLabelKey), num: true, value: (r) => r.n ? (r.n - r.f) / r.n : 0, render: (r) => <span style={{ color: r.n ? (r.f ? '#dc2626' : '#16a34a') : '' }}>{r.n ? Math.round(((r.n - r.f) / r.n) * 100) : '—'}% <span className="obs-cell-sub">({r.n - r.f}/{r.n})</span></span> },
                        { label: t('bv.a2at.tokenCol'), num: true, value: (r) => r.tok, render: (r) => fmtInt(r.tok) },
                    ];
                    return (
                        <React.Fragment key={g.key}>
                            <div className="obs-section-title">{t('bv.a2at.sectionByDim', { title: t(g.titleKey), dim: g.dimLabel })}</div>
                            <SortableTable columns={cols} rows={rows} />
                        </React.Fragment>
                    );
                })}
            </Panel>
        </DimBlock>

        <DimBlock name={t('bv.proto.title')} note={t('bv.proto.note')}>
            <div className="obs-biz-kpis">
                <BizKpi label={t('bv.proto.calls')} value={serverSpans.length} sub={t('bv.proto.callsSub', { n: serverSpans.filter((s) => s.tags?.['gen_ai.agent.a2at.extension.name']).length })} />
                <BizKpi label={t('bv.proto.errorRate')} value={serverSpans.length ? `${(callErrs / serverSpans.length * 100).toFixed(1)}%` : '—'} cls={callErrs ? 'err' : 'ok'} sub={serverSpans.length ? t('bv.proto.errorRateSub', { errors: callErrs, total: serverSpans.length }) : ''} />
                <BizKpi label={t('bv.proto.streamingEvents')} value={streamEventSpans.length} />
                <BizKpi label={t('bv.proto.firstEventLatency')} value={streamFirstLatency != null ? fmtMs(streamFirstLatency) : '—'} sub={streamFirstLatency != null ? t('bv.proto.firstEventLatencySub') : t('bv.proto.noStreaming')} />
                <BizKpi label={t('bv.proto.pushNotifications')} value={pushSpans.length} sub={pushFailed ? t('bv.proto.pushFailedSub', { n: pushFailed }) : ''} />
                <BizKpi label={t('bv.proto.callTokens')} value={fmtInt(tokIn + tokOut)} sub={t('bv.kpi.tokenSub', { input: fmtInt(tokIn), output: fmtInt(tokOut) })} />
            </div>
            <div className="obs-biz-grid">
                <Panel title={t('bv.proto.byOperation')}>
                    <SortableTable columns={[
                        { label: t('bv.proto.operation'), value: (r) => r.op, render: (r) => <span className="obs-prom-mono">{r.op}</span> },
                        { label: t('bv.proto.callCount'), num: true, value: (r) => r.n, render: (r) => r.n },
                        { label: t('bv.proto.avgDuration'), num: true, value: (r) => r.ms / r.n, render: (r) => fmtMs(r.ms / r.n) },
                        { label: t('bv.proto.maxDuration'), num: true, value: (r) => r.max, render: (r) => fmtMs(r.max) },
                        { label: t('bv.proto.errorCount'), num: true, value: (r) => r.err, render: (r) => r.err },
                        { label: t('bv.proto.errorRate'), num: true, value: (r) => r.err / r.n, render: (r) => <span style={{ color: r.err ? '#dc2626' : '#16a34a' }}>{(r.err / r.n * 100).toFixed(0)}%</span> },
                    ]} rows={Object.entries(opMap).map(([op, o]) => ({ op, ...o }))} emptyText={t('bv.proto.noSpanData')} />
                </Panel>
                <Panel title={t('bv.proto.tokensByModel')}>
                    <SortableTable columns={[
                        { label: 'provider / model', value: (r) => r.k, render: (r) => <span className="obs-prom-mono">{r.k}</span> },
                        { label: t('common.input'), num: true, value: (r) => r.in, render: (r) => fmtInt(r.in) },
                        { label: t('common.output'), num: true, value: (r) => r.out, render: (r) => fmtInt(r.out) },
                        { label: t('common.total'), num: true, value: (r) => r.in + r.out, render: (r) => fmtInt(r.in + r.out) },
                    ]} rows={Object.entries(tokens.reduce((acc, t) => {
                        const k = t.model;
                        if (!acc[k]) acc[k] = { in: 0, out: 0 };
                        if (t.tokenType === 'input') acc[k].in += t.tokens;
                        else acc[k].out += t.tokens;
                        return acc;
                    }, {})).map(([k, v]) => ({ k, ...v }))} emptyText={t('bv.proto.noTokenData')} />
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
            <span className="obs-dimblock-name">{t('bv.agent.allTitle')}</span>
            <span className="obs-dimblock-note">{t('bv.agent.allNote', { n: agents.length })}</span>
        </div>
        <div className="obs-biz-kpis">
            <BizKpi label={t('bv.agent.participating')} value={agents.length} />
            <BizKpi label={t('bv.agent.substepsTotal')} value={agents.reduce((a, r) => a + r.substeps.length, 0)} />
            <BizKpi label={t('bv.agent.failedSubstepsTotal')} value={agents.reduce((a, r) => a + r.substeps.filter((s) => s.status === 'error').length, 0)} />
            <BizKpi label={t('bv.agent.ownedStepsTotal')} value={agents.reduce((a, r) => a + r.owned, 0)} />
            <BizKpi label={t('bv.agent.a2aCallsTotal')} value={agents.reduce((a, r) => a + r.calls.length, 0)} />
            <BizKpi label={t('bv.agent.tokensTotal')} value={fmtInt(agents.reduce((a, r) => a + r.inTok + r.outTok, 0))} />
        </div>
        <Panel title={t('bv.agent.allPanel')} note={t('bv.agent.clickRowHint')}>
            <SortableTable
                columns={[
                    { label: 'Agent', value: (r) => r.a.name, render: (r) => <div className="obs-cell-main">{agentLabel(r.a.name)}</div> },
                    { label: t('bv.agent.substeps'), num: true, value: (r) => r.sub, render: (r) => r.sub },
                    { label: t('bv.agent.failedSubsteps'), num: true, value: (r) => r.fail, render: (r) => r.fail },
                    { label: t('bv.agent.substepSuccessRate'), num: true, value: (r) => r.sub ? (r.sub - r.fail) / r.sub : 0, render: (r) => <span style={{ color: r.sub ? (r.fail ? '#dc2626' : '#16a34a') : '' }}>{r.sub ? Math.round(((r.sub - r.fail) / r.sub) * 100) : '—'}%</span> },
                    { label: t('bv.agent.substepDurationTotal'), num: true, value: (r) => r.total, render: (r) => <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '160px' }}><span className="obs-bar-track"><span className={`obs-bar ${r.fail ? 'obs-bar-err' : ''} obs-bar-in`} style={{ width: `${(r.total / maxTotal * 100).toFixed(0)}%`, background: r.fail ? '#dc2626' : '#2563eb' }} /></span><span className="obs-list-hint" style={{ whiteSpace: 'nowrap' }}>{fmtMs(r.total)}</span></div> },
                    { label: t('bv.agent.ownedSteps'), num: true, value: (r) => r.a.owned, render: (r) => `${r.a.owned}${r.a.ownedFailed ? ` <span className="obs-pill obs-pill-err">${t('common.nFailed', { n: r.a.ownedFailed })}</span>` : ''}` },
                    { label: t('bv.agent.a2aCalls'), num: true, value: (r) => r.a.calls.length, render: (r) => r.a.calls.length },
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
        <DimBlock name={t('bv.agent.detailTitle', { name: agentLabel(agent.name) })} note={t('bv.agent.detailNote', { sub, fail })}>
            <div className="obs-biz-kpis">
                <BizKpi label={t('bv.agent.substeps')} value={sub} />
                <BizKpi label={t('bv.agent.substepSuccessRate')} value={sub ? `${Math.round(((sub - fail) / sub) * 100)}%` : '—'} cls={fail ? 'err' : 'ok'} sub={sub ? `${sub - fail}/${sub}` : ''} />
                <BizKpi label={t('bv.agent.substepTokens')} value={fmtInt(tokAll)} sub={t('bv.kpi.tokenSub', { input: fmtInt(agent.inTok), output: fmtInt(agent.outTok) })} />
                <BizKpi label={t('bv.agent.ownedSteps')} value={agent.ownedFailed ? t('bv.agent.ownedStepsValue', { owned: agent.owned, failed: agent.ownedFailed }) : `${agent.owned}`} />
                <BizKpi label={t('bv.agent.a2aCalls')} value={agent.calls.length} />
            </div>
            <div className="obs-biz-grid">
                <Panel title={t('bv.agent.substepDurationPanel')} note={<SortSeg mode={msSort} onChange={setMsSort} />}>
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
                    ) : <div className="obs-sig-none">{t('bv.agent.noSubsteps')}</div>}
                </Panel>
                <Panel title={t('bv.agent.substepTokenPanel')} note={<SortSeg mode={tokSort} onChange={setTokSort} />}>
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
                                        right={<><b>{fmtInt(sTok)}</b> <span className="obs-list-hint">({tokAll ? Math.round(sTok / tokAll * 100) : 0}%)</span><div className="obs-cell-sub">{t('bv.inOut', { in: fmtInt(sIn), out: fmtInt(sOut) })}</div></>} />
                                );
                            })}
                        </div>
                    ) : <div className="obs-sig-none">{t('bv.agent.noSubsteps')}</div>}
                </Panel>
            </div>
            <div className="obs-biz-grid">
                <Panel title={t('bv.agent.a2aCallsPanel')} note={t('bv.agent.a2aCallsNote')}>
                    {Object.keys(byExt).length > 0 ? (
                        <table className="obs-biz-table">
                            <thead><tr><th>{t('bv.agent.extOperation')}</th><th className="num">{t('bv.agent.callCount')}</th><th className="num">{t('bv.agent.errorCount')}</th></tr></thead>
                            <tbody>
                                {Object.entries(byExt).map(([k, v]) => (
                                    <tr key={k}><td className="obs-prom-mono">{k}</td><td className="num">{v.n}</td><td className="num">{v.err}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <div className="obs-sig-none">{t('bv.agent.noA2aCalls')}</div>}
                </Panel>
                <Panel title={t('bv.agent.tokensByModel')}>
                    {Object.keys(byModel).length > 0 ? (
                        <table className="obs-biz-table">
                            <thead><tr><th>{t('bv.agent.model')}</th><th className="num">{t('common.input')}</th><th className="num">{t('common.output')}</th><th className="num">{t('common.total')}</th></tr></thead>
                            <tbody>
                                {Object.entries(byModel).map(([k, v]) => (
                                    <tr key={k}><td className="obs-prom-mono">{k}</td><td className="num">{fmtInt(v.in)}</td><td className="num">{fmtInt(v.out)}</td><td className="num">{fmtInt(v.in + v.out)}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <div className="obs-sig-none">{t('bv.agent.noTokens')}</div>}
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
    // 订阅语言变化：门户切换语言时整页重新渲染
    const locale = useLocale();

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
        ['workflow', 'bv.tab.workflow'],
        ['a2at', 'bv.tab.a2at'],
        ['agents', 'bv.tab.agents'],
    ];
    const typeName = taskTypeLabel(task.taskType);

    return (
        <div className="obs-body">
            <div className="obs-detail-head obs-biz-head">
                <button type="button" className="obs-btn" onClick={onBack}><span>{t('bv.back')}</span></button>
                <span className="obs-task-meta">
                    {t('bv.started', { type: typeName, time: fmtTime(task.startedAt), ago: fmtAgo(task.startedAt, t) })}
                </span>
                <div className="obs-biz-head-tags">
                    <span className="obs-btn obs-task-action obs-task-action-biz obs-biz-head-name">{workflowTitle(task)}</span>
                    <StatusPill status={task.status} />
                    <span className={`obs-pill ${task.automated === true ? 'obs-pill-ok' : task.automated === false ? 'obs-pill-warn' : 'obs-pill-neutral'}`}>
                        {t(automationKey(task.automated))}
                    </span>
                    <span className="obs-type-tag" title={task.taskType}>{typeName}</span>
                    <span className="obs-task-meta">{task.workflowId || task.workflow?.id || '—'}</span>
                </div>
            </div>

            {loading && (
                <div className="obs-panel"><span className="obs-panel-note">{t('bv.loading')}</span></div>
            )}
            {error && (
                <div className="obs-panel obs-detail-state-error">
                    <div className="obs-panel-title"><h3>{t('bv.loadFailed')}</h3></div>
                    <p className="obs-panel-note">{error}</p>
                </div>
            )}

            {!loading && !error && ready && (
            <>
            <div className="obs-biz-kpis">
                <BizKpi label={t('bv.kpi.e2e')} value={fmtMs(task.durationMs)} />
                <BizKpi label={t('bv.kpi.steps')} value={steps.length} />
                <BizKpi label={t('bv.kpi.stepSuccessRate')} value={steps.length ? `${Math.round(((steps.length - failedSteps) / steps.length) * 100)}%` : '—'} cls={failedSteps ? 'err' : 'ok'} sub={steps.length ? `${steps.length - failedSteps}/${steps.length}` : ''} />
                <BizKpi label={t('bv.kpi.manualSteps')} value={manualSteps.length ? t('bv.kpi.manualStepsValue', { n: manualSteps.length }) : t('bv.kpi.manualStepsNone')} cls={manualSteps.length ? 'warn' : ''} sub={manualSteps.length ? manualSteps.map((s) => s.name).join(locale === 'zh' ? '、' : ', ') : t('bv.kpi.manualStepsNoneSub')} />
                <BizKpi label={t('bv.kpi.a2atMessages')} value={a2atMessages} />
                <BizKpi label={t('bv.kpi.agents')} value={allAgents.size} />
                <BizKpi label={t('bv.kpi.tokenUsage')} value={fmtInt(tokenTotal)} sub={t('bv.kpi.tokenSub', { input: fmtInt(tokIn), output: fmtInt(tokOut) })} />
            </div>

            <div className="obs-dim-tabs">
                {tabs.map(([k, key]) => (
                    <button key={k} className={`obs-dim-tab ${tab === k ? 'obs-dim-tab-active' : ''}`} onClick={() => setTab(k)}>{t(key)}</button>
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
