// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Huawei Technologies Co., Ltd. All Rights Reserved.
// Unit tests for lib/token-attrs.js
// Run: node src/lib/__tests__/token-attrs.test.mjs
import assert from 'node:assert/strict';

let failed = 0;
async function check(name, fn) {
    try { await fn(); console.log('PASS  ' + name); }
    catch (e) { failed += 1; console.log('FAIL  ' + name + '  -> ' + String(e && e.message || e).slice(0, 160)); }
}

const {
    TOKEN_ATTR_INPUT,
    TOKEN_ATTR_OUTPUT,
    TOKEN_ATTR_MODEL,
    hasTokenUsage,
    getTokenTotal,
    isTokenCardKey,
} = await import('../token-attrs.js');

await check('hasTokenUsage: null attrs -> false', async () => {
    assert.equal(hasTokenUsage(null), false);
    assert.equal(hasTokenUsage(undefined), false);
    assert.equal(hasTokenUsage({}), false);
});

await check('hasTokenUsage: only input_tokens -> true', async () => {
    assert.equal(hasTokenUsage({ [TOKEN_ATTR_INPUT]: 100 }), true);
});

await check('hasTokenUsage: only output_tokens -> true', async () => {
    assert.equal(hasTokenUsage({ [TOKEN_ATTR_OUTPUT]: 50 }), true);
});

await check('hasTokenUsage: only model (no tokens) -> false', async () => {
    assert.equal(hasTokenUsage({ [TOKEN_ATTR_MODEL]: 'gpt-4' }), false);
});

await check('hasTokenUsage: both tokens -> true', async () => {
    assert.equal(hasTokenUsage({ [TOKEN_ATTR_INPUT]: 100, [TOKEN_ATTR_OUTPUT]: 50 }), true);
});

await check('hasTokenUsage: zero tokens -> true (zero is a valid value)', async () => {
    assert.equal(hasTokenUsage({ [TOKEN_ATTR_INPUT]: 0, [TOKEN_ATTR_OUTPUT]: 0 }), true);
});

await check('getTokenTotal: null attrs -> 0', async () => {
    assert.equal(getTokenTotal(null), 0);
    assert.equal(getTokenTotal(undefined), 0);
    assert.equal(getTokenTotal({}), 0);
});

await check('getTokenTotal: input + output', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_INPUT]: 100, [TOKEN_ATTR_OUTPUT]: 50 }), 150);
});

await check('getTokenTotal: only input', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_INPUT]: 200 }), 200);
});

await check('getTokenTotal: only output', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_OUTPUT]: 80 }), 80);
});

await check('getTokenTotal: zero tokens -> 0', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_INPUT]: 0, [TOKEN_ATTR_OUTPUT]: 0 }), 0);
});

await check('getTokenTotal: non-numeric string values -> 0 (NaN guard)', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_INPUT]: 'abc', [TOKEN_ATTR_OUTPUT]: 'xyz' }), 0);
});

await check('getTokenTotal: numeric string values parsed correctly', async () => {
    assert.equal(getTokenTotal({ [TOKEN_ATTR_INPUT]: '100', [TOKEN_ATTR_OUTPUT]: '50' }), 150);
});

await check('isTokenCardKey: token keys -> true', async () => {
    assert.equal(isTokenCardKey(TOKEN_ATTR_INPUT), true);
    assert.equal(isTokenCardKey(TOKEN_ATTR_OUTPUT), true);
    assert.equal(isTokenCardKey(TOKEN_ATTR_MODEL), true);
});

await check('isTokenCardKey: non-token keys -> false', async () => {
    assert.equal(isTokenCardKey('gen_ai.agent.a2at.task.type'), false);
    assert.equal(isTokenCardKey('error.type'), false);
    assert.equal(isTokenCardKey(''), false);
});

await check('Constants are correct OTel semantic convention names', async () => {
    assert.equal(TOKEN_ATTR_INPUT, 'gen_ai.usage.input_tokens');
    assert.equal(TOKEN_ATTR_OUTPUT, 'gen_ai.usage.output_tokens');
    assert.equal(TOKEN_ATTR_MODEL, 'gen_ai.request.model');
});

console.log(`\n${failed === 0 ? 'All tests passed' : failed + ' test(s) failed'}`);
process.exit(failed === 0 ? 0 : 1);
