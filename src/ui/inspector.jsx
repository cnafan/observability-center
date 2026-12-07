import React, { useEffect, useRef, useState } from 'react';
import { IdChip, KindBadge, EventNameTag, SeverityBadge, StatusPill } from '../ui/common';
import { SPAN_KIND_NAMES } from '../lib/constants';
import { fmtClockMs, fmtMs, fmtTime } from '../lib/format';
import { agentLabel, t } from '../i18n';
import {
    TOKEN_ATTR_INPUT,
    TOKEN_ATTR_OUTPUT,
    TOKEN_ATTR_MODEL,
    hasTokenUsage,
    getTokenTotal,
    isTokenCardKey,
} from '../lib/token-attrs';

// Body 折叠阈值(px)，与 index.css 中 .obs-logbody-clip 的 max-height 保持一致
const BODY_COLLAPSE_MAX_PX = 200;

/** body 展示文本：内容为合法 JSON 对象/数组时按 2 空格缩进美化，否则原样展示。 */
function formatLogBody(raw) {
    try {
        const v = JSON.parse(raw);
        if (v && typeof v === 'object') return JSON.stringify(v, null, 2);
    } catch (e) { /* 非 JSON：原样展示 */ }
    return raw;
}

function TokenUsageCard({ attrs }) {
    const inputTokens = attrs[TOKEN_ATTR_INPUT];
    const outputTokens = attrs[TOKEN_ATTR_OUTPUT];
    const model = attrs[TOKEN_ATTR_MODEL];
    const total = getTokenTotal(attrs);
    return (
        <div className="obs-token-card">
            <div className="obs-token-card-head">
                <span className="obs-token-card-title">LLM Token Usage</span>
                {model && <span className="obs-token-card-model">{model}</span>}
            </div>
            <div className="obs-token-card-body">
                <div className="obs-token-stat">
                    <span className="obs-token-stat-label">Input Tokens</span>
                    <span className="obs-token-stat-value obs-token-stat-input">{inputTokens != null ? inputTokens : '—'}</span>
                </div>
                <div className="obs-token-stat">
                    <span className="obs-token-stat-label">Output Tokens</span>
                    <span className="obs-token-stat-value obs-token-stat-output">{outputTokens != null ? outputTokens : '—'}</span>
                </div>
                <div className="obs-token-stat">
                    <span className="obs-token-stat-label">Total</span>
                    <span className="obs-token-stat-value obs-token-stat-total">{(inputTokens != null || outputTokens != null) ? total : '—'}</span>
                </div>
            </div>
        </div>
    );
}

