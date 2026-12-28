import asyncio
import contextvars
import logging
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional
from langgraph.graph import StateGraph, START, END

from app.agents.state import DefectAnalysisState
from app.agents.log_analysis_agent import log_analysis_agent_node
from app.agents.duplicate_agent import duplicate_agent_node
from app.agents.triage_agent import triage_agent_node
from app.agents.root_cause_agent import root_cause_agent_node
from app.agents.remediation_agent import remediation_agent_node

logger = logging.getLogger(__name__)

_stream_queue_var: contextvars.ContextVar[Optional[asyncio.Queue]] = contextvars.ContextVar(
    "defect_stream_queue", default=None
)


def _emit_event(payload: Dict[str, Any]) -> None:
    q = _stream_queue_var.get()
    if q is not None:
        q.put_nowait(payload)


def _wrap_agent_node(
    step_key: str,
    display_name: str,
    node_fn: Callable[[DefectAnalysisState], Any],
    fallback_fn: Callable[[DefectAnalysisState, str], Dict[str, Any]],
):
    async def _wrapped(state: DefectAnalysisState) -> Dict[str, Any]:
        _emit_event({
            "event": "agent_start",
            "agent": step_key,
            "label": display_name,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
        try:
            result = await node_fn(state)
            steps = result.get("workflow_steps") or state.get("workflow_steps") or []
            last_step = steps[-1] if steps else {}
            _emit_event({
                "event": "agent_complete",
                "agent": step_key,
                "label": display_name,
                "source": last_step.get("source", "rules"),
                "summary": last_step.get("summary", "Completed"),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
            return result
        except Exception as exc:
            logger.error(f"Agent '{display_name}' failed: {exc}", exc_info=True)
            reason = str(exc) or exc.__class__.__name__
            steps = list(state.get("workflow_steps", []))
            steps.append({
                "agent": display_name,
                "status": "failed",
                "source": "rules",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "summary": f"Failed: {reason}",
                "error": reason,
            })
            fallback = fallback_fn(state, reason)
            fallback["workflow_steps"] = steps
            _emit_event({
                "event": "agent_error",
                "agent": step_key,
                "label": display_name,
                "error": reason,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
            return fallback

    return _wrapped


def _fallback_log_analysis(state: DefectAnalysisState, reason: str) -> Dict[str, Any]:
    return {
        "parsed_log": {
            "exception_type": "UnknownException",
            "exception_message": f"Log analysis failed: {reason}",
            "sanitized_trace": state.get("raw_stack_trace") or "",
            "log_format": "Unstructured",
            "confidence_score": 0.0,
            "application_frames": [],
            "stdlib_frames": [],
            "noise_lines_removed": 0,
            "source": "rules",
            "error": reason,
        }
    }


def _fallback_triage(state: DefectAnalysisState, reason: str) -> Dict[str, Any]:
    return {
        "triage_info": {
            "severity": "High",
            "priority": "P2",
            "component": state.get("component") or "General",
            "confidence_score": 0.0,
            "triage_reasoning": f"Triage agent failed ({reason}); defaulted to High/P2.",
            "source": "rules",
            "error": reason,
        }
    }


def _fallback_duplicate(state: DefectAnalysisState, reason: str) -> Dict[str, Any]:
    return {
        "duplicate_info": {
            "duplicate_status": "New / Unmatched Issue",
            "is_duplicate": False,
            "duplicate_bug_id": None,
            "highest_similarity_score": 0.0,
            "match_summary": f"Duplicate detection failed: {reason}",
            "potential_matches": [],
            "related_bug_ids": [],
            "source": "rules",
            "error": reason,
        },
        "retrieved_docs": [],
    }


def _fallback_root_cause(state: DefectAnalysisState, reason: str) -> Dict[str, Any]:
    return {
        "root_cause_info": {
            "primary_hypothesis": f"Root cause analysis failed: {reason}",
            "secondary_hypotheses": [],
            "confidence_score": 0.0,
            "agent_reasoning": f"Agent error: {reason}",
            "primary_failure_mechanism": "Unavailable",
            "evidence_status": "Insufficient Evidence",
            "supporting_evidence": [],
            "root_cause_summary": f"Root cause analysis failed: {reason}",
            "detailed_explanation": f"Root cause analysis failed: {reason}",
            "source": "rules",
            "error": reason,
        }
    }


def _fallback_remediation(state: DefectAnalysisState, reason: str) -> Dict[str, Any]:
    return {
        "remediation_info": {
            "recommended_fixes": [],
            "suggested_patch_diff": None,
            "is_template_patch": False,
            "patch_label": None,
            "technical_recommendations": {
                "target_module": "Unknown",
                "code_modifications": [],
                "configuration_changes": [],
                "validation_steps": [],
                "error_handling_improvements": [],
            },
            "step_by_step_mitigation": [],
            "verification_testing_advice": "",
            "confidence_score": 0.0,
            "evidence_status": "Insufficient Evidence",
            "is_speculative": True,
            "source": "rules",
            "error": reason,
        },
        "status": "COMPLETED",
    }


def create_defect_analysis_graph():
    """
    Constructs and compiles the LangGraph StateGraph for multi-agent defect analysis & triage.
    Pipeline: START -> log_analysis -> triage -> duplicate_detection -> root_cause -> remediation -> END
    """
    workflow = StateGraph(DefectAnalysisState)

    workflow.add_node(
        "log_analysis",
        _wrap_agent_node("log_analysis", "LogAnalysisAgent", log_analysis_agent_node, _fallback_log_analysis),
    )
    workflow.add_node(
        "triage",
        _wrap_agent_node("triage", "TriageAgent", triage_agent_node, _fallback_triage),
    )
    workflow.add_node(
        "duplicate_detection",
        _wrap_agent_node("duplicate_detection", "DuplicateAgent", duplicate_agent_node, _fallback_duplicate),
    )
    workflow.add_node(
        "root_cause",
        _wrap_agent_node("root_cause", "RootCauseAgent", root_cause_agent_node, _fallback_root_cause),
    )
    workflow.add_node(
        "remediation",
        _wrap_agent_node("remediation", "RemediationAgent", remediation_agent_node, _fallback_remediation),
    )

    workflow.add_edge(START, "log_analysis")
    workflow.add_edge("log_analysis", "triage")
    workflow.add_edge("triage", "duplicate_detection")
    workflow.add_edge("duplicate_detection", "root_cause")
    workflow.add_edge("root_cause", "remediation")
    workflow.add_edge("remediation", END)

    return workflow.compile()


orchestrator_graph = create_defect_analysis_graph()


def build_initial_state(
    bug_id: str,
    title: str,
    description: str,
    stack_trace: str,
    raw_log_content: str,
    environment_details: str,
    repository: str = "General",
    component: str = "General",
) -> DefectAnalysisState:
    return {
        "bug_id": bug_id,
        "raw_title": title,
        "raw_description": description or "",
        "raw_stack_trace": stack_trace or "",
        "raw_log_content": raw_log_content or "",
        "environment_details": environment_details or "",
        "repository": repository or "General",
        "component": component or "General",
        "parsed_log": {},
        "triage_info": {},
        "duplicate_info": {},
        "root_cause_info": {},
        "remediation_info": {},
        "retrieved_docs": [],
        "status": "PROCESSING",
        "workflow_steps": [],
    }


async def run_defect_analysis_pipeline(
    bug_id: str,
    title: str,
    description: str,
    stack_trace: str,
    raw_log_content: str,
    environment_details: str,
    repository: str = "General",
    component: str = "General",
    event_queue: Optional[asyncio.Queue] = None,
) -> Dict[str, Any]:
    """
    Executes the multi-agent orchestration pipeline for a given bug submission.
    """
    initial_state = build_initial_state(
        bug_id=bug_id,
        title=title,
        description=description,
        stack_trace=stack_trace,
        raw_log_content=raw_log_content,
        environment_details=environment_details,
        repository=repository,
        component=component,
    )

    token = _stream_queue_var.set(event_queue)
    try:
        final_state = await orchestrator_graph.ainvoke(initial_state)
        return final_state
    except Exception as e:
        logger.error(f"Error executing multi-agent graph: {e}", exc_info=True)
        initial_state["status"] = "FAILED"
        initial_state["workflow_steps"].append({
            "agent": "Orchestrator",
            "status": "failed",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "summary": f"Pipeline execution error: {str(e)}",
            "error": str(e),
        })
        return initial_state
    finally:
        _stream_queue_var.reset(token)
