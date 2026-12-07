# Copyright (c) 2026 Huawei Technologies Co., Ltd.
# All Rights Reserved.
#
# SPDX-License-Identifier: Apache-2.0

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from observability_query_service.repository import SourceUnavailable, WorkflowRepository
from observability_query_service.service import WorkflowQueryService


class StorageQueryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "run-1.json").write_text(json.dumps({
            "runId": "run-1", "workflowId": "unknown", "success": True,
            "serviceName": "complaint-waimo", "history": []
        }), encoding="utf-8")
        self.repo = WorkflowRepository(self.root, "http://prom", "http://jaeger", "http://search", "logs", 1000)

    def test_trace_id_requires_exact_log_match_and_no_nearest_trace_guess(self):
        requests = []
        def request(url, body=None):
            requests.append((url, body))
            return {"hits": {"hits": []}}
        with patch.object(self.repo, "_request_json", side_effect=request):
            task = self.repo.find("run-1")
        self.assertEqual(task["traceId"], "")
        self.assertFalse(any("trace-summaries" in url for url, _ in requests))
        self.assertIn({"term": {"attributes.run_id": "run-1"}}, requests[0][1]["query"]["bool"]["should"])

    def test_signals_query_three_backends(self):
        task = {"runId": "run-1", "workflowId": "w", "traceId": "abc", "spanCount": 1,
                "startedAt": "2026-11-28T00:00:00Z", "durationMs": 1000, "metricServiceNames": ["complaint-waimo"]}
        def request(url, body=None):
            if "/api/v3/traces/" in url:
                return {"result": {"resourceSpans": [{"scopeSpans": [{"spans": [{"spanId": "1"}]}]}]}}
            if "/_search" in url:
                return {"hits": {"total": {"value": 1}, "hits": [{"_source": {"body": "ok"}}]}}
            return {"status": "success", "data": {"result": [{"values": [[1, "2"]]}]}}
        with patch.object(self.repo, "_request_json", side_effect=request):
            self.assertEqual(self.repo.trace(task, {})["sourceStatus"]["trace"]["status"], "ready")
            self.assertEqual(self.repo.logs(task, {})["items"][0]["body"]["stringValue"], "ok")
            metrics = self.repo.metrics(task, {"metric": "workflowCount"})
            self.assertEqual(metrics["collection"]["scope"], "service")
            self.assertTrue(metrics["partial"])

    def test_single_jvm_report_uses_case_service_name_for_metrics(self):
        report = {"runId": "single", "case": "success", "transportMode": "http", "history": []}
        self.assertEqual(self.repo._report_service_name(report), "complaint-demo-success")
        self.assertEqual(self.repo._metric_service_names(report, self.root / "single.json", None),
                         ["complaint-demo-success"])
        report["case"] = "authorization-denied"
        self.assertEqual(self.repo._report_service_name(report), "complaint-demo-authorization-denied")
        report["serviceName"] = "explicit-service"
        self.assertEqual(self.repo._report_service_name(report), "explicit-service")
        self.assertEqual(self.repo._report_service_name({"transportMode": "multi-http"}), "complaint-waimo")

    def test_logs_match_run_or_trace_and_convert_storage_fields(self):
        task = {"runId": "run-1", "traceId": "abc"}
        response = {"hits": {"total": {"value": 1}, "hits": [{"_source": {
            "body": "step started", "traceId": "abc", "severityNumber": 9,
            "severityText": "", "time": "1970-01-01T00:00:00Z",
            "observedTimestamp": "2026-11-30T07:25:37.918424830Z"}}]}}
        with patch.object(self.repo, "_request_json", return_value=response) as request:
            result = self.repo.logs(task, {"severity": "INFO"})
        clauses = request.call_args.args[1]["query"]["bool"]["should"]
        self.assertIn({"term": {"traceId": "abc"}}, clauses)
        self.assertEqual(result["items"][0]["severityText"], "INFO")
        self.assertEqual(result["items"][0]["timeUnixNano"], "0")
        self.assertEqual(result["items"][0]["observedTimestampUnixNano"], "1796023537918424830")
        self.assertIn("range", request.call_args.args[1]["query"]["bool"]["filter"][0]["bool"]["should"][1])

    def test_logs_return_event_name_from_storage_or_attributes(self):
        task = {"runId": "run-1", "traceId": "abc"}
        response = {"hits": {"total": {"value": 2}, "hits": [{"_source": {
            "body": "message sent", "event_name": "a2a.message.sent"}}, {"_source": {
            "body": "step completed", "attributes": {"event.name": "workflow.step.completed"}}}]}}
        with patch.object(self.repo, "_request_json", return_value=response):
            result = self.repo.logs(task, {})
        self.assertEqual([item["eventName"] for item in result["items"]],
                         ["a2a.message.sent", "workflow.step.completed"])

    def test_logs_do_not_match_unrelated_traces_and_report_truncation(self):
        with patch.object(self.repo, "_request_json", return_value={"hits": {"total": {"value": 201}, "hits": []}}) as request:
            result = self.repo.logs({"runId": "run-1", "traceId": ""}, {})
        self.assertTrue(result["partial"])
        self.assertEqual(len(request.call_args.args[1]["query"]["bool"]["should"]), 2)

    def test_trace_details_supply_real_time_without_storage_report(self):
        trace = {"result": {"resourceSpans": [{"scopeSpans": [{"spans": [
            {"traceId": "abc", "startTimeUnixNano": "1000000000", "endTimeUnixNano": "3500000000"},
            {"traceId": "abc", "startTimeUnixNano": "2000000000", "endTimeUnixNano": "3000000000"}]}]}]}}
        with patch.object(self.repo, "_trace_id_for_run", return_value="abc"), \
             patch.object(self.repo, "_request_json", return_value=trace):
            task = self.repo.find("run-1")
        self.assertEqual(task["startedAt"], "1970-01-01T00:00:01Z")
        self.assertEqual(task["durationMs"], 2500)
        self.assertEqual(task["spanCount"], 2)

    def test_new_catalog_metrics_are_selectable(self):
        task = {"runId": "run-1", "workflowId": "w", "spanCount": 0,
                "startedAt": "2026-11-28T00:00:00Z", "durationMs": 1000, "metricServiceNames": ["complaint-waimo"]}
        with patch.object(self.repo, "_prom_query_range", return_value=[]) as query:
            for key in ("taskCount", "stepCount", "substepCount", "authorizationExecuteCount", "inputTokens", "outputTokens", "streamingDurationCount"):
                result = self.repo.metrics(task, {"metric": key})
                self.assertEqual(len(result["signals"]), 1, key)
                self.assertIn(self.repo.METRICS[key], query.call_args.args[0])

    def test_unavailable_source_is_reported(self):
        with patch.object(self.repo, "_trace_id_for_run", return_value="abc"), \
             patch.object(self.repo, "_request_json", side_effect=SourceUnavailable("offline")):
            result = WorkflowQueryService(self.repo).get_trace("run-1", {})
        self.assertTrue(result["partial"])
        self.assertEqual(result["sourceStatus"]["trace"]["status"], "unavailable")

    def test_list_and_detail_return_steps_from_run_report_history(self):
        (self.root / "run-2.json").write_text(json.dumps({
            "runId": "run-2", "workflowId": "w-2", "success": True,
            "history": [{"step": "投诉受理", "task": "投诉受理：从流程中心抓取投诉工单", "agent": "WAIMO Complaint Agent", "status": "success"},
                        {"step": "投诉报结", "task": "投诉报结：确认问题已解决", "agent": "WAIMO Complaint Agent", "status": "success"}]
        }), encoding="utf-8")
        with patch.object(self.repo, "_trace_id_for_run", return_value=""):
            listed = next(item for item in WorkflowQueryService(self.repo).list_workflows({})["items"] if item["runId"] == "run-2")
            detail = WorkflowQueryService(self.repo).get_workflow("run-2")
        self.assertEqual(listed["stepCount"], 2)
        self.assertEqual(listed["steps"], [{"name": "投诉受理", "owner": "WAIMO Complaint Agent", "status": "success"},
                                           {"name": "投诉报结", "owner": "WAIMO Complaint Agent", "status": "success"}])
        self.assertEqual(detail["stepCount"], 2)
        self.assertEqual([step["name"] for step in detail["steps"]], ["投诉受理", "投诉报结"])
        # 没有步骤记录的执行返回 0 和空列表，而不是缺少字段
        empty = next(item for item in WorkflowQueryService(self.repo).list_workflows({})["items"] if item["runId"] == "run-1")
        self.assertEqual((empty["stepCount"], empty["steps"]), (0, []))

    def test_detail_reports_actual_health_and_missing_psop(self):
        with patch.object(self.repo, "_trace_id_for_run", return_value=""), \
             patch.object(self.repo, "health", return_value={"trace": "unavailable", "log": "ready", "metric": "ready"}):
            result = WorkflowQueryService(self.repo).get_workflow("run-1")
        self.assertIsNone(result["psop"])
        self.assertTrue(result["partial"])
        self.assertEqual(result["sourceStatus"]["trace"]["status"], "unavailable")

    def test_prometheus_error_is_not_treated_as_empty(self):
        with patch.object(self.repo, "_request_json", return_value={"status": "error", "error": "bad query"}):
            from datetime import datetime, timezone
            now = datetime.now(timezone.utc)
            with self.assertRaises(SourceUnavailable):
                self.repo._prom_query_range("x", now, now, 15)


if __name__ == "__main__":
    unittest.main()
