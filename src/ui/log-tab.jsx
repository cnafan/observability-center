import React, { useEffect, useState } from 'react';
import { DIM_NOTES, DIM_TABS, LOG_TITLES } from '../lib/constants';
import { AttrInspector } from '../ui/inspector';
import { LogList } from '../ui/logs';
import { DimensionBlock } from '../views/task-detail';

// log 页页签顺序：协作工作流第一、A2A-T 消息第二（仅本页生效，不影响指标页的筛选顺序）
const LOG_TAB_ORDER = ['workflow', 'message', 'agent'];
const ORDERED_TABS = LOG_TAB_ORDER
    .map((key) => DIM_TABS.find((t) => t.key === key))
    .filter(Boolean);

export function LogTab({ task, focus = null }) {
    const [sel, setSel] = useState(null);
    // 从 Trace 的 span 详情跳转过来时：定位并选中目标日志（focus.logIndex = task.logs 的 _index）
    useEffect(() => {
        if (focus?.logIndex == null) return;
        const target = (task.logs || []).find((l) => l._index === focus.logIndex);
        if (target) {
            setSel({
                kind: 'log',
                title: `日志属性 · ${target.name}`,
                id: target.spanID || target.name,
                attrs: target.attributes || {},
                logRef: target,
            });
        }
    }, [focus?.logIndex, task.logs]);
    const selLog = (l) => setSel({
        kind: 'log',
        title: `日志属性 · ${l.name}`,
        id: l.spanID || l.name,
        attrs: l.attributes || {},
        logRef: l,
    });
    return (
        <div className="obs-split">
            <div className="obs-split-left">
                {ORDERED_TABS.map((t) => (
                    <DimensionBlock key={t.key} label={t.label} note={DIM_NOTES[t.key]}>
                        <div className="obs-panel">
                            <div className="obs-prom-panel-head">
                                <div className="obs-prom-panel-title">
                                    <span className="obs-prom-expr">{LOG_TITLES[t.key] || t.key}</span>
                                    <span className="obs-prom-panel-sub">索引 a2at-logs-v2 · Data Prepper → OpenSearch</span>
                                </div>
                            </div>
                            <LogList
                                logs={task.logs}
                                category={t.key}
                                onSelect={selLog}
                                sel={sel}
                                highlightIndex={focus?.logIndex}
                            />
                        </div>
                    </DimensionBlock>
                ))}
            </div>
            <AttrInspector sel={sel} />
        </div>
    );
}

/* ======================= Metric 页签（Prometheus 式信息架构，系统现有样式） ======================= */

/** Prometheus 式折线：x 轴三刻度 + 当前任务时间带（样式与系统一致）。 */
