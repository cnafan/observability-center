<!--
Copyright (c) 2026 Huawei Technologies Co., Ltd.
All Rights Reserved.

SPDX-License-Identifier: Apache-2.0

   Licensed under the Apache License, Version 2.0 (the "License"); you may
   not use this file except in compliance with the License. You may obtain
   a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
   WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
   License for the specific language governing permissions and limitations
   under the License.
-->

# Observation Center Development Guide

## 1. Feature Introduction

This guide targets engineers working on the Observation Center plugin. It
covers the code layering, data flow, extension points (runtime configuration,
metric cards, mock data), and testing. For the plugin's purpose and interface
contract see the [User Guide](./Observation%20Center%20User%20Guide.md) and
[API Reference](./Observation%20Center%20API%20Reference.md).

The three structural facts that most affect development:

- **UMD plugin form**: the artifact is a single-file UMD bundle; `react` /
  `react-dom` / `@openan/portal-sdk` come from the portal host (externals), so
  the plugin shares the portal's React runtime and PortalContext singleton;
- **Zero hardcoded addresses**: everything that varies by environment (query
  service, third-party components) is read from runtime configuration; neither
  code nor build artifacts contain environment information;
- **Dual data sources, one shape**: mock data keeps the same shape as
  query-service responses so the view layer is largely unaware of the source.

## 2. Constraints and Limitations

| Constraint | Description |
|---|---|
| JS / JSX, not TypeScript | No type declarations; rely on tests and snapshots when changing code |
| No lint / formatter config | Match the existing style (4-space indent, single quotes) |
| Frontend only | No backend, no build-time environment injection; all environment variation goes through runtime configuration |
| UMD singleton constraint | The plugin cannot bundle its own react copy (externals) and cannot use APIs that only exist in the portal's build chain |
| No test framework | Tests are Node-runnable assertion scripts (see 4.4) |

## 3. Environment Requirements

### 3.1 Setting Up the Environment

```bash
node -v              # 18+
cd observability-center
npm install
```

### 3.2 Verifying the Environment

```bash
npm run build:plugin
# Expected: dist-plugin/ yields index.js / index.css / plugin.manifest.json /
#           mock-collab-tasks.json (4 files)

node src/services/__tests__/obs-adapter.test.mjs
# Expected: all PASS (assertions against a real response snapshot; no network)
```

## 4. Usage Scenarios

### 4.1 Code Structure

```text
src/
├─ index.jsx                    Plugin entry: default-exported root component;
│                               three-state routing: list / raw signals / business observation
├─ views/
│  ├─ task-list.jsx             Period dashboard + execution list (KPI deltas / type aggregation / in-period trend charts / filters)
│  ├─ task-detail.jsx           Raw-signal detail (topology + Metric/Trace/Log/Dictionary tabs)
│  └─ business-view.jsx         Business observation (KPIs + Workflow/A2A-T/Agent Execution tabs)
├─ hooks/
│  ├─ useCollabTasks.js         Data-source hook: config load → API/mock selection → list & detail loading
│  └─ useResizableColumns.js    List column-width memory (drag / reset)
├─ services/
│  ├─ obs-api.js                Pure HTTP client: baseUrl only; OTLP AnyValue decoding, ApiError
│  ├─ obs-adapter.js            Pure functions: query-service responses → view models
│  │                            (span hierarchy, log categorization, metric aggregation)
│  ├─ metric-map.js             Catalog name → query-service series base name mapping
│  │                            (NAME_TO_BASE) + chart data resolution
│  └─ prom-query.js             Metric tab run-level metric snapshot (60 s TTL cache,
│                               48 h expiry check)
├─ lib/
│  ├─ config.js                 Runtime configuration entry: 5-level priority,
│  │                            async runtime-config.json loading
│  ├─ constants.jsx             Constants: menus/labels, dimension tabs, third-party cards,
│  │                            agent/task-type display names
│  ├─ urls.js                   Third-party component address resolution (global override)
│  ├─ net-error.js              Network error explanations (detail-page troubleshooting hints)
│  └─ format.js / span.js / token-attrs.js   Formatting and span/attribute utilities
├─ metric-catalog.js            18-signal dictionary: grouping / Prometheus naming /
│                               attribute details / meanings
├─ i18n/menu-labels.js          Menu label registration in zh/en (see 5.3)
├─ ui/                          Presentation components (charts / trace / logs / topology /
│                               inspector / log-tab / dict / metric / finalized-metric-cards /
│                               third-party / …)
└─ brand-icons.js               Simple Icons brand icons (CC0)
scripts/gen-mock-tasks.mjs      Built-in mock data generation (runs at build time, see 4.3)
vite.bundle.config.js           UMD build configuration (entry / externals / manifest output)
```

**Data flow** (one list load → detail):

```text
lib/config.js (configuration resolution; the only place that knows "where the address comes from")
  → hooks/useCollabTasks (data-source selection; API mode sets source='api')
     → services/obs-api (HTTP + OTLP decoding)
        → services/obs-adapter (view models: buildListTask / buildTask / buildCharts)
           → views / ui rendering

Metric tab (API mode): services/prom-query (run-level snapshot)
  → services/metric-map (catalog name → series base name / chart resolution)
  → ui/metric.jsx + ui/finalized-metric-cards.jsx (the 18 finalized cards)
```

Layer responsibilities (keep them when changing code):

