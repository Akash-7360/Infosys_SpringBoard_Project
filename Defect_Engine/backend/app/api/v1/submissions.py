import asyncio
import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.agents.orchestrator import run_defect_analysis_pipeline
from app.core.config import settings
from app.core.database import AsyncSessionLocal, get_db
from app.core.limiter import limiter
from app.models.bug_submission import (
    BugSubmission,
    BugSubmissionResponse,
    HistoricalBugItem,
    KnowledgeBaseStatsResponse,
    ResolveBugRequest,
    ResolveBugResponse,
)
from app.services.vector_store import vector_store_service

router = APIRouter()

ALLOWED_LOG_EXTENSIONS = {".log", ".txt", ".json"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_LOG_CHARS = 200_000


async def _validate_and_prepare_inputs(
    title: str,
    description: Optional[str],
    stack_trace: Optional[str],
    log_file: Optional[UploadFile],
) -> Tuple[str, str, str, str, Optional[str]]:
    """
    Validates submission text fields and optional uploaded log file.
    Returns (clean_title, clean_desc, clean_trace, combined_log, file_name).
    """
    clean_title = (title or "").strip()
    if not clean_title:
        raise HTTPException(status_code=422, detail="Title cannot be empty or whitespace only.")
    if len(clean_title) > 255:
        raise HTTPException(status_code=422, detail="Title must be 255 characters or fewer.")

    clean_desc = (description or "").strip()
    if len(clean_desc) > 50_000:
        raise HTTPException(status_code=422, detail="Description exceeds 50,000 characters.")

    clean_trace = stack_trace or ""
    file_content = ""
    file_name: Optional[str] = None

    if log_file and log_file.filename:
        file_name = log_file.filename
        _, ext = os.path.splitext(file_name.lower())
        if ext not in ALLOWED_LOG_EXTENSIONS:
            raise HTTPException(
                status_code=422,
                detail=f"Unsupported file type '{ext or 'none'}'. Allowed types: .log, .txt, .json.",
            )

        content_bytes = await log_file.read()
        if len(content_bytes) == 0:
            raise HTTPException(status_code=422, detail="Uploaded log file is empty.")
        if len(content_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=422,
                detail=f"Uploaded file exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB size limit.",
            )
        if b"\x00" in content_bytes:
            raise HTTPException(
                status_code=422,
                detail="Uploaded file appears to be binary. Please upload plain UTF-8 text, .log, or .json.",
            )
        try:
            file_content = content_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(
                status_code=422,
                detail="Uploaded file encoding is not valid UTF-8 text.",
            )

    if len(clean_trace) > MAX_LOG_CHARS:
        clean_trace = clean_trace[:MAX_LOG_CHARS] + "\n[truncated after 200,000 characters]"

    combined_log = file_content if file_content else clean_trace
    if len(combined_log) > MAX_LOG_CHARS:
        combined_log = combined_log[:MAX_LOG_CHARS] + "\n[truncated after 200,000 characters]"

    return clean_title, clean_desc, clean_trace, combined_log, file_name


def _extract_agent_sources(
    parsed_log: Optional[dict],
    triage_info: Optional[dict],
    dup_info: Optional[dict],
    rc_info: Optional[dict],
    rem_info: Optional[dict],
) -> Dict[str, str]:
    return {
        "log_analysis": (parsed_log or {}).get("source", "rules"),
        "triage": (triage_info or {}).get("source", "rules"),
        "duplicate_detection": (dup_info or {}).get("source", "rules"),
        "root_cause": (rc_info or {}).get("source", "rules"),
        "remediation": (rem_info or {}).get("source", "rules"),
    }


def _deserialize_similar_bugs(db_bug: BugSubmission, dup_info: Optional[dict]) -> List[HistoricalBugItem]:
    """Helper to reconstruct similar_bugs list from JSON column or duplicate_info candidates."""
    if db_bug.similar_bugs_json:
        try:
            raw = json.loads(db_bug.similar_bugs_json)
            return [
                HistoricalBugItem(
                    bug_id=b.get("bug_id", ""),
                    repository=b.get("repository", ""),
                    component=b.get("component", ""),
                    title=b.get("title", ""),
                    description=b.get("description", ""),
                    stack_trace=b.get("stack_trace", ""),
                    resolution=b.get("resolution", ""),
                    similarity_score=b.get("similarity_score", 0.0),
                    root_cause=b.get("root_cause"),
                    offending_function=b.get("offending_function"),
                )
                for b in raw
            ]
        except Exception:
            pass
    if dup_info and dup_info.get("potential_matches"):
        return [
            HistoricalBugItem(
                bug_id=m.get("bug_id", ""),
                repository=m.get("repository", ""),
                component=m.get("component", ""),
                title=m.get("title", ""),
                description="",
                stack_trace=m.get("stack_trace", ""),
                resolution=m.get("resolution", ""),
                similarity_score=m.get("similarity_score", 0.0),
                root_cause=m.get("root_cause"),
                offending_function=None,
            )
            for m in dup_info.get("potential_matches", [])
        ]
    return []


def _build_response_from_db(db_bug: BugSubmission) -> BugSubmissionResponse:
    parsed_log = json.loads(db_bug.parsed_log_json) if db_bug.parsed_log_json else None
    steps = json.loads(db_bug.agent_logs_json) if db_bug.agent_logs_json else []
    triage_info = json.loads(db_bug.triage_json) if db_bug.triage_json else None
    rc_info = json.loads(db_bug.root_cause_json) if db_bug.root_cause_json else None
    dup_info = json.loads(db_bug.duplicate_json) if db_bug.duplicate_json else None
    rem_info = json.loads(db_bug.remediation_json) if db_bug.remediation_json else None
    similar_items = _deserialize_similar_bugs(db_bug, dup_info)

    triage_reasoning = (triage_info or {}).get("triage_reasoning")
    agent_sources = _extract_agent_sources(parsed_log, triage_info, dup_info, rc_info, rem_info)

    return BugSubmissionResponse(
        id=db_bug.id,
        title=db_bug.title,
        description=db_bug.description,
        stack_trace=db_bug.stack_trace,
        environment_details=db_bug.environment_details,
        log_file_name=db_bug.log_file_name,
        repository=db_bug.repository,
        component=db_bug.component,
        severity=db_bug.severity,
        priority=db_bug.priority,
        triage_reasoning=triage_reasoning,
        is_duplicate=db_bug.is_duplicate,
        duplicate_of_id=db_bug.duplicate_of_id,
        root_cause=db_bug.root_cause,
        confidence_score=db_bug.confidence_score or 0.0,
        suggested_fix=db_bug.suggested_fix,
        remediation_steps=db_bug.remediation_steps,
        status=db_bug.status,
        created_at=db_bug.created_at,
        parsed_log=parsed_log,
        workflow_steps=steps,
        similar_bugs=similar_items,
        triage_info=triage_info,
        root_cause_info=rc_info,
        duplicate_info=dup_info,
        remediation_info=rem_info,
        agent_sources=agent_sources,
        resolved_at=db_bug.resolved_at,
        verified_resolution=db_bug.verified_resolution,
        is_ingested_to_kb=db_bug.is_ingested_to_kb or False,
        kb_chunk_ids=db_bug.kb_chunk_ids,
    )


async def _persist_pipeline_result(
    db: AsyncSession,
    bug_id: str,
    title: str,
    description: str,
    stack_trace: str,
    environment_details: Optional[str],
    file_name: Optional[str],
    repository: Optional[str],
    component: Optional[str],
    pipeline_result: Dict[str, Any],
) -> BugSubmissionResponse:
    triage = pipeline_result.get("triage_info", {})
    dup = pipeline_result.get("duplicate_info", {})
    rc = pipeline_result.get("root_cause_info", {})
    rem = pipeline_result.get("remediation_info", {})
    parsed_log = pipeline_result.get("parsed_log", {})
    retrieved = pipeline_result.get("retrieved_docs", [])
    steps = pipeline_result.get("workflow_steps", [])

    steps_list = rem.get("step_by_step_mitigation", [])
    mitigation_str = "\n".join([f"{i+1}. {step}" for i, step in enumerate(steps_list)])
    confidence_val = float(rc.get("confidence_score") or triage.get("confidence_score") or 0.0)

    db_bug = BugSubmission(
        id=bug_id,
        title=title,
        description=description or None,
        stack_trace=stack_trace or None,
        environment_details=environment_details,
        log_file_name=file_name,
        repository=repository,
        component=triage.get("component") or component,
        severity=triage.get("severity", "High"),
        priority=triage.get("priority", "P2"),
        is_duplicate=dup.get("is_duplicate", False),
        duplicate_of_id=dup.get("duplicate_bug_id"),
        root_cause=rc.get("detailed_explanation") or rc.get("root_cause_summary"),
        confidence_score=confidence_val,
        suggested_fix=rem.get("suggested_patch_diff"),
        remediation_steps=mitigation_str,
        parsed_log_json=json.dumps(parsed_log),
        agent_logs_json=json.dumps(steps),
        triage_json=json.dumps(triage),
        root_cause_json=json.dumps(rc),
        duplicate_json=json.dumps(dup),
        remediation_json=json.dumps(rem),
        similar_bugs_json=json.dumps(retrieved),
        status="COMPLETED",
    )

    db.add(db_bug)
    await db.commit()
    await db.refresh(db_bug)
    return _build_response_from_db(db_bug)


@router.post("/submit", response_model=BugSubmissionResponse)
@limiter.limit(settings.SUBMISSION_RATE_LIMIT)
async def submit_bug_report(
    request: Request,
    title: str = Form(...),
    description: Optional[str] = Form(None),
    stack_trace: Optional[str] = Form(None),
    environment_details: Optional[str] = Form(None),
    repository: Optional[str] = Form("Mozilla/Apache/Eclipse"),
    component: Optional[str] = Form("General"),
    log_file: Optional[UploadFile] = File(None),
    db: AsyncSession = Depends(get_db),
):
    """
    Submits a new software defect for autonomous analysis & triage.
    Supports direct text input and multipart log file uploads (.log, .txt, .json).
    """
    clean_title, clean_desc, clean_trace, combined_log, file_name = await _validate_and_prepare_inputs(
        title=title,
        description=description,
        stack_trace=stack_trace,
        log_file=log_file,
    )

    bug_id = f"BUG-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    pipeline_result = await run_defect_analysis_pipeline(
        bug_id=bug_id,
        title=clean_title,
        description=clean_desc,
        stack_trace=clean_trace,
        raw_log_content=combined_log,
        environment_details=environment_details or "",
        repository=repository or "General",
        component=component or "General",
    )

    return await _persist_pipeline_result(
        db=db,
        bug_id=bug_id,
        title=clean_title,
        description=clean_desc,
        stack_trace=clean_trace,
        environment_details=environment_details,
        file_name=file_name,
        repository=repository,
        component=component,
        pipeline_result=pipeline_result,
    )


