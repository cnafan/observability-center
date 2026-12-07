/*
 * Copyright (c) 2026 Huawei Technologies Co., Ltd.
 * All Rights Reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 *    Licensed under the Apache License, Version 2.0 (the License); you may
 *    not use this file except in compliance with the License. You may obtain
 *    a copy of the License at
 *
 *         http://www.apache.org/licenses/LICENSE-2.0
 *
 *    Unless required by applicable law or agreed to in writing, software
 *    distributed under the License is distributed on an AS IS BASIS, WITHOUT
 *    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
 *    License for the specific language governing permissions and limitations
 *    under the License.
 */
package net.openan.demo.complaint;

import java.time.Duration;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import io.opentelemetry.context.Context;
import io.opentelemetry.api.trace.Span;
import java.util.Map;
import net.openan.observability.Observability;
import net.openan.observability.LogSeverity;
import net.openan.observability.TraceContextPropagation;

/** Correlates a preconfigured webhook's response with the waiting diagnosis task. */
final class DiagnosisCallbacks {
    private static final ObjectMapper JSON = new ObjectMapper();
    record Result(String runId, String taskId, boolean success, String summary, String a2aTaskId, String a2aContextId) {
        Result(String runId, String taskId, boolean success) { this(runId, taskId, success, "", taskId, runId); }
        Result(String runId, String taskId, boolean success, String summary) { this(runId, taskId, success, summary, taskId, runId); }
    }
    private record Key(String runId, String taskId) { }
    private record RemoteKey(String taskId, String contextId) { }
    private record Candidate(Result result, Context context, String traceAssociation) { }
    private static final class Pending {
        final CompletableFuture<Result> future;
        final Context context;
        final boolean requireBinding;
        final Map<RemoteKey, Candidate> early = new java.util.LinkedHashMap<>();
        RemoteKey expected;
        Pending(CompletableFuture<Result> future, Context context, boolean requireBinding) {
            this.future = future; this.context = context; this.requireBinding = requireBinding;
        }
    }
    private final ConcurrentHashMap<Key, Pending> pending = new ConcurrentHashMap<>();
    private final Observability observe;
    private static final TraceContextPropagation.Getter<Map<String, String>> HEADERS = new TraceContextPropagation.Getter<>() {
        @Override public Iterable<String> keys(Map<String, String> values) { return values.keySet(); }
        @Override public String get(Map<String, String> values, String key) {
            return values.entrySet().stream().filter(entry -> entry.getKey().equalsIgnoreCase(key))
                    .map(Map.Entry::getValue).findFirst().orElse(null);
        }
    };

    DiagnosisCallbacks() { this(null); }
    DiagnosisCallbacks(Observability observe) { this.observe = observe; }

    CompletableFuture<Result> expect(String runId, String taskId, Duration timeout) {
        return expect(runId, taskId, timeout, false);
    }

    CompletableFuture<Result> expect(String runId, String taskId, Duration timeout, boolean requireBinding) {
        Key key = key(runId, taskId);
        if (timeout == null || timeout.isZero() || timeout.isNegative()) {
            throw new IllegalArgumentException("timeout must be positive");
        }
        CompletableFuture<Result> future = new CompletableFuture<>();
        Pending registration = new Pending(future, Context.current(), requireBinding);
        if (pending.putIfAbsent(key, registration) != null) {
            throw new IllegalStateException("diagnosis callback is already registered");
        }
        future.orTimeout(timeout.toMillis(), TimeUnit.MILLISECONDS)
                .whenComplete((result, failure) -> pending.remove(key, registration));
        return future;
    }

    boolean receive(Result result) {
        Objects.requireNonNull(result, "result");
        Pending registration = pending.get(key(result.runId(), result.taskId()));
        if (registration == null) return false;
        try (var scope = registration.context.makeCurrent()) {
            return registration.future.complete(result);
        }
    }

