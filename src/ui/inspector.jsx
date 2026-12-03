import React, { useEffect, useRef, useState } from 'react';
import { IdChip, KindBadge, StatusPill } from '../ui/common';
import { SPAN_KIND_NAMES } from '../lib/constants';
import { fmtMs, fmtTime } from '../lib/format';
import {
    TOKEN_ATTR_INPUT,
    TOKEN_ATTR_OUTPUT,
    TOKEN_ATTR_MODEL,
    hasTokenUsage,
    getTokenTotal,
    isTokenCardKey,
} from '../lib/token-attrs';

// Body 鎶樺彔闃堝€?px)锛屼笌 index.css 涓?.obs-logbody-clip 鐨?max-height 淇濇寔涓€鑷?const BODY_COLLAPSE_MAX_PX = 200;

/** body 灞曠ず鏂囨湰锛氬唴瀹逛负鍚堟硶 JSON 瀵硅薄/鏁扮粍鏃舵寜 2 绌烘牸缂╄繘缇庡寲锛屽惁鍒欏師鏍峰睍绀恒€?*/
function formatLogBody(raw) {
    try {
        const v = JSON.parse(raw);
        if (v && typeof v === 'object') return JSON.stringify(v, null, 2);
    } catch (e) { /* 闈?JSON锛氬師鏍峰睍绀?*/ }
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
    useEffect(() => {
        // 鍒囨崲鏃ュ織鏃跺洖鍒版敹璧锋€侊紱鍐呭楂樺害瓒呰繃鎶樺彔闃堝€兼墠鏄剧ず灞曞紑鎸夐挳
        setBodyOpen(false);
        setBodyOverflow(!!bodyRef.current && bodyRef.current.scrollHeight > BODY_COLLAPSE_MAX_PX);
    }, [bodyText]);
    return (
        <div className="obs-panel obs-attrinspector">
            <div className="obs-prom-panel-head">
                <div className="obs-prom-panel-title">
                    <span className="obs-prom-expr">{sel?.title || '灞炴€ф煡鐪嬪櫒'}</span>
                    <span className="obs-prom-panel-sub">
                        {sel ? '灞炴€ф槑缁嗭紙灞炴€у悕 / 鍊硷級' : '鐐瑰嚮宸︿晶 Span 琛屾垨鏃ュ織琛岀殑銆屽睘鎬с€嶅湪姝ゆ煡鐪嬪睘鎬ф槑缁?}
                    </span>
                </div>
                {sel?.id && <IdChip id={sel.id} prefix={'spanID'} tone={sel.kind === 'span' ? 'indigo' : 'blue'}/>}
            </div>
            {spanRef && (
                <div className="obs-spanmeta">
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">鏈瑂pan鐢ㄦ椂</span>
                        <span className="obs-spanmeta-v">{fmtMs(spanRef.durationMs)}</span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">鎬荤敤鏃跺崰姣?/span>
                        <span className="obs-spanmeta-v">
                            {spanRef.durationMs == null ? '鈥? : `${Math.round((spanRef.durationMs / (sel.totalMs || 1)) * 100)}%`}
                        </span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">鎵ц鏃跺埢</span>
                        <span className="obs-spanmeta-v">
                            {startAbs ? `${fmtTime(startAbs)}锛?${spanRef.startOffsetMs || 0} ms锛塦 : `+${spanRef.startOffsetMs || 0} ms`}
                        </span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">绫诲瀷</span>
                        <span className="obs-spanmeta-v"><KindBadge kind={spanRef.kind} />{kindName}</span>
                    </div>
                    <div className="obs-spanmeta-item">
                        <span className="obs-spanmeta-k">鐘舵€?/span>
                        <span className="obs-spanmeta-v"><StatusPill status={spanRef.status} /></span>
                    </div>
                </div>
            )}
            {spanRef && spanLogs.length > 0 && (
                <div className="obs-spanlogs">
                    <div className="obs-prom-panel-head">
                        <div className="obs-prom-panel-title">
                            <span className="obs-prom-expr">鍏宠仈鏃ュ織 路 {spanLogs.length} 鏉?/span>
                            <span className="obs-prom-panel-sub">
                                {onJumpToLog ? '鐐瑰嚮銆屾煡鐪嬪叏閮ㄦ棩蹇椼€嶅湪 Log 椤垫寜 spanID 绛涢€夎 Span 鐨勫叏閮ㄦ棩蹇? : 'log.spanID 鈫?span.spanID 鍏宠仈'}
                            </span>
                        </div>
                        {onJumpToLog && (
                            <button
                                type="button"
                                className="obs-btn"
                                onClick={() => onJumpToLog(spanRef)}
                                title="鍦?Log 椤垫寜 spanID 绛涢€夊睍绀鸿 Span 鐨勫叏閮ㄦ棩蹇?
                            >
                                鏌ョ湅鍏ㄩ儴鏃ュ織
                            </button>
                        )}
                    </div>
                    <table className="obs-ops-table">
                        <thead><tr><th>绾у埆</th><th>鍐呭</th></tr></thead>
                        <tbody>
                            {spanLogs.map((l, i) => (
                                <tr key={i}>
                                    <td className={`obs-prom-mono ${l.severity === 'ERROR' ? 'obs-log-err' : ''}`}>{l.severity}</td>
                                    <td className="obs-spanlogs-body" title={l.body}>{l.name} 鈥?{String(l.body).slice(0, 60)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {sel && showCard && <TokenUsageCard attrs={attrs} />}
            {sel && otherKeys.length > 0 && (
                <table className="obs-ops-table obs-span-attrtable">
                    <thead><tr><th>属性</th><th>值</th></tr></thead>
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
            {sel && keys.length === 0 && <span className="obs-sig-none">璇ヨ褰曟棤灞炴€?/span>}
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
                            {bodyOpen ? '鏀惰捣' : '灞曞紑'}
                        </button>
                    )}
                </div>
            )}
            {!sel && <span className="obs-sig-none">鏈€夋嫨灞炴€у璞?/span>}
        </div>
    );
}