export function AttrInspector({ sel, onJumpToLog = null }) {
    const attrs = sel?.attrs || {};
    const keys = Object.keys(attrs).sort();
    const showCard = hasTokenUsage(attrs);
    const otherKeys = keys.filter((k) => !(showCard && isTokenCardKey(k)));
    const spanRef = sel?.kind === 'span' ? sel.spanRef : null;
    const logRef = sel?.kind === 'log' ? sel.logRef : null;
    const spanLogs = sel?.kind === 'span' ? (sel.spanLogs || []) : [];
    const kindName = spanRef ? (SPAN_KIND_NAMES[spanRef.kind] || spanRef.kind || 'Internal') : null;
    const startAbs = spanRef && sel.traceStartISO
        ? new Date(Date.parse(sel.traceStartISO) + (spanRef.startOffsetMs || 0))
        : null;
    const logBody = sel?.kind === 'log' ? sel.logRef?.body : null;
    const bodyText = logBody ? formatLogBody(String(logBody)) : '';
    const bodyRef = useRef(null);
    const [bodyOpen, setBodyOpen] = useState(false);
    const [bodyOverflow, setBodyOverflow] = useState(false);
    // 标题按所选对象的类别在渲染时生成，语言切换后随之更新
    const title = sel?.kind === 'span'
        ? t('rs.trace.spanAttrsTitle', { op: sel.spanRef.operationName, agent: agentLabel(sel.spanRef.service) })
        : sel?.kind === 'log'
            ? t('rs.log.attrsTitle')
            : t('rs.inspector.title');
    useEffect(() => {
        // 切换日志时回到收起态；内容高度超过折叠阈值才显示展开按钮
        setBodyOpen(false);
        setBodyOverflow(!!bodyRef.current && bodyRef.current.scrollHeight > BODY_COLLAPSE_MAX_PX);
    }, [bodyText]);
    return (
        <div className="obs-panel obs-attrinspector">
            <div className="obs-prom-panel-head">
                <div className="obs-prom-panel-title">
                    <span className="obs-prom-expr">{title}</span>
                    <span className="obs-prom-panel-sub">
                        {sel ? t('rs.inspector.detail') : t('rs.inspector.hint')}
                    </span>
                </div>
                {sel?.kind === 'span' && sel?.id && <IdChip id={sel.id} prefix={'spanID'} tone="indigo" />}
            </div>
            {logRef && (
                /* 日志元信息框：列表行字段 + 绝对观测时间；spanID 复用 IdChip 点击复制 */
                <div className="obs-logmeta">
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">spanID</span>
                        <span className="obs-spanmeta-v"><IdChip id={logRef.spanID} tone="blue" /></span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.eventName')}</span>
                        <span className="obs-spanmeta-v"><EventNameTag name={logRef.name} /></span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.severity')}</span>
                        <span className="obs-spanmeta-v"><SeverityBadge severity={logRef.severity} /></span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.observedAt')}</span>
                        <span className="obs-spanmeta-v">
                            {logRef.tsMs && logRef.tsMs < Number.MAX_SAFE_INTEGER ? fmtClockMs(logRef.tsMs, true) : '—'}
                        </span>
                    </div>
                </div>
            )}
            {spanRef && (
                <div className="obs-spanmeta">
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.spanDuration')}</span>
                        <span className="obs-spanmeta-v">{fmtMs(spanRef.durationMs)}</span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.durationShare')}</span>
                        <span className="obs-spanmeta-v">
                            {spanRef.durationMs == null ? '—' : `${Math.round((spanRef.durationMs / (sel.totalMs || 1)) * 100)}%`}
                        </span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.startedAt')}</span>
                        <span className="obs-spanmeta-v">
                            {startAbs ? `${fmtTime(startAbs)}（+${spanRef.startOffsetMs || 0} ms）` : `+${spanRef.startOffsetMs || 0} ms`}
                        </span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.kind')}</span>
                        <span className="obs-spanmeta-v"><KindBadge kind={spanRef.kind} />{kindName}</span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">{t('rs.inspector.status')}</span>
                        <span className="obs-spanmeta-v"><StatusPill status={spanRef.status} /></span>
                    </div>
                </div>
            )}
            {spanRef && spanLogs.length > 0 && (
                <div className="obs-spanlogs">
                    <div className="obs-prom-panel-head">
                        <div className="obs-prom-panel-title">
                            <span className="obs-prom-expr">{t('rs.inspector.relatedLogs', { n: spanLogs.length })}</span>
                            <span className="obs-prom-panel-sub">
                                {onJumpToLog ? t('rs.inspector.relatedLogsHint') : t('rs.inspector.relatedLogsHintPlain')}
                            </span>
                        </div>
                        {onJumpToLog && (
                            <button
                                type="button"
                                className="obs-btn"
                                onClick={() => onJumpToLog(spanRef)}
                                title={t('rs.inspector.viewAllLogsTitle')}
                            >
                                {t('rs.inspector.viewAllLogs')}
                            </button>
                        )}
                    </div>
                    <table className="obs-ops-table">
                        <thead><tr><th>{t('rs.inspector.severity')}</th><th>{t('rs.inspector.content')}</th></tr></thead>
                        <tbody>
                            {spanLogs.map((l, i) => (
                                <tr key={i}>
                                    <td><SeverityBadge severity={l.severity} /></td>
                                    <td className="obs-spanlogs-body" title={l.body}><EventNameTag name={l.name} /> {String(l.body).slice(0, 60)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {sel && showCard && <TokenUsageCard attrs={attrs} />}
            {sel && otherKeys.length > 0 && (
                <table className="obs-ops-table obs-span-attrtable">
                    <thead><tr><th>{t('rs.inspector.attr')}</th><th>{t('rs.inspector.value')}</th></tr></thead>
                    <tbody>
                        {otherKeys.map((k) => (
                            <tr key={k}>
                                <td className="obs-prom-mono">{k}</td>
                                <td>{String(attrs[k])}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {sel && keys.length === 0 && <span className="obs-sig-none">{t('rs.inspector.noAttrs')}</span>}
            {sel?.kind === 'log' && bodyText && (
                <div className="obs-logbody">
                    <div className="obs-prom-panel-title">
                        <span className="obs-prom-expr">Body</span>
                    </div>
                    <div className={bodyOpen ? 'obs-logbody-clip obs-logbody-clip-open' : 'obs-logbody-clip'}>
                        <pre ref={bodyRef} className="obs-logbody-text">{bodyText}</pre>
                    </div>
                    {bodyOverflow && (
                        <button
                            type="button"
                            className="obs-btn obs-logbody-toggle"
                            onClick={() => setBodyOpen((v) => !v)}
                        >
                            {bodyOpen ? t('rs.inspector.collapse') : t('rs.inspector.expand')}
                        </button>
                    )}
                </div>
            )}
            {!sel && <span className="obs-sig-none">{t('rs.inspector.noSelection')}</span>}
        </div>
    );
}

/** Trace 顶层页签内容：Span 挂接树（父子嵌套 + 关联日志）。 */