| Layer | Boundary |
|---|---|
| `lib/config.js` | The only entry point for environment information; `getObsConfig()` recomputes on every call (easy to test, hot-updatable) |
| `services/obs-api.js` | Knows only baseUrl, no environment information; errors uniformly raise `ApiError` |
| `services/obs-adapter.js` | Pure functions; shape conversion only — no requests, no config access |
| `services/metric-map.js` | Name and chart data mapping only (`NAME_TO_BASE` is the single reconciliation point between catalog naming and live series) |
| `hooks/useCollabTasks.js` | Data-source arbitration; decides by the source the list actually loaded with (not the config's transient value), guaranteeing detail and list stay on the same source |

### 4.2 Extending Runtime Configuration

To add a configuration item (say `retry`):

1. Add the default in `lib/config.js`'s `DEFAULTS`;
2. Add parsing and validation in `normalize()` (invalid values are dropped
   silently, never thrown);
3. To expose it via URL parameters / global variables, read it in
   `readQueryOverrides()` / `readGlobalOverrides()` respectively; the
   deployment-time file works automatically (the whole `obsApi` object of
   `runtime-config.json` flows into normalize).

The merge order (later wins) is the priority table in
[User Guide](./Observation%20Center%20User%20Guide.md) 2.3; an empty-string
`baseUrl` means "same origin" only for sources with `allowEmptyBaseUrl` (query
parameters / global variables / the config file) — whitespace-only is invalid.
The full semantics are documented in `normalize()`'s comments.

### 4.3 Mock Data Generation

`scripts/gen-mock-tasks.mjs` runs automatically at the end of
`npm run build:plugin` and writes `dist-plugin/mock-collab-tasks.json`; it can
also be run standalone:

```bash
node scripts/gen-mock-tasks.mjs
```

The data shape mirrors the observability SDK storage stack (Jaeger span
naming, Prometheus metrics, LogRecords); every task carries `signals` (metric
sampled values) plus the fields the business observation view needs (steps /
tokens / substeps). Conditional signals (streaming / negotiation /
notification) are sampled only when the task triggered them — keeping all
three views (raw signals / business observation / dictionary) consistent
between mock and API modes.

### 4.4 Testing

No test framework — all tests are Node-runnable assertion scripts (PASS / FAIL
output; a non-zero exit code means failure):

```bash
# Unit tests (assertions against the real response snapshot obs-api-sample.json; no network)
node src/services/__tests__/obs-adapter.test.mjs          # adapter: hierarchy derivation / log categorization / metric aggregation
node src/services/__tests__/metric-availability.test.mjs  # catalog ↔ query-service signal availability
node src/lib/__tests__/config.test.mjs                    # configuration priority and normalize semantics
node src/lib/__tests__/token-attrs.test.mjs               # span attribute utilities

# End-to-end (requires a live query service)
OBS_API_BASE=https://<query-service-host> node src/services/__tests__/obs-e2e.test.mjs
```

**Snapshot maintenance**:
`src/services/__fixtures__/obs-api-sample.json` is a captured snapshot of the
real interface — the source of truth for adapter unit tests and the API
documentation. When the query-service response shape changes, update the
snapshot first, then the adapter and tests (and sync the measured conventions
into Appendix B of the
[API Reference](./Observation%20Center%20API%20Reference.md)).

## 5. FAQ

### 5.1 Why are react / portal-sdk build externals?

The plugin shares the portal's React runtime and PortalContext singleton
(navigation requires it); the portal bundle-loader exposes the host SDK as
`window.OpenANPortalSDK` before plugin scripts load. Bundling react into the
plugin would create two React instances and break hooks.

### 5.2 How do I add a metric card?

1. Add the signal entry to the matching group in `src/metric-catalog.js`
   (name / prom / type / unit / dim / desc / attributes) — the dictionary page
   and Metric grouping pick it up automatically;
2. Add the catalog-name → query-service base-name mapping in
   `src/services/metric-map.js`'s `NAME_TO_BASE`;
3. If the card needs its own fetch shape, add a finalized card component in
   `src/ui/finalized-metric-cards.jsx` and register it in `src/ui/metric.jsx`'s
   `FINALIZED_METRIC_CARDS` (unregistered metrics fall back to the generic
   card + `resolveMetricCharts` path).

### 5.3 Why are i18n labels registered at bundle load time?

The portal bundle-loader registers the manifest's labelKeys **after** the
plugin script executes, and skips keys that already exist (`i18n.exists`) —
first registration wins. `i18n/menu-labels.js` therefore registers the zh
labels synchronously at module load and retries on multiple delayed ticks
(`addResource` is idempotent) to cover late portal i18n initialization —
avoiding any patch to the portal main bundle.

### 5.4 What is `window.__OPENAN_OBS_DATA_URL__`?

A legacy global variable (it used to point at a static JSON address). Today,
if its value does not end in `.json` it is treated as the query-service
baseUrl (the legacy branch in `lib/config.js`); `.json` addresses still serve
as the mock data source (`resolveDataUrl` in `lib/urls.js`).

### 5.5 Why does the detail page sometimes show an empty state?

Details load by traceId; list entries without a traceId
(storage-transient) get no fallback. This is deliberate: it avoids disguising
"cannot query" as "normal but empty".

## 6. Security and TLS Configuration

| Topic | Fact |
|---|---|
| Certificate validation | Direct browser connections require a valid server certificate (not expired / self-signed); on failure the browser refuses the connection (`ERR_CERT_DATE_INVALID` etc.) — **the frontend cannot bypass it**; `insecure` only makes the UI report the configuration honestly |
| CORS | The query service must allow the portal origin, otherwise direct requests are blocked by the browser |
| Same-origin deployment | To avoid exposing the query service publicly, use `baseUrl: ""` (empty string) to go through the portal reverse proxy; the portal's proxy rules and gateway carry authentication |
| Credentials | The plugin sends no credentials (no cookies / tokens / custom headers); the contract has no authentication fields |