    void bindAccepted(String runId, String taskId, String a2aTaskId, String a2aContextId) {
        Pending registration = pending.get(key(runId, taskId));
        if (registration == null) throw new IllegalStateException("diagnosis callback is no longer pending");
        RemoteKey expected = remoteKey(a2aTaskId, a2aContextId);
        synchronized (registration) {
            if (registration.expected != null && !registration.expected.equals(expected))
                throw new IllegalStateException("diagnosis task is already bound");
            registration.expected = expected;
            Candidate candidate = registration.early.remove(expected);
            registration.early.clear();
            if (candidate != null) complete(registration, candidate);
        }
    }

    /** Consumes a v1 A2A StreamResponse statusUpdate, never task text or artifacts. */
    boolean receiveWebhook(String body) throws IOException {
        return receiveWebhook(body, Map.of());
    }

    /** Associates the incoming notification with its registered task before completing it. */
    boolean receiveWebhook(String body, Map<String, String> headers) throws IOException {
        JsonNode root = JSON.readTree(body);
        JsonNode event = root == null ? null : root.get("statusUpdate");
        if (event == null || !event.isObject()) throw new IllegalArgumentException("statusUpdate required");
        String a2aTaskId = event.path("taskId").asText("");
        String a2aContextId = event.path("contextId").asText("");
        String runId = event.path("metadata").path("demo.run_id").asText(a2aContextId);
        String taskId = event.path("metadata").path("demo.psop_task_id").asText(a2aTaskId);
        String state = event.path("status").path("state").asText("");
        if (!state.equals("TASK_STATE_COMPLETED") && !state.equals("TASK_STATE_FAILED")) {
            throw new IllegalArgumentException("terminal task state required");
        }
        String summary = event.path("metadata").path("demo.diagnosis_summary").asText("");
        if (a2aTaskId.isBlank() || a2aContextId.isBlank()) throw new IllegalArgumentException("A2A task and context IDs required");
        Pending registration = pending.get(key(runId, taskId));
        if (registration == null) return false;
        Context incoming = TraceContextPropagation.extract(headers == null ? Map.of() : headers, HEADERS);
        var expected = Span.fromContext(registration.context).getSpanContext();
        var actual = Span.fromContext(incoming).getSpanContext();
        String traceAssociation = !actual.isValid() ? "missing" : !expected.isValid() ? "unverified"
                : expected.getTraceId().equals(actual.getTraceId()) ? "matched" : "mismatch";
        Context logContext = "matched".equals(traceAssociation) ? incoming
                : expected.isValid() ? registration.context : Context.root();
        Candidate candidate = new Candidate(new Result(runId, taskId, state.equals("TASK_STATE_COMPLETED"), summary,
                a2aTaskId, a2aContextId), logContext, traceAssociation);
        RemoteKey remote = remoteKey(a2aTaskId, a2aContextId);
        synchronized (registration) {
            if (registration.requireBinding && registration.expected == null) {
                if (registration.early.size() >= 16 || registration.early.containsKey(remote)) return false;
                registration.early.put(remote, candidate);
                return true;
            }
            if (registration.requireBinding && !remote.equals(registration.expected)) return false;
            return complete(registration, candidate);
        }
    }

    private boolean complete(Pending registration, Candidate candidate) {
        Result result = candidate.result();
        boolean accepted;
        try (var scope = registration.context.makeCurrent()) { accepted = registration.future.complete(result); }
        if (accepted && observe != null) {
            observe.logRecord("demo.webhook.received", LogSeverity.INFO, "Diagnosis notification received",
                    Map.of("run_id", result.runId(), "workflow.task_id", result.taskId(), "gen_ai.agent.a2a.task_id", result.a2aTaskId(),
                            "gen_ai.agent.a2a.context_id", result.a2aContextId(), "demo.webhook.trace_context", candidate.traceAssociation()),
                    null, null, candidate.context());
        }
        return accepted;
    }

    private static RemoteKey remoteKey(String taskId, String contextId) {
        if (taskId == null || taskId.isBlank() || contextId == null || contextId.isBlank())
            throw new IllegalArgumentException("A2A task and context IDs required");
        return new RemoteKey(taskId, contextId);
    }

    private static Key key(String runId, String taskId) {
        if (runId == null || runId.isBlank() || taskId == null || taskId.isBlank()) {
            throw new IllegalArgumentException("runId and taskId are required");
        }
        return new Key(runId, taskId);
    }
}
