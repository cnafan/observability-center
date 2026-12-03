// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 Huawei Technologies Co., Ltd. All Rights Reserved.

export const TOKEN_ATTR_INPUT = 'gen_ai.usage.input_tokens';
export const TOKEN_ATTR_OUTPUT = 'gen_ai.usage.output_tokens';
export const TOKEN_ATTR_MODEL = 'gen_ai.request.model';

const TOKEN_CARD_KEYS = new Set([TOKEN_ATTR_INPUT, TOKEN_ATTR_OUTPUT, TOKEN_ATTR_MODEL]);

export function hasTokenUsage(attrs) {
    return !!attrs && (TOKEN_ATTR_INPUT in attrs || TOKEN_ATTR_OUTPUT in attrs);
}

export function getTokenTotal(attrs) {
    if (!attrs) return 0;
    return (Number(attrs[TOKEN_ATTR_INPUT]) || 0) + (Number(attrs[TOKEN_ATTR_OUTPUT]) || 0);
}

export function isTokenCardKey(key) {
    return TOKEN_CARD_KEYS.has(key);
}
