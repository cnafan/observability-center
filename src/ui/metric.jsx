import React from 'react';
import { useState } from 'react';
import { AGENT_LABELS, DIM_TABS } from '../lib/constants';
import { METRIC_GROUPS } from '../metric-catalog';
import { agentStats, fmtMs, fmtValue, shortAttrKey } from '../lib/format';
import { PromGraph, PromHistogram, PromLegend } from '../ui/charts';
import { AttrChip } from '../ui/common';
import { SignalValueList } from '../ui/dict';
import { metricAvailability, resolveMetricCharts, toHistogram, toLineChart } from '../services/metric-map';
import { breakdownFromShards, breakdownLabelOf, metricStatFromShards } from '../services/obs-adapter';

export function MetricContent({ dim, task, charts }) {
    const band = Number.isNaN(Date.parse(task.startedAt))
        ? null
        : { from: Date.parse(task.startedAt), to: Date.parse(task.startedAt) + task.durationMs };
    if (dim === 'workflow') {
        const m = task.metrics || {};
        const dur = m.taskDuration || {};
        return (
            <>
                <div className="obs-metric-grid">
                    <div className="obs-chip"><span className="obs-chip-value">{m.taskCount ?? '—'}</span><span className="obs-chip-label">任务计数 · task.count</span></div>
                    <div className="obs-chip"><span className="obs-chip-value">{fmtMs(dur.avg)}</span><span className="obs-chip-label">任务时长均值 · task.duration</span></div>
                    <div className="obs-chip"><span className="obs-chip-value">{fmtMs(dur.p95)}</span><span className="obs-chip-label">P95 任务时长</span></div>
                    <div className="obs-chip"><span className="obs-chip-value">{task.spanCount}</span><span className="obs-chip-label">Span 数</span></div>
                </div>
                <div className="obs-attr-row obs-attr-row-note">
                    <span className="obs-attr-row-label">task.duration / task.count 维度属性：</span>
                    <AttrChip k="extension.name" v="task-t" />
                    <AttrChip k="task.type" v={task.taskType} />
                    <AttrChip k="task.object" v={task.runId} />
                </div>
                {m.promql && (
                    <div className="obs-panel">
                        <div className="obs-panel-title"><span>PromQL（真实栈查询）</span></div>
                        <div className="obs-promql">
                            {m.promql.duration}<br />
                            {m.promql.count}
                        </div>
                    </div>
                )}
                <SignalValueList dim="workflow" task={task} charts={charts} band={band} />
            </>
        );
    }
    if (dim === 'agent') {
        const stats = agentStats(task);
        const total = Math.max(task.durationMs, 1);
        return (
            <>
                <div className="obs-metric-grid">
                    <div className="obs-chip"><span className="obs-chip-value">{stats.length}</span><span className="obs-chip-label">参与智能体</span></div>
                    <div className="obs-chip"><span className="obs-chip-value">{stats.filter((e) => e.errors > 0).length}</span><span className="obs-chip-label">异常智能体</span></div>
                    <div className="obs-chip"><span className="obs-chip-value">{stats.reduce((a, e) => a + e.messages, 0)}</span><span className="obs-chip-label">处理消息总数</span></div>
                </div>
                <div className="obs-panel">
                    <div className="obs-panel-title">
                        <span>智能体负载 · 按 Span 耗时占比</span>
                        <span className="obs-panel-note">总观测窗口 {fmtMs(total)}</span>
                    </div>
                    <table className="obs-ops-table">
                        <thead><tr><th>智能体</th><th>Span</th><th>处理消息</th><th>累计耗时</th><th>平均耗时</th><th>负载占比</th><th>异常</th></tr></thead>
                        <tbody>
                            {stats.map((e) => (
                                <tr key={e.service}>
                                    <td>
                                        <div className="obs-agent-cell">
                                            <span>{AGENT_LABELS[e.service] || e.service}</span>
                                            <AttrChip k="gen_ai.agent.name" v={e.service} />
                                        </div>
                                    </td>
                                    <td>{e.spans}</td>
                                    <td>{e.messages}</td>
                                    <td>{fmtMs(e.totalMs)}</td>
                                    <td>{fmtMs(e.avgMs)}</td>
                                    <td>
                                        <div className="obs-load">
                                            <div className="obs-load-bar"><span style={{ width: `${e.share}%` }} /></div>
                                            <span className="obs-load-num">{e.share}%</span>
                                        </div>
                                    </td>
                                    <td>{e.errors > 0 ? <span className="obs-pill obs-pill-err">{e.errors}</span> : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <SignalValueList dim="agent" task={task} charts={charts} band={band} />
            </>
        );
    }
    // A2A-T 消息（默认）
    const spans = task.trace?.spans || [];
    const m = task.metrics || {};
    const handled = spans.filter((s) => s.kind === 'SERVER');
    const sent = spans.filter((s) => s.kind === 'CLIENT' && s.operationName === 'SendMessage');
    const streamEvents = spans.filter((s) => s.operationName === 'SendStreamingMessage-event').length;
    const errCount = spans.filter((s) => s.status === 'error').length;
    const handledAvg = handled.length ? Math.round(handled.reduce((a, s) => a + s.durationMs, 0) / handled.length) : 0;
    return (
        <>
            <div className="obs-metric-grid">
                <div className="obs-chip"><span className="obs-chip-value">{handled.length}</span><span className="obs-chip-label">处理消息 · SendMessage(S)</span></div>
                <div className="obs-chip"><span className="obs-chip-value">{sent.length}</span><span className="obs-chip-label">发起消息 · SendMessage(C)</span></div>
                <div className="obs-chip"><span className="obs-chip-value">{fmtMs(handledAvg)}</span><span className="obs-chip-label">平均消息处理耗时</span></div>
                <div className="obs-chip"><span className="obs-chip-value">{streamEvents}</span><span className="obs-chip-label">流式事件 · streaming</span></div>
                <div className="obs-chip"><span className="obs-chip-value">{errCount}</span><span className="obs-chip-label">异常 span · error.type</span></div>
            </div>
            <div className="obs-panel">
                <div className="obs-panel-title">
                    <span>A2A 协议操作指标 · gen_ai.client.operation.duration</span>
                    <span className="obs-panel-note">单位 s</span>
                </div>
                <table className="obs-ops-table">
                    <thead><tr><th>操作</th><th>维度属性</th><th>次数</th><th>平均耗时</th></tr></thead>
                    <tbody>
                        {(m.operations || []).map((op) => (
                            <tr key={op.operation}>
                                <td>{op.operation}</td>
                                <td>
                                    <div className="obs-attr-row">
                                        <AttrChip k="operation.name" v={op.operation} />
                                        <AttrChip k="gen_ai.system" v="A2A" />
                                    </div>
                                </td>
                                <td>{op.count}</td>
                                <td>{op.avgDurationS} s</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <SignalValueList dim="message" task={task} charts={charts} band={band} />
        </>
    );
}

/** API 模式：直方图/计数器行的聚合展示值——histogram → avg（Σsum/Σcount）+ 观测次数；counter → 累计末值。 */
function aggregateDisplayValue(metricEntry, base, signals) {
    if (!base) return null;
    const unit = metricEntry.unit || '';
    const sums = (signals || []).filter((s) => s.metric === base + '_sum');
    const counts = (signals || []).filter((s) => s.metric === base + '_count');
    const lastOf = (s) => (s.samples && s.samples.length ? s.samples[s.samples.length - 1].value : 0);
    if (sums.length || counts.length) {
        const sumTotal = sums.reduce((a, s) => a + (lastOf(s) || 0), 0);
        const countTotal = counts.reduce((a, s) => a + (lastOf(s) || 0), 0);
        const avg = countTotal > 0 ? sumTotal / countTotal : null;
        return { display: avg == null ? null : fmtValue(unit, avg), count: countTotal };
    }
    const baseEntry = (signals || []).find((s) => s.metric === base);
    if (baseEntry && baseEntry.samples && baseEntry.samples.length) {
        const v = baseEntry.samples[baseEntry.samples.length - 1].value;
        return { display: fmtValue(unit, v), count: null };
    }
    return null;
}

export function MetricPromTab({ task, dataset, charts = null }) {
    const usingApi = !!charts;
    const mockCharts = dataset?.charts;
    const collection = dataset?.collection;
    const allMetrics = METRIC_GROUPS.flatMap((g) => g.metrics);
    const [expr, setExpr] = useState('gen_ai.agent.a2at.task.duration');
    const [view, setView] = useState('graph'); // graph | table
    const [dimFilter, setDimFilter] = useState('all');
    const metric = allMetrics.find((m) => m.name === expr) || allMetrics[0];
    const unit = metric?.unit || '';

    // 图表数据：API 模式按目录名映射到查询服务信号；模拟模式直接读预生成的 charts
    const resolved = usingApi ? resolveMetricCharts(metric?.name, charts) : null;
    const line = usingApi
        ? (resolved?.line ? toLineChart(resolved.base, resolved.line, metric?.unit) : null)
        : mockCharts?.lines?.[metric?.name];
    const hist = usingApi
        ? (resolved?.hist ? toHistogram(resolved.base, resolved.hist, metric?.unit) : null)
        : mockCharts?.histograms?.[metric?.name];
    const metricMissing = usingApi && resolved?.status !== 'ok';
    const breakdownLabel = usingApi ? breakdownLabelOf(metric?.name) : null;
    const breakdown = usingApi && resolved?.status === 'ok' && breakdownLabel
        ? breakdownFromShards(resolved.base, breakdownLabel, task.signals || []) : [];
    const maxAvg = Math.max(...breakdown.map((b) => b.avg), 0.0001);
    const stat = usingApi && resolved?.status === 'ok'
        ? metricStatFromShards(resolved.base, task.signals || []) : null;
    const breakdownLabelText = {
        'gen_ai.agent.a2a.operation.name': '操作类型',
        'gen_ai.agent.a2at.workflow.step': '工作流步骤',
        'gen_ai.agent.a2at.substep.name': '子步骤',
    }[breakdownLabel] || '维度';
    const availability = usingApi ? metricAvailability(allMetrics.map((m) => m.name), charts) : null;

    const band = Number.isNaN(Date.parse(task.startedAt))
        ? null
        : { from: Date.parse(task.startedAt), to: Date.parse(task.startedAt) + task.durationMs };
    const dimName = { message: 'A2A-T 消息', workflow: '协作工作流', agent: 'Agent' };
    const filtered = allMetrics.filter((m) => dimFilter === 'all' || m.dim === dimFilter);
    const allTaskSamples = (dataset?.tasks || []).flatMap((tk) => (tk.signals || [])
        .filter((s) => s.metric === metric?.name)
        .flatMap((s) => s.samples.map((sm) => ({ runId: tk.runId, value: sm.value, attributes: sm.attributes }))));
    // API 模式：当前任务的样本来自 detail task 的 signals（按基名匹配）
    const apiSamples = usingApi && resolved?.base
        ? (task.signals || []).filter((s) => s.metric === resolved.base || s.metric.startsWith(resolved.base + '_')).flatMap((s) => s.samples || [])
        : [];
    const tableSamples = usingApi
        ? apiSamples.map((sm) => ({ runId: task.runId, value: sm.value, attributes: sm.attributes }))
        : allTaskSamples;
    const rangeLabel = collection ? (collection.windowMin >= 60 ? `${collection.windowMin / 60}h` : `${collection.windowMin}m`) : '5m';

    return (
        <>
            <div className="obs-panel obs-prom-toolbar">
                <div className="obs-prom-toolbar-row">
                    <span className="obs-attr-row-label">观测信号选择：</span>
                    <select
                        className="obs-prom-input"
                        value={expr}
                        onChange={(e) => setExpr(e.target.value)}
                        aria-label="观测信号选择"
                        title="选择观测信号，图表即时刷新"
                    >
                        {DIM_TABS.map((t) => (
                            <optgroup key={t.key} label={t.label}>
                                {allMetrics.filter((m) => m.dim === t.key).map((m) => (
                                    <option key={m.name} value={m.name}>
                                        {m.name}{availability?.[m.name] === 'empty' ? '（当前窗口无数据）' : availability?.[m.name] === 'unsupported' ? '（接口未提供）' : availability?.[m.name] === 'unavailable' ? '（数据源不可用）' : ''}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                    <div className="obs-prom-meta">
                        <AttrChip k="采集周期" v={collection?.intervalSec ? `${collection.intervalSec}s` : '15s'} />
                        <AttrChip k="范围" v={rangeLabel} />
                        <span className="obs-panel-note">{usingApi ? 'Observability Query Service · OTLP histogram' : (collection?.storage || 'Prometheus / Thanos')}</span>
                    </div>
                </div>
            </div>

            <div className="obs-panel">
                <div className="obs-prom-panel-head">
                    <div className="obs-prom-panel-title">
                        <span className="obs-prom-expr">{expr}</span>
                        <span className="obs-prom-panel-sub">
                            {metric?.type === 'histogram' ? '直方图' : '计数器'} · 单位 {metric?.unit || '—'} · {line?.label}
                        </span>
                    </div>
                    <div className="obs-filter">
                        {[['graph', '图表'], ['table', '表格']].map(([v, label]) => (
                            <button
                                key={v}
                                type="button"
                                className={`obs-filter-btn ${view === v ? 'obs-filter-btn-active' : ''}`}
                                onClick={() => setView(v)}
                            >{label}</button>
                        ))}
                    </div>
                </div>
                {metric?.desc && <div className="obs-prom-desc">含义：{metric.desc}</div>}
                {view === 'graph' && metricMissing && (
                    <div className="obs-sig-none obs-prom-missing">
                        {resolved?.reason || '暂时无法获取指标数据'}。当前窗口无数据可能是场景未触发或信号未上报。
                    </div>
                )}
                {view === 'graph' && usingApi && !metricMissing && breakdownLabel && breakdown.length > 0 && (
                    <div className="obs-panel obs-metric-breakdown">
                        <div className="obs-panel-title">
                            <span>分解 · 按 {breakdownLabelText}</span>
                            <span className="obs-panel-note">条形 = avg（Σsum 末值 / Σcount 末值）· 标注调用次数</span>
                        </div>
                        {breakdown.map((row) => (
                            <div key={row.label} className="obs-metric-bar-row">
                                <span className="obs-metric-bar-label" title={row.label}>{row.label}</span>
                                <span className="obs-metric-bar-track">
                                    <span
                                        className="obs-metric-bar-fill"
                                        style={{ width: `${Math.max((row.avg / maxAvg) * 100, 1.5)}%` }}
                                    />
                                </span>
                                <span className="obs-metric-bar-val">
                                    {unit === 'ms' ? fmtMs(row.avg) : `${row.avg.toFixed(3)} ${unit || ''}`}
                                    {' · '}
                                    {row.count} 次
                                </span>
                            </div>
                        ))}
                    </div>
                )}
                {view === 'graph' && usingApi && !metricMissing && (!breakdownLabel || breakdown.length === 0) && stat && stat.avg != null && (
                    <div className="obs-metric-grid">
                        <div className="obs-chip">
                            <span className="obs-chip-value">{unit === 'ms' ? fmtMs(stat.avg) : `${stat.avg.toFixed(3)} ${unit || ''}`}</span>
                            <span className="obs-chip-label">平均耗时 · Σsum / Σcount</span>
                        </div>
                        <div className="obs-chip">
                            <span className="obs-chip-value">{stat.count ?? '—'}</span>
                            <span className="obs-chip-label">观测次数</span>
                        </div>
                        <div className="obs-chip">
                            <span className="obs-chip-value">{unit === 'ms' ? fmtMs(stat.sum) : `${(stat.sum ?? 0).toFixed(3)} ${unit || ''}`}</span>
                            <span className="obs-chip-label">Σsum 累计</span>
                        </div>
                    </div>
                )}
                {view === 'graph' && usingApi && !metricMissing && (!breakdownLabel || breakdown.length === 0) && stat && stat.value != null && (
                    <div className="obs-metric-grid">
                        <div className="obs-chip">
                            <span className="obs-chip-value">{fmtValue(metric?.unit, stat.value)}</span>
                            <span className="obs-chip-label">累计值（本次执行）</span>
                        </div>
                    </div>
                )}
                {view === 'graph' && usingApi && !metricMissing && (!breakdownLabel || breakdown.length === 0) && stat && stat.avg == null && stat.value == null && (
                    <div className="obs-sig-none obs-prom-missing">此运行在该时间窗口内没有该信号的采样点。</div>
                )}
                {view === 'graph' && !usingApi && line && metric?.type !== 'histogram' && (
                    <>
                        <div className="obs-prom-charts-grid">
                            <div className="obs-chart-cell">
                                <div className="obs-chart-cell-title">折线图 · {line.label}</div>
                                <PromGraph line={line} band={band} />
                            </div>
                        </div>
                        <PromLegend line={line} />
                    </>
                )}
                {view === 'graph' && !usingApi && hist && metric?.type === 'histogram' && (
                    <div className="obs-prom-charts-grid">
                        <div className="obs-chart-cell">
                            <div className="obs-chart-cell-title">直方图 · {hist.label}</div>
                            <PromHistogram hist={hist} />
                        </div>
                    </div>
                )}
                {view === 'table' && (
                    <table className="obs-ops-table obs-prom-table">
                        <thead><tr><th>任务</th><th>维度属性</th><th>值</th></tr></thead>
                        <tbody>
                            {tableSamples.map((r, i) => (
                                <tr key={i}>
                                    <td className="obs-prom-mono">{r.runId}</td>
                                    <td>
                                        <div className="obs-attr-row">
                                            {Object.entries(r.attributes || {}).map(([k, v]) => (
                                                <AttrChip key={k} k={shortAttrKey(k)} v={v} />
                                            ))}
                                        </div>
                                    </td>
                                    <td><span className="obs-sig-val">{fmtValue(metric?.unit, r.value)}</span></td>
                                </tr>
                            ))}
                            {!tableSamples.length && (
                                <tr><td colSpan="3" className="obs-sig-none">—（本任务未触发该信号）</td></tr>
                            )}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="obs-panel">
                <div className="obs-prom-panel-head">
                    <div className="obs-prom-panel-title">
                        <span className="obs-prom-expr">查询结果 · {allMetrics.length} 个信号</span>
                        <span className="obs-prom-panel-sub">点击行切换上方图表；按维度过滤</span>
                    </div>
                    <div className="obs-filter">
                        {[['all', '全部'], ...DIM_TABS.map((t) => [t.key, t.label])].map(([k, label]) => (
                            <button
                                key={k}
                                type="button"
                                className={`obs-filter-btn ${dimFilter === k ? 'obs-filter-btn-active' : ''}`}
                                onClick={() => setDimFilter(k)}
                            >{label}</button>
                        ))}
                    </div>
                </div>
                <table className="obs-ops-table obs-prom-table obs-prom-table-query">
                    <thead><tr><th>维度</th><th>指标</th><th>类型</th><th>单位</th><th>当前值（本任务）</th></tr></thead>
                    <tbody>
                        {filtered.map((m) => {
                            const base = usingApi ? resolveMetricCharts(m.name, charts).base : null;
                            const agg = usingApi ? aggregateDisplayValue(m, base, task.signals) : null;
                            const vals = (task.signals || [])
                                .filter((s) => (usingApi ? false : s.metric === m.name))
                                .flatMap((s) => s.samples || []);
                            const isSel = m.name === metric?.name;
                            return (
                                <tr
                                    key={m.name}
                                    className={`obs-prom-row ${isSel ? 'obs-prom-row-sel' : ''}`}
                                    onClick={() => setExpr(m.name)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => { if (e.key === 'Enter') setExpr(m.name); }}
                                >
                                    <td>{dimName[m.dim] || m.dim}</td>
                                    <td className="obs-prom-mono obs-prom-mname">{m.name}</td>
                                    <td>{m.type === 'histogram' ? '直方图' : '计数器'}</td>
                                    <td>{m.unit || '—'}</td>
                                    <td>
                                        {usingApi
                                            ? (agg
                                                ? <>
                                                    <span className="obs-sig-val">{agg.display}</span>
                                                    {agg.count != null && <span className="obs-sig-none" style={{ marginLeft: 6 }}>{agg.count} 次观测</span>}
                                                </>
                                                : <span className="obs-sig-none">未触发</span>)
                                            : vals.length
                                                ? vals.map((s, i) => <span key={i} className="obs-sig-val" style={{ marginRight: 10 }}>{fmtValue(m.unit, s.value)}</span>)
                                                : <span className="obs-sig-none">未触发</span>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/** 维度区块头（同一页签内纵向排布的维度分区）。 */
