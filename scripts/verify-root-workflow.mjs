// 根 workflow 判定验证：本地 Jaeger 真实 trace（65 span，3 个 workflow span：1 根 + 2 嵌套）
import { rootWorkflowSpans } from '../src/lib/span.js';

const TRACE_ID = '9e1f5e41c4fb940498c4204f073df704';
const res = await fetch(`http://localhost:16686/api/traces/${TRACE_ID}`);
const data = await res.json();
const raw = data.data[0].spans;

// Jaeger span → flattenSpans 形态（spanID / parentSpanId / tags / durationMs）
const parentOf = (s) => {
    for (const ref of s.references || []) if (ref.refType === 'CHILD_OF') return ref.spanID;
    return '';
};
const spans = raw.map((s) => ({
    spanID: s.spanID,
    parentSpanId: parentOf(s),
    durationMs: (s.duration || 0) / 1000,
    tags: Object.fromEntries((s.tags || []).map((t) => [t.key, t.value])),
}));

console.log(`trace ${TRACE_ID}: ${spans.length} spans`);
const roots = rootWorkflowSpans(spans);
console.log(`根 workflow: ${roots.length} 个`);
for (const r of roots) {
    console.log(`  span=${r.spanID.slice(0, 8)}  dur=${r.durationMs.toFixed(0)}ms  type=${(r.tags['gen_ai.agent.a2at.workflow.name'] || '').slice(-30)}`);
}

// 断言：恰好 1 个根 = WAIMO_Package（3115ms）；2 个 Transport 嵌套被正确排除
const wfCount = spans.filter((s) => s.tags['gen_ai.agent.a2at.workflow.name']).length;
const rootOk = roots.length === 1
    && roots[0].tags['gen_ai.agent.a2at.workflow.name'].endsWith('WAIMO_Package')
    && Math.abs(roots[0].durationMs - 3115) < 5;
console.log(`\nworkflow span 总数 = ${wfCount}（期望 3：1 根 + 2 嵌套）`);
console.log(`断言（1 根 · WAIMO · ~3115ms）→ ${rootOk ? 'PASS' : 'FAIL'}`);
