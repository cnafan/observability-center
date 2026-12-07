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