@router.post("/submit/stream")
@limiter.limit(settings.SUBMISSION_RATE_LIMIT)
async def submit_bug_report_stream(
    request: Request,
    title: str = Form(...),
    description: Optional[str] = Form(None),
    stack_trace: Optional[str] = Form(None),
    environment_details: Optional[str] = Form(None),
    repository: Optional[str] = Form("Mozilla/Apache/Eclipse"),
    component: Optional[str] = Form("General"),
    log_file: Optional[UploadFile] = File(None),
):
    """
    Streaming Server-Sent Events (SSE) endpoint that reports each of the 5 agents
    as it starts and finishes, then emits the persisted BugSubmissionResponse.
    """
    clean_title, clean_desc, clean_trace, combined_log, file_name = await _validate_and_prepare_inputs(
        title=title,
        description=description,
        stack_trace=stack_trace,
        log_file=log_file,
    )

    bug_id = f"BUG-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    async def event_generator():
        queue: asyncio.Queue = asyncio.Queue()

        async def run_pipeline():
            try:
                res = await run_defect_analysis_pipeline(
                    bug_id=bug_id,
                    title=clean_title,
                    description=clean_desc,
                    stack_trace=clean_trace,
                    raw_log_content=combined_log,
                    environment_details=environment_details or "",
                    repository=repository or "General",
                    component=component or "General",
                    event_queue=queue,
                )
                await queue.put({"event": "_pipeline_done", "result": res})
            except Exception as exc:
                await queue.put({"event": "_pipeline_error", "error": str(exc)})

        task = asyncio.create_task(run_pipeline())

        try:
            while True:
                item = await queue.get()
                ev_type = item.get("event")

                if ev_type == "_pipeline_done":
                    pipeline_result = item["result"]
                    async with AsyncSessionLocal() as session:
                        report = await _persist_pipeline_result(
                            db=session,
                            bug_id=bug_id,
                            title=clean_title,
                            description=clean_desc,
                            stack_trace=clean_trace,
                            environment_details=environment_details,
                            file_name=file_name,
                            repository=repository,
                            component=component,
                            pipeline_result=pipeline_result,
                        )
                    payload = report.model_dump(mode="json")
                    yield f"event: result\ndata: {json.dumps(payload)}\n\n"
                    break

                if ev_type == "_pipeline_error":
                    yield f"event: error\ndata: {json.dumps({'detail': item.get('error', 'Pipeline failed')})}\n\n"
                    break

                yield f"event: {ev_type}\ndata: {json.dumps(item)}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/submissions", response_model=List[BugSubmissionResponse])
