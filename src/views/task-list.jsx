import React, { useMemo, useState } from 'react';
import { TASK_TYPE_LABELS } from '../lib/constants';
import { fmtAgo, fmtMs, fmtTime } from '../lib/format';
import { explainNetworkError, summarizeNetworkError } from '../lib/net-error';
import { BizKpi, StatusPill } from '../ui/common';
import { IconRefresh } from '../ui/icons';
import { useResizableColumns } from '../hooks/useResizableColumns';

/** 执行列表的列：表头与数据行共用，顺序即渲染顺序。 */
const COLUMNS = [
    { key: 'task', label: '工作流名称', track: 'minmax(220px, 1.2fr)' },
    { key: 'type', label: '类型', track: 'max-content' },
    { key: 'status', label: '状态', track: 'max-content' },
    { key: 'time', label: '开始时间', track: 'max-content' },
    { key: 'duration', label: '耗时', track: 'max-content' },
    { key: 'steps', label: '步骤数', track: 'max-content' },
    { key: 'automated', label: '自动化', track: 'max-content' },
    { key: 'token', label: 'token', track: 'max-content' },
    { key: 'actions', label: '操作', track: 'max-content' },
];
const COLUMN_KEYS = COLUMNS.map((column) => column.key);
const COLUMN_STORAGE_KEY = 'openan.observation-center.task-list.columns';

function buildGridTemplate(widths) {
    return COLUMNS.map((column) => (widths[column.key] ? `${widths[column.key]}px` : column.track)).join(' ');
}

function fmtInt(n) { return Math.round(n).toLocaleString('zh-CN'); }

const PERIOD_TYPES = [
    { key: 'day', label: '日' },
    { key: 'week', label: '周' },
    { key: 'month', label: '月' },
    { key: 'quarter', label: '季' },
    { key: 'year', label: '年' },
];
/** 周期下拉框至少展示的周期数（含当前周期）。 */
const MIN_PERIODS = 4;

const pad = (n) => String(n).padStart(2, '0');

