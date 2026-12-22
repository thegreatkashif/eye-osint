"""Request validation and API response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from app.recon.domain import normalize_domain

CaseStatus = Literal["open", "paused", "closed"]
SourceType = Literal["manual", "url", "public_record", "api", "file", "other"]


class CaseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = None
    status: CaseStatus = "open"

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title must contain non-whitespace characters")
        return value


class CaseUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    status: CaseStatus | None = None

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Title must contain non-whitespace characters")
        return value


class CaseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str | None
    status: CaseStatus
    created_at: datetime
    updated_at: datetime


class EvidenceCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    source_type: SourceType
    source_url: AnyHttpUrl | None = None
    collector: str | None = Field(default=None, max_length=120)
    summary: str | None = Field(default=None, max_length=10000)
    content_sha256: str | None = Field(
        default=None, pattern=r"^[a-fA-F0-9]{64}$"
    )
    collected_at: datetime | None = None

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title must contain non-whitespace characters")
        return value


class EvidenceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    case_id: int
    title: str
    source_type: SourceType
    source_url: str | None
    collector: str | None
    summary: str | None
    content_sha256: str | None
    artifact_path: str | None
    content_type: str | None
    size_bytes: int | None
    collected_at: datetime | None
    created_at: datetime


class EvidenceCaptureRequest(BaseModel):
    source_url: AnyHttpUrl
    collector: str | None = Field(default=None, max_length=120)
    title: str | None = Field(default=None, min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def title_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Title must contain non-whitespace characters")
        return value


class DomainReconRequest(BaseModel):
    domain: str = Field(min_length=3, max_length=253)

    @field_validator("domain")
    @classmethod
    def domain_must_be_valid(cls, value: str) -> str:
        return normalize_domain(value)


class WorkspaceSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=120)
    scope: Literal["all", "cases", "evidence"] = "all"
    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0, le=10000)

    @field_validator("query")
    @classmethod
    def trim_query(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Search requires at least two characters")
        return value


class CaseSearchHit(BaseModel):
    id: int
    title: str
    status: CaseStatus
    created_at: datetime


class EvidenceSearchHit(BaseModel):
    id: int
    case_id: int
    case_title: str
    title: str
    source_type: SourceType
    collected_at: datetime | None = None
    created_at: datetime


class WorkspaceSearchResult(BaseModel):
    cases: list[CaseSearchHit]
    evidence: list[EvidenceSearchHit]
    has_more: bool
