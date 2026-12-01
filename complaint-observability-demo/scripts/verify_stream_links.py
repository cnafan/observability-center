#!/usr/bin/env python3
# Copyright (c) 2026 Huawei Technologies Co., Ltd.
# All Rights Reserved.
#
# SPDX-License-Identifier: Apache-2.0
#
#    Licensed under the Apache License, Version 2.0 (the License); you may
#    not use this file except in compliance with the License. You may obtain
#    a copy of the License at
#
#         http://www.apache.org/licenses/LICENSE-2.0
#
#    Unless required by applicable law or agreed to in writing, software
#    distributed under the License is distributed on an AS IS BASIS, WITHOUT
#    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
#    License for the specific language governing permissions and limitations
#    under the License.

"""Verify the linked stream spans for an already storage-verified run."""
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
JAEGER = 'http://127.0.0.1:16686'


def get_json(url):
    with urlopen(url, timeout=10) as response:
        return json.load(response)


def spans(payload):
    return [span for resource in payload.get('result', {}).get('resourceSpans', [])
            for scope in resource.get('scopeSpans', []) for span in scope.get('spans', [])]


def main(run_id):
    data = json.loads((ROOT / 'artifacts' / (run_id + '.storage.json')).read_text(encoding='utf-8-sig'))
    main_spans = spans(data['trace']['details'])
    streams = [span for span in main_spans if span['name'] == 'SendStreamingMessage']
    parents = {span['kind']: span for span in streams}
    if len(streams) != 2 or set(parents) != {2, 3}:
        raise ValueError('Expected exactly one server and client stream span')
    counts = {}
    for kind, service in ((2, 'complaint-transport'), (3, 'complaint-waimo')):
        parent = parents[kind]
        start = datetime.fromtimestamp(int(parent['startTimeUnixNano']) / 1e9, timezone.utc) - timedelta(seconds=5)
        end = datetime.fromtimestamp(int(parent['endTimeUnixNano']) / 1e9, timezone.utc) + timedelta(seconds=5)
        query = urlencode({'query.serviceName': service, 'query.startTimeMin': start.isoformat(),
                           'query.startTimeMax': end.isoformat(), 'query.searchDepth': 200})
        summaries = get_json(JAEGER + '/api/v3/trace-summaries?' + query).get('summaries', [])
        found = {'SendStreamingMessage-event': 0, 'SendStreamingMessage-end': 0}
        for item in summaries:
            name = item.get('rootOperationName')
            if name not in found:
                continue
            trace = get_json(JAEGER + '/api/v3/traces/' + item['traceId'])
            for span in spans(trace):
                if span['name'] == name and span['kind'] == kind and any(
                        link.get('traceId') == parent['traceId'] and link.get('spanId') == parent['spanId']
                        for link in span.get('links', [])):
                    found[name] += 1
        if found['SendStreamingMessage-event'] < 2 or found['SendStreamingMessage-end'] != 1:
            raise ValueError(f'{service}: linked stream spans missing: {found}')
        counts[service] = found
    print(json.dumps({'runId': run_id, 'linkedSpans': counts}, ensure_ascii=False))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python scripts/verify_stream_links.py RUN_ID')
    main(sys.argv[1])
