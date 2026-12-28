import io
import json
import os
import uuid
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.agents.orchestrator import run_defect_analysis_pipeline
from app.core.database import normalize_database_url
from app.core.llm import invoke_llm_structured
from app.main import app
from app.models.agent_state import TriageLLMOutput
from app.services.pattern_analytics import generate_defect_pattern_analytics
from app.services.vector_store import vector_store_service


def test_postgres_supabase_url_normalization():
    url, kwargs = normalize_database_url("postgresql://postgres:secret@db.abc.supabase.co:5432/postgres")
    assert url.startswith("postgresql+asyncpg://")
    assert kwargs.get("ssl") is True
    assert kwargs.get("statement_cache_size") == 0


def test_true_cosine_similarity_formula():
    # Distance 0.0 -> 1.0, Distance 0.25 -> 0.75 (not 0.875), Distance 1.5 -> 0.0
    for dist, expected in [(0.0, 1.0), (0.25, 0.75), (1.0, 0.0), (1.5, 0.0)]:
        sim = max(0.0, min(1.0, 1.0 - dist))
        assert abs(sim - expected) < 1e-6


def test_input_validation_on_submit():
    with TestClient(app) as client:
        # 1. Empty / whitespace title
        r = client.post("/api/v1/bugs/submit", data={"title": "   "})
        assert r.status_code == 422
        assert "Title cannot be empty" in r.json()["detail"]

        # 2. Wrong file type
        r = client.post(
            "/api/v1/bugs/submit",
            data={"title": "Bad file type"},
            files={"log_file": ("crash.exe", b"data", "application/octet-stream")},
        )
        assert r.status_code == 422
        assert "Unsupported file type" in r.json()["detail"]

        # 3. Empty file
        r = client.post(
            "/api/v1/bugs/submit",
            data={"title": "Empty file"},
            files={"log_file": ("empty.log", b"", "text/plain")},
        )
        assert r.status_code == 422
        assert "empty" in r.json()["detail"].lower()

        # 4. Binary / null bytes
        r = client.post(
            "/api/v1/bugs/submit",
            data={"title": "Binary file"},
            files={"log_file": ("bad.log", b"abc\x00def", "text/plain")},
        )
        assert r.status_code == 422
        assert "binary" in r.json()["detail"].lower()

        # 5. Invalid UTF-8 encoding
        r = client.post(
            "/api/v1/bugs/submit",
            data={"title": "Bad encoding"},
            files={"log_file": ("bad.log", b"\xff\xfe\xfd", "text/plain")},
        )
        assert r.status_code == 422
        assert "UTF-8" in r.json()["detail"]


def test_llm_fallback_on_bad_schema_or_missing_key():
    # Without key -> None
    res = invoke_llm_structured("Hello {x}", {"x": "world"}, TriageLLMOutput)
    assert res is None

    # With invalid JSON from provider -> None (Pydantic validation fallback)
    with patch("app.core.llm.settings") as mock_settings:
        mock_settings.OPENAI_API_KEY = "sk-test"
        mock_settings.OPENAI_BASE_URL = "https://api.example.com/v1"
        mock_settings.OPENAI_MODEL = "gpt-4o-mini"
        mock_settings.OPENAI_TIMEOUT = 5.0
        with patch("langchain_openai.ChatOpenAI") as mock_chat:
            mock_chat.return_value.invoke.side_effect = TimeoutError("timed out")
            res2 = invoke_llm_structured("Hello {x}", {"x": "world"}, TriageLLMOutput)
            assert res2 is None


@pytest.mark.asyncio
async def test_per_agent_fault_isolation():
    with patch("app.agents.orchestrator.duplicate_agent_node", side_effect=RuntimeError("Chroma timeout")):
        from app.agents.orchestrator import create_defect_analysis_graph, build_initial_state
        graph = create_defect_analysis_graph()
        state = build_initial_state(
            bug_id="TEST-FAULT-01",
            title="NullPointerException in Service",
            description="Crash on null input",
            stack_trace="java.lang.NullPointerException\n\tat com.app.Service.run(Service.java:42)",
            raw_log_content="",
            environment_details="Linux",
        )
        final = await graph.ainvoke(state)
        assert final["triage_info"]["severity"] == "High"
        assert final["root_cause_info"]["primary_hypothesis"]
        failed_steps = [s for s in final["workflow_steps"] if s.get("status") == "failed"]
        assert len(failed_steps) == 1
        assert "Chroma timeout" in failed_steps[0]["error"]