function periodKeyOf(type, date) {
    const d = new Date(date);
    if (type === 'day') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if (type === 'week') { const onejan = new Date(d.getFullYear(), 0, 1); const week = Math.ceil(((d - onejan) / 86400000 + onejan.getDay() + 1) / 7); return `${d.getFullYear()}-W${pad(week)}`; }
    if (type === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (type === 'quarter') return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
    if (type === 'year') return `${d.getFullYear()}`;
    return '';
}

function periodStart(type, date) {
    const d = new Date(date);
    if (type === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (type === 'week') { const day = d.getDay() || 7; const start = new Date(d); start.setDate(d.getDate() - day + 1); start.setHours(0, 0, 0, 0); return start; }
    if (type === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
    if (type === 'quarter') return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
    if (type === 'year') return new Date(d.getFullYear(), 0, 1);
    return d;
}

function periodEnd(type, date) {
    const d = new Date(date);
    if (type === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    if (type === 'week') { const day = d.getDay() || 7; const start = new Date(d); start.setDate(d.getDate() - day + 1); start.setHours(0, 0, 0, 0); return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7); }
    if (type === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1);
    if (type === 'quarter') return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 1);
    if (type === 'year') return new Date(d.getFullYear() + 1, 0, 1);
    return d;
}

function fmtDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/** 趋势图 X 轴两端的刻度文字，随周期类型变化。 */
function xAxisLabels(type, period) {
    const md = (d) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const last = new Date(period.end.getTime() - 1);
    if (type === 'day') return ['00:00', '23:00'];
    if (type === 'week') return ['周一', '周日'];
    if (type === 'month' || type === 'quarter') return [md(period.start), md(last)];
    if (type === 'year') return ['1月', '12月'];
    return ['', ''];
}

function periodMeta(type, date) {
    const now = new Date();
    const start = periodStart(type, date);
    const end = periodEnd(type, date);
    const done = now >= end;
    const range = done ? `${fmtDate(start)} ~ ${fmtDate(new Date(end - 86400000))}` : `${fmtDate(start)} ~ 至今`;
    let progress = '';
    if (!done) {
        const total = end - start;
        const elapsed = now - start;
        const pct = Math.max(0, Math.min(1, elapsed / total));
        if (type === 'day') { const hours = Math.floor(pct * 24); progress = `进行中 · 已过 ${hours} / 24 小时`; }
        else if (type === 'week') { const days = Math.floor(pct * 7); progress = `进行中 · 已过 ${days} / 7 天`; }
        else if (type === 'month') { const days = Math.floor(pct * 30); progress = `进行中 · 已过 ${days} / 30 天`; }
        else if (type === 'quarter') { const months = Math.floor(pct * 3); progress = `进行中 · 已过 ${months} / 3 月`; }
        else if (type === 'year') { const months = Math.floor(pct * 12); progress = `进行中 · 已过 ${months} / 12 月`; }
    }
    return { start, end, done, range, progress };
}

function keyToDate(key, type) {
    if (type === 'day') return new Date(key + 'T00:00:00');
    if (type === 'month') return new Date(key + '-01T00:00:00');
    if (type === 'year') return new Date(key + '-01-01T00:00:00');
    if (type === 'week') { const m = key.match(/^(\d{4})-W(\d{2})$/); if (m) { const onejan = new Date(Number(m[1]), 0, 1); return new Date(Number(m[1]), 0, 1 + (Number(m[2]) - 1) * 7 + (1 - (onejan.getDay() || 7))); } return new Date(); }
    if (type === 'quarter') { const m = key.match(/^(\d{4})-Q(\d)$/); if (m) return new Date(Number(m[1]), (Number(m[2]) - 1) * 3, 1); return new Date(); }
    return new Date();
}

function buildPeriods(allTasks, type) {
    const set = new Set();
    const nowKey = periodKeyOf(type, new Date());
    set.add(nowKey);
    for (const t of allTasks) {
        if (!t.startedAt) continue;
        set.add(periodKeyOf(type, t.startedAt));
    }
    // 下拉框至少保留 MIN_PERIODS 个周期：当前周期和从它往前连续推的 3 个周期始终在列，即使这些周期没有数据
    let cursor = nowKey;
    for (let i = 1; i < MIN_PERIODS; i++) {
        const prevKey = prevPeriodKey(type, keyToDate(cursor, type));
        if (!prevKey || prevKey === cursor) break;
        set.add(prevKey);
        cursor = prevKey;
    }
    const keys = [...set].sort().reverse();
    const nowMeta = periodMeta(type, new Date());
    return keys.map((key) => {
        const isCurrent = key === nowKey;
        const s = isCurrent ? nowMeta.start : periodStart(type, keyToDate(key, type));
        const e = isCurrent ? nowMeta.end : periodEnd(type, keyToDate(key, type));
        let range, progress;
        if (isCurrent) {
            range = nowMeta.range;
            progress = nowMeta.progress;
        } else {
            range = `${fmtDate(s)} ~ ${fmtDate(new Date(e - 86400000))}`;
            progress = '';
        }
        return { key, label: key, done: isCurrent ? nowMeta.done : true, range, progress, start: s, end: e };
    });
}

function inPeriod(task, type, periodKey) {
    return periodKeyOf(type, task.startedAt) === periodKey;
}

function prevPeriodKey(type, date) {
    const d = new Date(date);
    if (type === 'day') return periodKeyOf(type, new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
    if (type === 'week') return periodKeyOf(type, new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7));
    if (type === 'month') return periodKeyOf(type, new Date(d.getFullYear(), d.getMonth() - 1, 1));
    if (type === 'quarter') return periodKeyOf(type, new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 - 3, 1));
    if (type === 'year') return periodKeyOf(type, new Date(d.getFullYear() - 1, 0, 1));
    return '';
}

function computeMetrics(tasks) {
    const total = tasks.length;
    const okCount = tasks.filter((t) => t.status !== 'error').length;
    const errCount = total - okCount;
    const successRate = total ? (okCount / total) * 100 : 0;
    const automated = tasks.filter((t) => t.automated !== false).length;
    const automationRate = total ? (automated / total) * 100 : 0;
    const durs = tasks.map((t) => t.durationMs || 0).sort((a, b) => a - b);
    const p95 = durs.length ? durs[Math.min(durs.length - 1, Math.floor(durs.length * 0.95))] : 0;
    const tokenTotal = tasks.reduce((a, t) => a + (t.tokens || []).reduce((s, x) => s + x.tokens, 0), 0);
    const perWfToken = total ? tokenTotal / total : 0;
    return { total, successRate, automationRate, p95, perWfToken };
}

/** 趋势折线图：本期实线 + 上期虚线，可选 SLO 阈值线（与参考 HTML 的 lineChart 一致）。 */
function LineChart({ cur, prev, fmtY, threshold }) {
    const w = 320, h = 130;
    const all = [...cur, ...prev].filter((v) => v != null);
    // 无数据时仍按同一画幅渲染：期内趋势卡片是对左侧「按工作流类型」卡片限高的基准，高度不能随数据有无而变
    const empty = all.length === 0;
    let min = empty ? 0 : Math.min(...all), max = empty ? 1 : Math.max(...all);
    if (threshold != null) { min = Math.min(min, threshold); max = Math.max(max, threshold); }
    const p = (max - min) * 0.15 || 1;
    min -= p; max += p;
    const n = cur.length;
    const x = (i) => 8 + (i / Math.max(1, n - 1)) * (w - 16);
    const y = (v) => h - 18 - ((v - min) / (max - min)) * (h - 30);
    const path = (arr) => { let d = ''; arr.forEach((v, i) => { if (v != null) d += `${d ? ' L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; }); return d; };
    return (
        <svg className="obs-chart-svg" viewBox={`0 0 ${w} ${h}`}>
            {[0, 0.5, 1].map((t) => {
                const v = min + (max - min) * t;
                return (
                    <g key={t}>
                        <line x1="8" x2={w - 8} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.15" />
                        <text x={w - 8} y={y(v) - 3} textAnchor="end" fontSize="10" fillOpacity="0.5">{empty ? '' : fmtY(v)}</text>
                    </g>
                );
            })}
            {empty && <text x={w / 2} y={h / 2} textAnchor="middle" fontSize="12" fillOpacity="0.5">无数据</text>}
            {!empty && threshold != null && (
                <>
                    <line x1="8" x2={w - 8} y1={y(threshold)} y2={y(threshold)} stroke="#d97706" strokeDasharray="4 3" />
                    <text x="12" y={y(threshold) - 3} fontSize="10" fill="#d97706">SLO {threshold}%</text>
                </>
            )}
            {!empty && <path d={path(prev)} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="3 3" />}
            {!empty && <path d={path(cur)} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" />}
        </svg>
    );
}

/** 把周期内的任务按时间等分成 points 个桶，逐桶算指标，形成趋势序列。 */
function buildTrend(taskList, type, period, metric, points) {
    const start = period.start.getTime(), end = period.end.getTime();
    const buckets = Array.from({ length: points }, () => []);
    for (const t of taskList) {
        const ts = new Date(t.startedAt).getTime();
        if (!Number.isFinite(ts)) continue;
        const idx = Math.min(points - 1, Math.max(0, Math.floor(((ts - start) / (end - start)) * points)));
        buckets[idx].push(t);
    }
    const now = Date.now();
    return buckets.map((b, i) => {
        const bucketEnd = start + ((i + 1) / points) * (end - start);
        if (bucketEnd > now && b.length === 0) return null;
        return computeMetrics(b)[metric];
    });
}

const TREND_POINTS = { day: 24, week: 7, month: 30, quarter: 13, year: 12 };
const SLO = 99;

function DeltaPill({ cur, prev, unit, good, showPrev = true, prevFmt = (v) => fmtInt(Math.round(v)) }) {    if (!prev) {
        return (
            <>
                <span className="obs-pill obs-pill-neutral">— —</span>
                {showPrev && <span className="obs-list-hint">上期 {prevFmt(0)}</span>}
            </>
        );
    }
    const dir = cur > prev ? 'up' : cur < prev ? 'down' : 'flat';
    let text;
    if (dir === 'flat') {
        text = '— 0';
    } else if (unit === 'pp') {
        text = `${dir === 'up' ? '+' : '−'}${Math.abs(cur - prev).toFixed(1)} pp`;
    } else if (unit === 'pct') {
        text = `${dir === 'up' ? '+' : '−'}${Math.abs((cur - prev) / prev * 100).toFixed(1)}%`;
    } else {
        text = `${dir === 'up' ? '+' : '−'}${fmtInt(Math.abs(cur - prev))}`;
    }
    const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '—';
    const quality = good === 'neutral' || dir === 'flat' ? 'neutral' : (dir === good ? 'ok' : 'err');
    return (
        <>
            <span className={`obs-pill obs-pill-${quality}`}>{arrow} {text}</span>
            {showPrev && <span className="obs-list-hint">上期 {prevFmt(prev)}</span>}
        </>
    );
}

export function TaskListView({ loading, error, dataset, onOpen, onOpenBusiness, onReload }) {
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [autoFilter, setAutoFilter] = useState('all');
    const [periodType, setPeriodType] = useState('day');
    const [periodKey, setPeriodKey] = useState('');
    const { widths, onHandlePointerDown, onHandlePointerMove, onHandlePointerUp, resetColumn, resetAll } =
        useResizableColumns(COLUMN_STORAGE_KEY, COLUMN_KEYS);
    const gridTemplate = useMemo(() => buildGridTemplate(widths), [widths]);
    const hasCustomWidths = Object.keys(widths).length > 0;
    const allTasks = (dataset?.tasks || []).slice();

    const periods = useMemo(() => buildPeriods(allTasks, periodType), [allTasks, periodType]);
    const currentPeriod = periods.find((p) => p.key === periodKey) || periods[0] || { key: '', label: '' };

    const tasks = useMemo(() => allTasks.filter((t) => inPeriod(t, periodType, currentPeriod.key)), [allTasks, periodType, currentPeriod]);

    const prevKey = useMemo(() => prevPeriodKey(periodType, keyToDate(currentPeriod.key, periodType)), [periodType, currentPeriod]);
    const prevTasks = useMemo(() => allTasks.filter((t) => inPeriod(t, periodType, prevKey)), [allTasks, periodType, prevKey]);

    const cur = computeMetrics(tasks);
    const prev = computeMetrics(prevTasks);

    const trendTasks = useMemo(() => typeFilter === 'all' ? tasks : tasks.filter((t) => t.taskType === typeFilter), [tasks, typeFilter]);
    const prevTrendTasks = useMemo(() => typeFilter === 'all' ? prevTasks : prevTasks.filter((t) => t.taskType === typeFilter), [prevTasks, typeFilter]);
    const [xLeft, xRight] = xAxisLabels(periodType, currentPeriod);

    const taskTypes = useMemo(() => {
        const curMap = {};
        const prevMap = {};
        for (const t of tasks) {
            const tt = t.taskType || 'unknown';
            if (!curMap[tt]) curMap[tt] = [];
            curMap[tt].push(t);
        }
        for (const t of prevTasks) {
            const tt = t.taskType || 'unknown';
            if (!prevMap[tt]) prevMap[tt] = [];
            prevMap[tt].push(t);
        }
        return Object.entries(curMap).map(([tt, list]) => ({
            key: tt,
            name: TASK_TYPE_LABELS[tt] || tt,
            ...computeMetrics(list),
            prev: computeMetrics(prevMap[tt] || []),
        })).sort((a, b) => b.total - a.total);
    }, [tasks, prevTasks]);

    const total = cur.total;

    // 状态筛选的三类互斥：成功 / 失败 / 已取消（未上报自动化的执行只归在「全部」里）
    const filtered = tasks.filter((t) => {
        if (statusFilter === 'ok' && (t.status === 'error' || t.status === 'cancelled')) return false;
        if (statusFilter === 'error' && t.status !== 'error') return false;
        if (statusFilter === 'cancelled' && t.status !== 'cancelled') return false;
        if (autoFilter === 'auto' && t.automated !== true) return false;
        if (autoFilter === 'manual' && t.automated !== false) return false;
        if (typeFilter !== 'all' && t.taskType !== typeFilter) return false;
        return true;
    });

    return (
        <div className="obs-body">
            {loading && !dataset && (
                <div className="obs-list-empty"><div className="obs-spinner" /><p>正在加载协作任务轨迹…</p></div>
            )}
            {error && !dataset && (
                <div className="obs-list-empty">
                    <p className="obs-error-title">协作任务数据加载失败</p>
                    <p className="obs-panel-note">{summarizeNetworkError(error)}</p>
                    {explainNetworkError(error).length > 0 && (
                        <ul className="obs-detail-hint">
                            {explainNetworkError(error).map((h, i) => <li key={i}>{h}</li>)}
                        </ul>
                    )}
                    <button type="button" className="obs-btn obs-btn-primary" onClick={onReload}><IconRefresh /><span>重试</span></button>
                </div>
            )}
            {dataset && (
                <>
                <div className="obs-list-tools">
                    <div className="obs-filter">
                        {PERIOD_TYPES.map((pt) => (
                            <button key={pt.key} type="button" className={`obs-filter-btn ${periodType === pt.key ? 'obs-filter-btn-active' : ''}`} onClick={() => { setPeriodType(pt.key); const ps = buildPeriods(allTasks, pt.key); setPeriodKey(ps[0]?.key || ''); }}>{pt.label}</button>
                        ))}
                    </div>
                    <select className="obs-select" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)}>
                        {periods.map((p) => <option key={p.key} value={p.key}>{p.label}{p.done ? '' : '（进行中）'}</option>)}
                    </select>
                    <div className="obs-list-tools" style={{ margin: 0, gap: '8px' }}>
                        <span className="obs-task-meta">{currentPeriod.range || ''}</span>
                        {currentPeriod.done
                            ? <span className="obs-status-text obs-status-ready">已完成</span>
                            : <>
                                <span className="obs-status-text obs-status-loading">{currentPeriod.progress}</span>
                                <span className="obs-list-hint">环比为上期同期</span>
                              </>}
                    </div>
                </div>
                <div className="obs-biz-kpis">
                    <BizKpi label="工作流执行次数" value={fmtInt(cur.total)} sub={<DeltaPill cur={cur.total} prev={prev.total} good="neutral" />} />
                    <BizKpi label="业务成功率" value={`${cur.successRate.toFixed(1)}%`} sub={<DeltaPill cur={cur.successRate} prev={prev.successRate} unit="pp" good="up" prevFmt={(v) => `${v.toFixed(1)}%`} />} />
                    <BizKpi label="自动化率" value={`${cur.automationRate.toFixed(1)}%`} sub={<DeltaPill cur={cur.automationRate} prev={prev.automationRate} unit="pp" good="up" prevFmt={(v) => `${v.toFixed(1)}%`} />} />
                    <BizKpi label="E2E 时长 p95" value={fmtMs(cur.p95)} sub={<DeltaPill cur={cur.p95} prev={prev.p95} unit="pct" good="down" prevFmt={(v) => fmtMs(Math.round(v))} />} />
                    <BizKpi label="每工作流 token 成本" value={fmtInt(cur.perWfToken)} sub={<DeltaPill cur={cur.perWfToken} prev={prev.perWfToken} unit="pct" good="down" />} />
                </div>

                <div className="obs-biz-grid obs-type-trend">
                    <div className="obs-type-col">
                    <div className="obs-panel obs-type-panel">
                        <div className="obs-panel-title"><h3>按工作流类型</h3><span className="obs-panel-note" style={{ margin: 0 }}>成功率 / 自动化率变化为百分点，E2E / token 为相对百分比</span></div>
                        <div className="obs-type-scroll">
                        <table className="obs-biz-table obs-type-table">
                            <thead><tr>
                                <th>工作流类型</th>
                                <th className="num">执行次数</th>
                                <th className="num">成功率</th>
                                <th className="num">自动化率</th>
                                <th className="num">E2E p95</th>
                                <th className="num">token 成本</th>
                            </tr></thead>
                            <tbody>
                                <tr className={`selectable ${typeFilter === 'all' ? 'selected' : ''}`} onClick={() => setTypeFilter('all')}>
                                    <td><div className="obs-cell-main">全部类型</div></td>
                                    <td className="num"><div className="obs-cell-main">{fmtInt(cur.total)}</div><DeltaPill cur={cur.total} prev={prev.total} good="neutral" showPrev={false} /></td>
                                    <td className="num"><div className="obs-cell-main" style={{ color: cur.successRate === 100 ? '#16a34a' : (cur.total && cur.successRate < 100 ? '#dc2626' : '') }}>{cur.successRate.toFixed(1)}%</div><DeltaPill cur={cur.successRate} prev={prev.successRate} unit="pp" good="up" showPrev={false} /></td>
                                    <td className="num"><div className="obs-cell-main">{cur.automationRate.toFixed(1)}%</div><DeltaPill cur={cur.automationRate} prev={prev.automationRate} unit="pp" good="up" showPrev={false} /></td>
                                    <td className="num"><div className="obs-cell-main">{fmtMs(cur.p95)}</div><DeltaPill cur={cur.p95} prev={prev.p95} unit="pct" good="down" showPrev={false} /></td>
                                    <td className="num"><div className="obs-cell-main">{fmtInt(cur.perWfToken)}</div><DeltaPill cur={cur.perWfToken} prev={prev.perWfToken} unit="pct" good="down" showPrev={false} /></td>
                                </tr>
                                {taskTypes.map((tt) => {
                                    const p = tt.prev;
                                    return (
                                        <tr key={tt.key} className={`selectable ${typeFilter === tt.key ? 'selected' : ''}`} onClick={() => setTypeFilter(tt.key)}>
                                            <td><div className="obs-cell-main">{tt.name}</div><div className="obs-cell-sub obs-prom-mono">{tt.key}</div></td>
                                            <td className="num"><div className="obs-cell-main">{fmtInt(tt.total)}</div><DeltaPill cur={tt.total} prev={p.total} good="neutral" showPrev={false} /></td>
                                            <td className="num"><div className="obs-cell-main" style={{ color: tt.successRate === 100 ? '#16a34a' : (tt.total && tt.successRate < 100 ? '#dc2626' : '') }}>{tt.successRate.toFixed(1)}%</div><DeltaPill cur={tt.successRate} prev={p.successRate} unit="pp" good="up" showPrev={false} /></td>
                                            <td className="num"><div className="obs-cell-main">{tt.automationRate.toFixed(1)}%</div><DeltaPill cur={tt.automationRate} prev={p.automationRate} unit="pp" good="up" showPrev={false} /></td>
                                            <td className="num"><div className="obs-cell-main">{fmtMs(tt.p95)}</div><DeltaPill cur={tt.p95} prev={p.p95} unit="pct" good="down" showPrev={false} /></td>
                                            <td className="num"><div className="obs-cell-main">{fmtInt(tt.perWfToken)}</div><DeltaPill cur={tt.perWfToken} prev={p.perWfToken} unit="pct" good="down" showPrev={false} /></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                        <div className="obs-panel-note">点击行按类型筛选下方执行列表。</div>
                    </div>
                    </div>

                    <div className="obs-panel">
                        <div className="obs-panel-title"><h3>{typeFilter === 'all' ? '全部类型' : (TASK_TYPE_LABELS[typeFilter] || typeFilter)} · 期内趋势</h3></div>
                        <div className="obs-chart-grid obs-chart-grid-2">
                            {[
                                ['successRate', '业务成功率', (v) => `${v.toFixed(1)}`, SLO],
                                ['automationRate', '自动化率', (v) => `${v.toFixed(1)}`, null],
                                ['p95', 'E2E 时长 p95', (v) => `${Math.round(v)}`, null],
                                ['total', '执行次数', (v) => `${Math.round(v)}`, null],
                            ].map(([metric, title, fmtY, th]) => {
                                const points = TREND_POINTS[periodType] || 12;
                                const curTrend = buildTrend(trendTasks, periodType, currentPeriod, metric, points);
                                const prevTrend = buildTrend(prevTrendTasks, periodType, currentPeriod, metric, points);
                                const curVal = computeMetrics(trendTasks)[metric];
                                const fmtVal = metric === 'p95' ? fmtMs(curVal) : metric === 'total' ? fmtInt(curVal) : `${curVal.toFixed(1)}%`;
                                return (
                                    <div className="obs-chart-cell" key={metric}>
                                        <div className="obs-chart-cell-title"><span>{title}</span><b>{fmtVal}</b></div>
                                        <LineChart cur={curTrend} prev={prevTrend} fmtY={fmtY} threshold={th} />
                                        <div className="obs-xaxis"><span>{xLeft}</span><span>{xRight}</span></div>
                                    </div>
                                );
                            })}
                            <div className="obs-chart-legend" style={{ gridColumn: '1/-1' }}>
                                <span><i className="obs-chart-swatch" style={{ background: '#2563eb' }} />本期</span>
                                <span><i className="obs-chart-swatch" style={{ background: 'currentColor', opacity: 0.35 }} />上期</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="obs-panel">
                    <div className="obs-panel-title">
                        <h3>执行列表 · {typeFilter === 'all' ? '全部类型' : (TASK_TYPE_LABELS[typeFilter] || typeFilter)}</h3>
                        <div className="obs-list-tools" style={{ margin: 0, gap: '8px' }}>
                            <span className="obs-filter-label">状态</span>
                            <div className="obs-filter">
                                {[['all', '全部'], ['ok', '成功'], ['error', '失败'], ['cancelled', '已取消']].map(([k, label]) => (
                                    <button key={k} type="button" className={`obs-filter-btn ${statusFilter === k ? 'obs-filter-btn-active' : ''}`} onClick={() => setStatusFilter(k)}>{label}</button>
                                ))}
                            </div>
                            <span className="obs-filter-sep"></span>
                            <span className="obs-filter-label">自动化</span>
                            <div className="obs-filter">
                                {[['all', '全部'], ['auto', '全自动'], ['manual', '含人工']].map(([k, label]) => (
                                    <button key={k} type="button" className={`obs-filter-btn ${autoFilter === k ? 'obs-filter-btn-active' : ''}`} onClick={() => setAutoFilter(k)}>{label}</button>
                                ))}
                            </div>
                            {hasCustomWidths && (
                                <button type="button" className="obs-btn obs-col-reset" onClick={resetAll} title="清除已保存的列宽">重置列宽</button>
                            )}
                        </div>
                    </div>
                    <div className="obs-task-scroll">
                        <div className={`obs-task-list${hasCustomWidths ? ' obs-task-list-resized' : ''}`} style={{ gridTemplateColumns: gridTemplate }}>
                            <div className="obs-task-row obs-task-head">
                                {COLUMNS.map((column) => (
                                    <span key={column.key} className="obs-task-head-cell" title={column.label ? '拖动右缘调整列宽，双击恢复自适应' : undefined} onDoubleClick={() => resetColumn(column.key)}>
                                        <span className="obs-task-head-label">{column.label}</span>
                                        {column.key !== 'actions' && (
                                            <span className="obs-col-resizer" role="separator" aria-orientation="vertical" aria-label={`调整「${column.label}」列宽`}
                                                onPointerDown={(event) => onHandlePointerDown(event, column.key)} onPointerMove={onHandlePointerMove} onPointerUp={onHandlePointerUp} onPointerCancel={onHandlePointerUp}
                                                onDoubleClick={(event) => { event.stopPropagation(); resetColumn(column.key); }}
                                            />
                                        )}
                                    </span>
                                ))}
                            </div>
                            {filtered.map((t) => {
                                // 列表接口不返回 token 和自动化数据，缺失时显示 — 或「未上报」，不拿其它字段顶替
                                const wfId = t.workflowId || t.workflow?.id || '';
                                // 步骤数：优先用查询服务返回的 stepCount（本次执行实际执行的步骤数）；模拟数据用自带的 steps 数组长度
                                const steps = typeof t.stepCount === 'number' ? t.stepCount : (Array.isArray(t.steps) ? t.steps.length : null);
                                const tTokens = Array.isArray(t.tokens) ? t.tokens.reduce((a, x) => a + x.tokens, 0) : null;
                                const autoCls = t.automated === true ? 'obs-pill-ok' : t.automated === false ? 'obs-pill-warn' : 'obs-pill-neutral';
                                const autoText = t.automated === true ? '全自动' : t.automated === false ? '含人工' : '未上报';
                                return (
                                    <div key={t.taskId} className={`obs-task-row ${t.status === 'error' ? 'obs-task-row-err' : ''}`} onClick={() => onOpen(t)} role="button" tabIndex={0}
                                        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(t); }}>
                                        <div className="obs-task-title">
                                            <span className="obs-task-name">{t.title}</span>
                                            <span className="obs-task-run" title={t.traceId ? `traceId: ${t.traceId}` : undefined}>{wfId || '—'}</span>
                                        </div>
                                        <span className="obs-type-tag" title={t.taskType}>{TASK_TYPE_LABELS[t.taskType] || t.taskType}</span>
                                        <StatusPill status={t.status} />
                                        <span className="obs-task-time">{fmtTime(t.startedAt)}<em>{fmtAgo(t.startedAt)}</em></span>
                                        <span className="obs-task-dur">{fmtMs(t.durationMs)}</span>
                                        <span className="obs-task-spans">{steps != null ? steps : '—'}</span>
                                        <span className="obs-task-auto"><span className={`obs-pill ${autoCls}`}>{autoText}</span></span>
                                        <span className="obs-task-dur">{tTokens != null ? fmtInt(tTokens) : '—'}</span>
                                        <span className="obs-task-actions">
                                            <button type="button" className="obs-btn obs-task-action" onClick={(e) => { e.stopPropagation(); onOpen(t); }} title="查看原始观测信号：Metric / Trace / Log 与数据信号字典">原始信号</button>
                                            <button type="button" className="obs-btn obs-task-action obs-task-action-biz" onClick={(e) => { e.stopPropagation(); onOpenBusiness(t); }} title="查看业务观测：工作流执行、协商与通知、Token 用量">业务观测</button>
                                        </span>
                                    </div>
                                );
                            })}
                            {filtered.length === 0 && <div className="obs-list-empty"><p>没有匹配的任务</p></div>}
                        </div>
                    </div>
                    <div className="obs-panel-note">显示 {filtered.length} 条（共 {total} 次执行），点击行进入原始信号，点击「业务观测」进入业务指标页面。</div>
                </div>
                </>
            )}
        </div>
    );
}
