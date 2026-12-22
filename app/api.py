"""Versioned API for investigation cases and evidence."""

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.capture import CaptureFailed, CaptureRejected, capture_public_url
from app.integrity import calculate_sha256, verify_sha256
from app.database import get_db
from app.models import Case, Evidence
from app.recon.domain import LookupFunc, lookup_domain, summarize
from app.schemas import (
    CaseCreate,
    CaseRead,
    CaseUpdate,
    DomainReconRequest,
    EvidenceCreate,
    EvidenceCaptureRequest,
    EvidenceRead,
    WorkspaceSearchRequest,
    WorkspaceSearchResult,
)

router = APIRouter(prefix="/api/v1", tags=["Investigations"])


def get_dns_lookup() -> LookupFunc:
    """Dependency so tests can replace live DNS."""
    return lookup_domain


def artifact_root() -> Path:
    """Directory where evidence artifacts are stored."""
    return Path(os.getenv("EYE_ARTIFACT_DIR", "var/evidence")).resolve()


@router.post(
    "/cases",
    response_model=CaseRead,
    status_code=status.HTTP_201_CREATED,
)
def create_case(payload: CaseCreate, db: Session = Depends(get_db)):
    case = Case(**payload.model_dump())
    db.add(case)
    db.commit()
    db.refresh(case)
    return case


