// i18n checks: zh/en dictionaries stay in sync and every key referenced in source is defined.
// Run: node src/i18n/__tests__/i18n.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { zh } from '../zh.js';
import { en } from '../en.js';
import { t, taskTypeLabel, agentLabel, workflowTitle, signalTabs, detectLocale } from '../index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, '..', '..');

let failed = 0;
function check(name, cond, detail = '') {
    if (cond) console.log('PASS  ' + name);
    else { failed += 1; console.log('FAIL  ' + name + (detail ? '  -> ' + detail : '')); }
}

const zhKeys = Object.keys(zh);
const enKeys = Object.keys(en);
const onlyZh = zhKeys.filter((k) => !Object.prototype.hasOwnProperty.call(en, k));
const onlyEn = enKeys.filter((k) => !Object.prototype.hasOwnProperty.call(zh, k));
check('dictionaries have the same number of keys', zhKeys.length === enKeys.length, `${zhKeys.length} vs ${enKeys.length}`);
check('no key only in zh', onlyZh.length === 0, onlyZh.join(', '));
check('no key only in en', onlyEn.length === 0, onlyEn.join(', '));
check('no empty message', zhKeys.every((k) => String(zh[k]).trim() && String(en[k]).trim()));

// placeholders such as {n} or {type} must be identical in both languages
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const mismatched = zhKeys.filter((k) => placeholders(zh[k]) !== placeholders(en[k]));
check('placeholders match between zh and en', mismatched.length === 0, mismatched.join(', '));

// every message key written as a string literal in the internationalized files must exist
const files = ['views/task-list.jsx', 'views/business-view.jsx', 'views/task-detail.jsx', 'index.jsx', 'ui/common.jsx', 'ui/dict.jsx', 'ui/metric.jsx', 'ui/inspector.jsx', 'lib/format.js', 'i18n/index.js'];
const keyPattern = /['"]((?:common|ov|bv|toolbar|taskType|agent|workflowType|rs|dim|logDim|signal|metricGroup|metricDesc)\.[A-Za-z0-9_.\- ]+)['"]/g;
const used = new Set();
for (const file of files) {
    const text = readFileSync(path.join(srcRoot, file), 'utf-8');
    for (const m of text.matchAll(keyPattern)) used.add(m[1]);
}
const undefinedKeys = [...used].filter((k) => !Object.prototype.hasOwnProperty.call(zh, k) || !Object.prototype.hasOwnProperty.call(en, k));
check('every key referenced in source is defined in both dictionaries', undefinedKeys.length === 0, undefinedKeys.join(', '));

// no message key stays unused (catches keys left behind after a rename).
// taskType.*, agent.*, metricGroup.* and metricDesc.* are looked up with keys built at runtime, so they are not scanned as literals.
// Temporary: the raw signals page is only partly migrated. Keys for the parts that still carry Chinese literals
// (trace / log tabs, topology, charts, inspector body, network hints, finalized metric cards) are defined ahead of use.
// Drop prefixes from pendingPrefixes as those files move to t().
const dynamicPrefixes = ['taskType.', 'agent.', 'metricGroup.', 'metricDesc.'];
const pendingPrefixes = ['rs.topo.', 'rs.trace.', 'rs.inspector.', 'rs.log.', 'rs.m.', 'rs.th.', 'rs.chart.', 'rs.idchip.', 'rs.query.', 'rs.net.', 'rs.fmc.'];
const exempt = [...dynamicPrefixes, ...pendingPrefixes];
const unused = zhKeys.filter((k) => !used.has(k) && !exempt.some((p) => k.startsWith(p)));
check('no unused message keys', unused.length === 0, unused.join(', '));

// behaviour. The locale comes from the environment (portal / html lang / browser language),
// so the expectations are taken from the dictionary of the detected locale.
const dict = detectLocale() === 'zh' ? zh : en;
check('t: message of the detected locale', t('common.status.success') === dict['common.status.success']);
check('t: interpolation', t('ov.prevValue', { value: 3 }) === dict['ov.prevValue'].replace('{value}', '3'));
check('t: missing key returns the key itself', t('no.such.key') === 'no.such.key');
check('taskTypeLabel: known type translated, unknown type returned as is', taskTypeLabel('fault-diagnosis') === dict['taskType.fault-diagnosis'] && taskTypeLabel('something-else') === 'something-else');
check('agentLabel: known agent translated, unknown agent returned as is', agentLabel('coordinator-agent') === dict['agent.coordinator-agent'] && agentLabel('Other Agent') === 'Other Agent');
check('workflowTitle: query-service type translated', workflowTitle({ taskType: 'IG1504D_AN_L4_Enterprise_Private_Line_Complaint_Handling_WAIMO_Package', title: 'x' }) === dict['workflowType.Enterprise_Private_Line_Complaint_Handling_WAIMO_Package']);
check('workflowTitle: longest rule wins for the Transport package', workflowTitle({ taskType: 'IG1504D_AN_L4_Enterprise_Private_Line_Complaint_Handling_Transport_Package' }) === dict['workflowType.Enterprise_Private_Line_Complaint_Handling_Transport_Package']);
check('workflowTitle: unregistered type keeps the record title', workflowTitle({ taskType: 'fault-diagnosis', title: '传输网故障诊断协作' }) === '传输网故障诊断协作');
check('workflowTitle: empty type -> untitled', workflowTitle({ taskType: '', title: '' }) === dict['common.untitledWorkflow']);
check('signalTabs: tab order is fixed and labels follow the detected locale',
    JSON.stringify(signalTabs().map((tab) => tab.key)) === JSON.stringify(['metric', 'trace', 'log', 'dict'])
    && signalTabs().every((tab) => tab.label === dict[`signal.tab.${tab.key}`]));

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
