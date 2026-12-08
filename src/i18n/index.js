/**
 * 插件自带的轻量国际化。
 *
 * 语言来源（优先级从高到低）：
 *   1. 门户的 i18n 实例：window.__OPENAN_PORTAL_CONTEXT__.i18n（门户通过它切换语言，
 *      切换时发出 languageChanged 事件，本模块跟随切换）
 *   2. window.ReactI18next.getI18n()（门户把 react-i18next 挂在全局时的兜底）
 *   3. 页面 <html lang>（本地单独运行、没有门户时使用）
 *   4. 浏览器语言
 * 只区分中文（zh）和英文（en）：以 zh 开头按中文，其余按英文（与门户的 fallbackLng 一致）。
 *
 * 用法：
 *   t('key', { name: value })            取文案并替换 {name} 占位符
 *   const locale = useLocale()           在组件里订阅语言变化，切换语言时组件重新渲染
 *   taskTypeLabel(type) / agentLabel(name) / workflowTitle(task)
 *                                        带兜底的名称翻译
 */
import { useEffect, useReducer } from 'react';
import { zh } from './zh.js';
import { en } from './en.js';

const DICTS = { zh, en };
const listeners = new Set();
let current = null;
let watching = false;

function portalI18n() {
    if (typeof window === 'undefined') return null;
    try {
        const ctx = window.__OPENAN_PORTAL_CONTEXT__;
        if (ctx && ctx.i18n) return ctx.i18n;
    } catch { /* ignore */ }
    try {
        const ri = window.ReactI18next;
        if (ri && typeof ri.getI18n === 'function') return ri.getI18n();
    } catch { /* ignore */ }
    return null;
}

function normalize(lang) {
    const l = String(lang || '').toLowerCase();
    if (l.startsWith('zh')) return 'zh';
    if (l.startsWith('en')) return 'en';
    return null;
}

/** 探测当前语言：门户 i18n → <html lang> → 浏览器语言 → 英文。 */
export function detectLocale() {
    let portalLang = null;
    try { portalLang = portalI18n()?.language; } catch { /* ignore */ }
    const htmlLang = typeof document !== 'undefined' ? document.documentElement.lang : '';
    const navLang = typeof navigator !== 'undefined' ? navigator.language : '';
    return normalize(portalLang) || normalize(htmlLang) || normalize(navLang) || 'en';
}

export function getLocale() {
    if (current === null) current = detectLocale();
    return current;
}

/** 文案是否已定义（任一语言）。 */
export function hasText(key) {
    return Object.prototype.hasOwnProperty.call(zh, key) || Object.prototype.hasOwnProperty.call(en, key);
}

/** 取当前语言的文案，并替换 {name} 占位符；缺失时依次回退到英文、键名本身。 */
export function t(key, params) {
    let text = DICTS[getLocale()]?.[key] ?? en[key] ?? key;
    if (params) {
        for (const [name, value] of Object.entries(params)) text = text.split(`{${name}}`).join(String(value));
    }
    return text;
}

function emit() {
    const next = detectLocale();
    if (next === current) return;
    current = next;
    for (const fn of [...listeners]) fn();
}

/** 订阅语言变化；返回取消订阅函数。首次调用时开始监听门户 i18n 和 <html lang>。 */
export function onLocaleChange(fn) {
    listeners.add(fn);
    if (!watching && typeof window !== 'undefined') {
        watching = true;
        const i18n = portalI18n();
        if (i18n && typeof i18n.on === 'function') {
            try { i18n.on('languageChanged', emit); } catch { /* ignore */ }
        }
        if (typeof MutationObserver !== 'undefined') {
            try {
                new MutationObserver(emit).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
            } catch { /* ignore */ }
        }
    }
    return () => { listeners.delete(fn); };
}

/** 在组件里订阅语言变化：语言切换时触发重新渲染，返回当前语言。 */
export function useLocale() {
    const [, rerender] = useReducer((n) => n + 1, 0);
    useEffect(() => onLocaleChange(rerender), []);
    return getLocale();
}