@limiter.limit(settings.DEFAULT_RATE_LIMIT)
async def list_bug_submissions(
    request: Request,
    skip: int = 0,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    """
    List all submitted defect analysis reports stored in the database.
    """
    result = await db.execute(
        select(BugSubmission).order_by(BugSubmission.created_at.desc()).offset(skip).limit(limit)
    )
    bugs = result.scalars().all()
    return [_build_response_from_db(b) for b in bugs]


@router.get("/submissions/{bug_id}", response_model=BugSubmissionResponse)
@limiter.limit(settings.DEFAULT_RATE_LIMIT)
async def get_bug_submission(
    request: Request,
    bug_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Get detailed analysis report for a single bug submission.
    """
    result = await db.execute(select(BugSubmission).where(BugSubmission.id == bug_id))
    db_bug = result.scalars().first()

    if not db_bug:
        raise HTTPException(status_code=404, detail="Bug submission not found")

    return _build_response_from_db(db_bug)


@router.post("/submissions/{bug_id}/resolve", response_model=ResolveBugResponse)
@limiter.limit("20/minute")
async def resolve_and_ingest_bug(
    request: Request,
    bug_id: str,
    payload: ResolveBugRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Milestone 4: Confirms resolution for a defect and ingests verified root cause
    and fix back into ChromaDB using the 3-Chunk Ingestion Strategy.
    Idempotent: resolving twice will not create duplicate vectors, and if vector
    ingestion fails, the defect is not marked as ingested.
    """
    verified_rc = (payload.verified_root_cause or "").strip()
    confirmed_res = (payload.confirmed_resolution or "").strip()
    if not verified_rc or not confirmed_res:
        raise HTTPException(
            status_code=422,
            detail="Both verified_root_cause and confirmed_resolution are required.",
        )

    result = await db.execute(select(BugSubmission).where(BugSubmission.id == bug_id))
    db_bug = result.scalars().first()

    if not db_bug:
        raise HTTPException(status_code=404, detail=f"Defect with ID {bug_id} not found")

    chunk_ids = [
        f"{db_bug.id}_chunk1_overview",
        f"{db_bug.id}_chunk2_trace",
        f"{db_bug.id}_chunk3_resolution",
    ]

    # Idempotency guard: if already ingested with identical resolution & root cause, skip re-embedding
    if db_bug.is_ingested_to_kb and db_bug.status == "RESOLVED":
        existing_chunks = json.loads(db_bug.kb_chunk_ids) if db_bug.kb_chunk_ids else chunk_ids
        total_count = await asyncio.to_thread(vector_store_service.collection.count)
        return ResolveBugResponse(
            bug_id=db_bug.id,
            status="RESOLVED",
            is_ingested_to_kb=True,
            indexed_chunks=existing_chunks,
            total_knowledge_base_items=total_count,
            message=f"Defect {bug_id} is already resolved and indexed in ChromaDB (no duplicate vectors created).",
        )

    offending_func = payload.offending_function or "N/A"
    if offending_func == "N/A" and db_bug.parsed_log_json:
        try:
            parsed = json.loads(db_bug.parsed_log_json)
            failure_point = parsed.get("failure_point") or {}
            method_name = failure_point.get("method_name")
            if method_name:
                offending_func = method_name
        except Exception:
            pass

    defect_record = {
        "bug_id": db_bug.id,
        "repository": db_bug.repository or "Production",
        "component": db_bug.component or "General",
        "title": db_bug.title,
        "description": f"{db_bug.description or ''}\n\nConfirmed Resolution: {confirmed_res}".strip(),
        "stack_trace": db_bug.stack_trace or "",
        "offending_function": offending_func,
        "root_cause": verified_rc,
        "resolution": confirmed_res,
    }

    # Perform vector ingestion first; only mark ingested/resolved if ChromaDB succeeds
    try:
        chunks_indexed = await asyncio.to_thread(vector_store_service.add_defects, [defect_record])
        if chunks_indexed <= 0:
            raise RuntimeError("Vector store returned 0 indexed chunks.")
        total_count = await asyncio.to_thread(vector_store_service.collection.count)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Failed to index verified fix into ChromaDB: {exc}. Defect was not marked as ingested.",
        )

    db_bug.status = "RESOLVED"
    db_bug.resolved_at = datetime.now(timezone.utc)
    db_bug.verified_resolution = confirmed_res
    db_bug.root_cause = verified_rc
    db_bug.is_ingested_to_kb = True
    db_bug.kb_chunk_ids = json.dumps(chunk_ids)

    await db.commit()
    await db.refresh(db_bug)

    return ResolveBugResponse(
        bug_id=db_bug.id,
        status="RESOLVED",
        is_ingested_to_kb=True,
        indexed_chunks=chunk_ids,
        total_knowledge_base_items=total_count,
        message=(
            f"Defect {bug_id} successfully marked RESOLVED and indexed into ChromaDB "
            f"({chunks_indexed} chunks). Future recommendations will now retrieve this verified fix."
        ),
    )


@router.get("/knowledge-base/stats", response_model=KnowledgeBaseStatsResponse)
@limiter.limit(settings.DEFAULT_RATE_LIMIT)
async def get_knowledge_base_stats(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Milestone 4: Returns current status and growth statistics of the Knowledge Base.
    """
    total_chunks = await asyncio.to_thread(vector_store_service.collection.count)

    result = await db.execute(select(BugSubmission).where(BugSubmission.is_ingested_to_kb == True))
    resolved_bugs = result.scalars().all()

    recent_ingested = []
    for b in resolved_bugs[-10:]:
        recent_ingested.append({
            "bug_id": b.id,
            "title": b.title,
            "component": b.component,
            "resolved_at": b.resolved_at.isoformat() if b.resolved_at else None,
            "verified_resolution": (
                b.verified_resolution[:120] + "..."
                if b.verified_resolution and len(b.verified_resolution) > 120
                else b.verified_resolution
            ),
        })

    user_count = len(resolved_bugs)
    total_unique_docs = max(user_count, total_chunks // 3)
    baseline_count = max(0, total_unique_docs - user_count)

    return KnowledgeBaseStatsResponse(
        total_documents=total_unique_docs,
        total_chunks=total_chunks,
        baseline_defects_count=baseline_count,
        user_resolved_defects_count=user_count,
        recent_ingested_bugs=recent_ingested,
    )