@router.get("/cases", response_model=list[CaseRead])
def list_cases(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    statement = (
        select(Case)
        .order_by(Case.created_at.desc(), Case.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return db.scalars(statement).all()


@router.post("/workspace/search", response_model=WorkspaceSearchResult, tags=["Workspace"])
def search_workspace(
    payload: WorkspaceSearchRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    """Search only records already saved in the local workspace.

    The search term is a literal value, not executable SQL or a wildcard expression.
    A POST body keeps it out of ordinary URL access logs.
    """
    response.headers["Cache-Control"] = "no-store"
    query = payload.query
    offset = payload.offset
    limit = payload.limit
    cases = []
    evidence = []
    if payload.scope in ("all", "cases"):
        statement = (
            select(Case.id, Case.title, Case.status, Case.created_at)
            .where(or_(Case.title.icontains(query, autoescape=True),
                       Case.description.icontains(query, autoescape=True)))
            .order_by(Case.created_at.desc(), Case.id.desc())
            .offset(offset)
            .limit(limit + 1)
        )
        cases = db.execute(statement).mappings().all()
    if payload.scope in ("all", "evidence"):
        statement = (
            select(
                Evidence.id, Evidence.case_id, Case.title.label("case_title"),
                Evidence.title, Evidence.source_type, Evidence.collected_at,
                Evidence.created_at,
            )
            .join(Case, Case.id == Evidence.case_id)
            .where(or_(Evidence.title.icontains(query, autoescape=True),
                       Evidence.summary.icontains(query, autoescape=True),
                       Evidence.content_sha256 == query.lower(),
                       Evidence.source_url.icontains(query, autoescape=True)))
            .order_by(Evidence.created_at.desc(), Evidence.id.desc())
            .offset(offset)
            .limit(limit + 1)
        )
        evidence = db.execute(statement).mappings().all()
    return {
        "cases": cases[:limit],
        "evidence": evidence[:limit],
        "has_more": len(cases) > limit or len(evidence) > limit,
    }


@router.get("/cases/{case_id}", response_model=CaseRead)
def get_case(case_id: int, db: Session = Depends(get_db)):
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    return case


@router.patch("/cases/{case_id}", response_model=CaseRead)
def update_case(
    case_id: int,
    payload: CaseUpdate,
    db: Session = Depends(get_db),
):
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No update fields provided")

    if "title" in changes and changes["title"] is None:
        raise HTTPException(status_code=422, detail="Title cannot be null")
    if "status" in changes and changes["status"] is None:
        raise HTTPException(status_code=422, detail="Status cannot be null")

    for field, value in changes.items():
        setattr(case, field, value)

    db.commit()
    db.refresh(case)
    return case


@router.post(
    "/cases/{case_id}/evidence",
    response_model=EvidenceRead,
    status_code=status.HTTP_201_CREATED,
)
def create_evidence(
    case_id: int,
    payload: EvidenceCreate,
    db: Session = Depends(get_db),
):
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")

    values = payload.model_dump()
    if values["source_url"] is not None:
        values["source_url"] = str(values["source_url"])

    evidence = Evidence(case_id=case_id, **values)
    db.add(evidence)
    db.commit()
    db.refresh(evidence)
    return evidence


@router.get(
    "/cases/{case_id}/evidence",
    response_model=list[EvidenceRead],
)
def list_case_evidence(
    case_id: int,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    if db.get(Case, case_id) is None:
        raise HTTPException(status_code=404, detail="Case not found")

    statement = (
        select(Evidence)
        .where(Evidence.case_id == case_id)
        .order_by(Evidence.created_at.desc(), Evidence.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return db.scalars(statement).all()


@router.get("/evidence/{evidence_id}", response_model=EvidenceRead)
def get_evidence(evidence_id: int, db: Session = Depends(get_db)):
    evidence = db.get(Evidence, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=404, detail="Evidence not found")
    return evidence


@router.post(
    "/cases/{case_id}/evidence/capture",
    response_model=EvidenceRead,
    status_code=status.HTTP_201_CREATED,
)
def capture_evidence(
    case_id: int,
    payload: EvidenceCaptureRequest,
    db: Session = Depends(get_db),
):
    """Capture a public URL and persist its artifact metadata."""
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")

    source_url = str(payload.source_url)

    try:
        result = capture_public_url(source_url)
    except CaptureRejected as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except CaptureFailed as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from None

    evidence = Evidence(
        case_id=case_id,
        title=payload.title or source_url[:200],
        source_type="url",
        source_url=source_url,
        collector=payload.collector,
        summary=f"Captured HTTP {result.status_code}; SHA-256 calculated from saved artifact.",
        content_sha256=result.sha256,
        artifact_path=Path(result.artifact_path).name,
        content_type=result.content_type,
        size_bytes=result.size_bytes,
        collected_at=datetime.fromtimestamp(
            result.captured_at, tz=timezone.utc
        ),
    )

    return save_artifact_record(db, evidence, Path(result.artifact_path))


@router.post(
    "/cases/{case_id}/recon/domain",
    response_model=EvidenceRead,
    status_code=status.HTTP_201_CREATED,
    tags=["Recon"],
)
def run_domain_recon(
    case_id: int,
    payload: DomainReconRequest,
    db: Session = Depends(get_db),
    lookup: LookupFunc = Depends(get_dns_lookup),
):
    """Run public DNS lookups; store the result as a hashed evidence artifact."""
    if db.get(Case, case_id) is None:
        raise HTTPException(status_code=404, detail="Case not found")

    result = lookup(payload.domain)
    data = json.dumps(result, sort_keys=True, indent=2).encode("utf-8")

    root = artifact_root()
    root.mkdir(parents=True, exist_ok=True)
    name = f"dns-{uuid4().hex}.json"
    artifact_file = root / name
    artifact_file.write_bytes(data)

    evidence = Evidence(
        case_id=case_id,
        title=f"DNS records: {payload.domain}"[:200],
        source_type="api",
        collector="eye-dns",
        summary=summarize(result),
        content_sha256=calculate_sha256(data),
        artifact_path=name,
        content_type="application/json",
        size_bytes=len(data),
        collected_at=datetime.now(timezone.utc),
    )

    return save_artifact_record(db, evidence, artifact_file)


def save_artifact_record(db: Session, evidence: Evidence, artifact_file: Path):
    try:
        db.add(evidence)
        db.commit()
    except Exception:
        db.rollback()
        artifact_file.unlink(missing_ok=True)
        raise HTTPException(
            status_code=500,
            detail="Evidence metadata could not be saved.",
        ) from None

    return evidence


@router.get("/evidence/{evidence_id}/verify")
def verify_evidence_integrity(
    evidence_id: int,
    db: Session = Depends(get_db),
):
    """Recalculate SHA-256 from the saved artifact and compare it with the record."""
    evidence = db.get(Evidence, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=404, detail="Evidence not found")

    if not evidence.artifact_path or not evidence.content_sha256:
        raise HTTPException(
            status_code=409,
            detail="Evidence has no stored artifact and hash to verify.",
        )

    artifact_path = stored_artifact(evidence)
    try:
        content = artifact_path.read_bytes()
    except OSError:
        raise HTTPException(
            status_code=500,
            detail="Evidence artifact could not be read.",
        ) from None

    verified = verify_sha256(content, evidence.content_sha256)

    return {
        "evidence_id": evidence.id,
        "verified": verified,
        "expected_sha256": evidence.content_sha256,
        "actual_sha256": calculate_sha256(content),
        "size_bytes": len(content),
    }


def stored_artifact(evidence: Evidence) -> Path:
    name = evidence.artifact_path
    if not name:
        raise HTTPException(status_code=409, detail="Evidence has no stored artifact.")
    root = artifact_root()
    path = root / name
    if Path(name).name != name or path.resolve().parent != root or path.is_symlink():
        raise HTTPException(status_code=409, detail="Invalid artifact reference.")
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Evidence artifact not found.")
    return path


@router.get("/evidence/{evidence_id}/artifact", response_class=FileResponse)
def download_artifact(evidence_id: int, db: Session = Depends(get_db)):
    evidence = db.get(Evidence, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=404, detail="Evidence not found")
    path = stored_artifact(evidence)
    return FileResponse(
        path,
        filename=path.name,
        media_type="application/octet-stream",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"},
    )