/** 工作流类型名称；未登记的类型原样返回。 */
export function taskTypeLabel(type) {
    if (!type) return '';
    const key = `taskType.${type}`;
    return hasText(key) ? t(key) : type;
}

/** 智能体名称；未登记的名称原样返回。 */
export function agentLabel(name) {
    if (!name) return '';
    const key = `agent.${name}`;
    return hasText(key) ? t(key) : name;
}

/** 工作流名称的匹配规则，长键在前，避免带后缀的类型被短键抢先命中（与 humanizeWorkflowType 一致）。 */
const WORKFLOW_NAME_RULES = [
    ['Enterprise_Private_Line_Complaint_Handling_Transport_Package', 'workflowType.Enterprise_Private_Line_Complaint_Handling_Transport_Package'],
    ['Enterprise_Private_Line_Complaint_Handling_WAIMO_Package', 'workflowType.Enterprise_Private_Line_Complaint_Handling_WAIMO_Package'],
    ['Enterprise_Private_Line_Complaint_Handling', 'workflowType.Enterprise_Private_Line_Complaint_Handling'],
];

/**
 * 工作流名称。查询服务的数据按 workflowType 翻译；没有登记的类型（如模拟数据）用执行记录自带的 title。
 * 这里不复用适配层的 humanizeWorkflowType，因为它只会产出中文。
 */
export function workflowTitle(task) {
    const type = task?.taskType || '';
    if (!type) return t('common.untitledWorkflow');
    for (const [needle, key] of WORKFLOW_NAME_RULES) {
        if (type.includes(needle)) return t(key);
    }
    return task?.title || type.replace(/_/g, ' ');
}

/* ── 原始信号页面用到的、按维度取文案的辅助函数 ──
 * lib/constants.jsx 里的页签和说明是带中文的固定数组；这里保留它们的顺序，只在渲染时换成当前语言的文案。 */

const DIM_LABEL_KEYS = { message: 'dim.message', workflow: 'dim.workflow', agent: 'dim.agent', native: 'dim.native' };
const DIM_NOTE_KEYS = { message: 'dim.note.message', workflow: 'dim.note.workflow', agent: 'dim.note.agent' };
const LOG_DIM_NOTE_KEYS = { message: 'logDim.note.message', workflow: 'logDim.note.workflow', agent: 'logDim.note.agent', native: 'logDim.note.native' };
const SIGNAL_TAB_KEYS = { metric: 'signal.tab.metric', trace: 'signal.tab.trace', log: 'signal.tab.log', dict: 'signal.tab.dict' };

/** 顶层信号页签（Metric / Trace / Log / 数据信号字典）。 */
export function signalTabs() {
    return Object.entries(SIGNAL_TAB_KEYS).map(([key, labelKey]) => ({ key, label: t(labelKey) }));
}

/** 维度名称：message / workflow / agent / native。 */
export function dimLabel(key) {
    return t(DIM_LABEL_KEYS[key] || 'dim.agent');
}

/** Metric 页与字典页的维度说明。 */
export function dimNote(key) {
    return t(DIM_NOTE_KEYS[key] || 'dim.note.agent');
}

/** Log 页的维度说明。 */
export function logDimNote(key) {
    return t(LOG_DIM_NOTE_KEYS[key] || 'logDim.note.native');
}

/** 指标目录里的分组名称；未登记的分组原样返回。 */
export function metricGroupName(group) {
    const key = `metricGroup.${group}`;
    return hasText(key) ? t(key) : group;
}

/** 指标目录里的含义说明；未登记的指标返回空字符串。 */
export function metricDesc(name) {
    const key = `metricDesc.${name}`;
    return hasText(key) ? t(key) : '';
}

/** 并列项的分隔符：中文用顿号，英文用逗号。 */
export function listSeparator() {
    return getLocale() === 'zh' ? '、' : ', ';
}
