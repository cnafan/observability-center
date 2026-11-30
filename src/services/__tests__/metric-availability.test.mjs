import assert from 'node:assert/strict';
import { buildCharts } from '../obs-adapter.js';
import { resolveMetricCharts } from '../metric-map.js';

const signals = [
    { metric: 'gen_ai_agent_a2at_task_count_total', series: [{ metric: {}, values: [[1, '2']] }] },
    { metric: 'gen_ai_client_inference_usage_input_tokens_total', series: [] },
    { metric: 'gen_ai_agent_a2a_streaming_duration_seconds_bucket', series: [] },
];
const charts = buildCharts(signals);
assert.equal(resolveMetricCharts('gen_ai.agent.a2at.task.count', charts).status, 'ok');
assert.equal(resolveMetricCharts('gen_ai.client.inference.usage.input_tokens', charts).status, 'empty');
assert.equal(resolveMetricCharts('gen_ai.agent.a2a.streaming.duration', charts).status, 'empty');
assert.equal(resolveMetricCharts('gen_ai.agent.a2at.authorization.execute.count', charts).status, 'unsupported');
assert.equal(resolveMetricCharts('gen_ai.agent.a2at.task.count', buildCharts(null)).status, 'unavailable');
console.log('Metric availability checks passed');
