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

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import net.openan.observability.ObservationSpan;
import net.openan.observability.Observability;
import net.openan.observability.SignalKind;
import org.a2aproject.sdk.server.tasks.AgentEmitter;
import org.a2aproject.sdk.spec.TextPart;

/** Associates the active restoration stream with the original workflow run. */
final class RestorationStreams {
    private record Stream(AgentEmitter emitter, Observability observe, ObservationSpan parent) { }
    private static final ConcurrentHashMap<String, Stream> ACTIVE = new ConcurrentHashMap<>();
    private RestorationStreams() { }

    static void register(String runId, AgentEmitter emitter, Observability observe) {
        if (ACTIVE.putIfAbsent(runId, new Stream(emitter, observe, null)) != null)
            throw new IllegalStateException("Restoration stream already active");
    }

    static void setParent(String runId, ObservationSpan span) {
        ACTIVE.computeIfPresent(runId, (key, old) -> new Stream(old.emitter(), old.observe(), span));
    }

    static void emit(String runId, String stage, String text) {
        Stream stream = ACTIVE.get(runId);
        if (stream == null || stream.parent() == null) throw new IllegalStateException("Restoration stream unavailable");
        boolean append = false;
        boolean lastChunk = true;
        Map<String, Object> attributes = new java.util.LinkedHashMap<>();
        attributes.put("operation.name", "SendStreamingMessage");
        attributes.put("task_id", stream.emitter().getTaskId());
        attributes.put("context_id", stream.emitter().getContextId());
        attributes.put("streaming-event", "TaskArtifactUpdateEvent");
        attributes.put("artifact.name", stage);
        attributes.put("artifact.append", append);
        attributes.put("artifact.last_chunk", lastChunk);
        attributes.put("parts.number", 1L);
        attributes.put("transport", "HTTP+JSON");
        attributes.put("protocol.version", org.a2aproject.sdk.spec.AgentInterface.CURRENT_PROTOCOL_VERSION);
        attributes.put("response", A2AObservationAttributes.artifactUpdateResponse(stage, append, lastChunk, 1));
        try (ObservationSpan event = stream.observe().trace("SendStreamingMessage-event", SignalKind.SERVER,
                attributes, stream.parent())) {
            stream.emitter().addArtifact(List.of(new TextPart(text)), stage, stage,
                    Map.of("demo.stage", stage), append, lastChunk);
            event.ok();
        }
    }

    static void finish(String runId, boolean success) {
        Stream stream = ACTIVE.remove(runId);
        if (stream == null || stream.parent() == null) return;
        try (ObservationSpan end = stream.observe().trace("SendStreamingMessage-end", SignalKind.SERVER,
                Map.of(), stream.parent())) {
            if (success) end.ok(); else end.error();
        }
    }
}
