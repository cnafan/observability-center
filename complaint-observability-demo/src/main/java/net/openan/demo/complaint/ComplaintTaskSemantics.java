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

import java.util.Map;

/** Business task fields used by the private-line complaint storyline. */
final class ComplaintTaskSemantics {
    static final String CIRCUIT = "电路编号：广汕VC-8526；产品编号：30122075634；"
            + "A端接入端口：P10003-C01-1-1-ETH；Z端接入端口：P10004-D01-1-1-ETH.353";
    private static final String WEST_PORT = "接入端口名称：P10003-C01-1-1-ETH.409（cvlan=409）";
    private static final String EAST_PORT = "接入端口名称：P10004-D01-1-1-ETH.353";

    private ComplaintTaskSemantics() {
    }

    static void apply(Map<String, Object> metadata, String targetAgent, String skill) {
        metadata.put("demo.task.type", taskType(skill));
        metadata.put("demo.task.object", taskObject(targetAgent, skill));
        metadata.put("demo.task.context", taskContext(targetAgent, skill));
    }

    static void applyRestoration(Map<String, Object> metadata) {
        apply(metadata, "Transport Complaint Agent", "Leased-Line Complaint Restoration");
        metadata.put("demo.task.context", "投诉工单编号：WO-20261028-5829；电路：广汕VC-8526；"
                + "诊断结论：粤西SPN端口收光弱光、发光正常，光纤整体损耗大；"
                + "接入端口：P10003-C01-1-1-ETH.409；处置方案：PROTECT_PATH_FAULT场景下执行隧道调优；"
                + "授权状态：已获动网授权。");
    }

    static String taskType(Map<String, Object> metadata) {
        Object value = metadata.get("demo.task.type");
        return value == null ? String.valueOf(metadata.getOrDefault("demo.skill", "unknown")) : String.valueOf(value);
    }

    static String taskObject(Map<String, Object> metadata) {
        Object value = metadata.get("demo.task.object");
        return value == null ? String.valueOf(metadata.getOrDefault("demo.step", "unknown")) : String.valueOf(value);
    }

    private static String taskType(String skill) {
        return switch (skill) {
            case "Leased-Line Complaint Diagnosis", "Leased-Line Fault Locating and Restoration",
                    "Regional Diagnosis" -> "集客专线业务投诉诊断";
            case "Leased-Line Complaint Restoration", "Regional Restoration" -> "集客专线业务投诉抢通";
            case "Regional Authorization" -> "集客专线业务抢通动网操作授权";
            default -> skill;
        };
    }

    private static String taskObject(String targetAgent, String skill) {
        if ("West-GD NETSpirit".equals(targetAgent)
                && (skill.contains("Diagnosis") || skill.contains("Fault Locating")
                        || skill.contains("Restoration") || skill.contains("Authorization"))) {
            return WEST_PORT;
        }
        if ("East-GD NETSpirit".equals(targetAgent)
                && (skill.contains("Diagnosis") || skill.contains("Fault Locating"))) {
            return EAST_PORT;
        }
        return CIRCUIT;
    }

    private static String taskContext(String targetAgent, String skill) {
        if ("West-GD NETSpirit".equals(targetAgent)
                && (skill.contains("Diagnosis") || skill.contains("Fault Locating"))) {
            return "投诉分类：专线质差；负责片区：粤西；告警区域：GX-NMS；"
                    + "接入端口：P10003-C01-1-1-ETH；端口下存在多个业务接入口，等待Negotiation-T确认cvlan。";
        }
        if ("East-GD NETSpirit".equals(targetAgent)
                && (skill.contains("Diagnosis") || skill.contains("Fault Locating"))) {
            return "投诉分类：专线质差；负责片区：粤东；告警区域：GD-NMS。";
        }
        return "故障发生时间：2026-10-28 10:20:08；故障现象：专线质差；"
                + "投诉工单编号：WO-20261028-5829；投诉所在城市：广州。";
    }
}