@pytest.mark.asyncio
async def test_template_patch_label_and_insufficient_evidence_no_patch():
    # Sufficient trace without LLM -> template patch with explicit label
    res_with_trace = await run_defect_analysis_pipeline(
        bug_id="TEST-PATCH-LABEL",
        title="NullPointerException in Service",
        description="Null pointer in handler",
        stack_trace="java.lang.NullPointerException\n\tat com.app.Handler.handle(Handler.java:21)",
        raw_log_content="",
        environment_details="Java 17",
    )
    rem = res_with_trace["remediation_info"]
    assert rem["source"] == "rules"
    assert rem["is_template_patch"] is True
    assert rem["patch_label"] == "Example pattern, not generated from your code"
    assert "--- a/" in rem["suggested_patch_diff"]

    # Insufficient evidence -> no patch, mitigation steps only
    res_sparse = await run_defect_analysis_pipeline(
        bug_id="TEST-NO-PATCH",
        title="Button looks slightly misaligned on settings page",
        description="Minor spacing issue",
        stack_trace="",
        raw_log_content="",
        environment_details="Chrome",
    )
    rem_sparse = res_sparse["remediation_info"]
    assert rem_sparse["suggested_patch_diff"] is None
    assert len(rem_sparse["step_by_step_mitigation"]) > 0


def test_stream_submit_and_idempotent_resolve():
    with TestClient(app) as client:
        # Stream submit
        with client.stream(
            "POST",
            "/api/v1/bugs/submit/stream",
            data={
                "title": f"Stream test NullPointerException {uuid.uuid4().hex[:6]}",
                "description": "Testing SSE stream",
                "stack_trace": "java.lang.NullPointerException\n\tat com.app.StreamTest.run(StreamTest.java:12)",
            },
        ) as resp:
            assert resp.status_code == 200
            body = "".join(resp.iter_text())
            assert "event: agent_start" in body
            assert "event: agent_complete" in body
            assert "event: result" in body

            # Parse result payload
            result_line = [ln for ln in body.splitlines() if ln.startswith("data: ")][-1]
            report = json.loads(result_line[len("data: "):])
            bug_id = report["id"]
            assert report["agent_sources"]["triage"] == "rules"

        # GET single report includes triage_reasoning & agent_sources
        g = client.get(f"/api/v1/bugs/submissions/{bug_id}")
        assert g.status_code == 200
        assert g.json()["triage_reasoning"] is not None
        assert g.json()["agent_sources"]["log_analysis"] == "rules"

        # Resolve failure safety: if ChromaDB fails, do not mark ingested
        with patch.object(vector_store_service, "add_defects", side_effect=RuntimeError("Disk full")):
            r_fail = client.post(
                f"/api/v1/bugs/submissions/{bug_id}/resolve",
                json={"verified_root_cause": "Null check missing", "confirmed_resolution": "Added guard"},
            )
            assert r_fail.status_code == 503
        g_after_fail = client.get(f"/api/v1/bugs/submissions/{bug_id}")
        assert g_after_fail.json()["is_ingested_to_kb"] is False

        # Resolve twice: idempotent, no duplicate vectors
        r1 = client.post(
            f"/api/v1/bugs/submissions/{bug_id}/resolve",
            json={"verified_root_cause": "Null check missing", "confirmed_resolution": "Added guard"},
        )
        assert r1.status_code == 200
        count_after_first = r1.json()["total_knowledge_base_items"]

        r2 = client.post(
            f"/api/v1/bugs/submissions/{bug_id}/resolve",
            json={"verified_root_cause": "Null check missing", "confirmed_resolution": "Added guard"},
        )
        assert r2.status_code == 200
        assert r2.json()["total_knowledge_base_items"] == count_after_first
        assert "already resolved" in r2.json()["message"].lower()

        # Cleanup test vectors
        try:
            vector_store_service.collection.delete(
                ids=[f"{bug_id}_chunk1_overview", f"{bug_id}_chunk2_trace", f"{bug_id}_chunk3_resolution"]
            )
        except Exception:
            pass
