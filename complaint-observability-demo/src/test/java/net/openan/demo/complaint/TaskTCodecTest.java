/*
 * Copyright (c) 2026 Huawei Technologies Co., Ltd.
 * All Rights Reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 *    Licensed under the Apache License, Version 2.0 (the "License"); you may
 *    not use this file except in compliance with the License. You may obtain
 *    a copy of the License at
 *
 *         http://www.apache.org/licenses/LICENSE-2.0
 *
 *    Unless required by applicable law or agreed to in writing, software
 *    distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
 *    WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
 *    License for the specific language governing permissions and limitations
 *    under the License.
 */

package net.openan.demo.complaint;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TaskTCodecTest {
    @Test
    void simulatedUsageTracksEachModelCallAndInputSize() {
        List<List<Long>> usage = new ArrayList<>();
        StaticLlmClient client = new StaticLlmClient((input, output) -> usage.add(List.of(input, output)));
        Map<String, Object> schema = Map.of("properties", Map.of("passed", Map.of()));
        client.structured(List.of(Map.of("content", "投诉")), schema, null, null);
        client.structured(List.of(Map.of("content", "投诉诊断需要更多上下文")), schema, null, null);
        assertEquals(2, usage.size());
        assertTrue(usage.get(1).get(0) > usage.get(0).get(0));
        assertTrue(usage.get(0).get(1) > 0);
        assertEquals(usage.get(0).get(1), usage.get(1).get(1));
    }

    @Test
    void deterministicLlmPassesClientGenerationAndServerValidation() {
        TaskTCodec codec = new TaskTCodec(Path.of("src/main/resources/a2at/demo.env"));
        String prompt = codec.encode("请诊断跨地市专线质差投诉").promptText();

        assertTrue(prompt.contains("电路编号：广汕VC-8526"));
        assertTrue(codec.validate(prompt).success());
    }
}
