const API_BASE =
  process.env.NEXT_PUBLIC_EYE_API_URL ?? "http://127.0.0.1:8000";

export type CaseStatus = "open" | "paused" | "closed";

export type Case = {
  id: number;
  title: string;
  description: string | null;
  status: CaseStatus;
  created_at: string;
  updated_at: string;
};

export type Evidence = {
  id: number;
  case_id: number;
  title: string;
  source_type: string;
  source_url: string | null;
  collector: string | null;
  summary: string | null;
  content_sha256: string | null;
  artifact_path: string | null;
  content_type: string | null;
  size_bytes: number | null;
  collected_at: string | null;
  created_at: string;
};

export type WorkspaceScope = "all" | "cases" | "evidence";
export type WorkspaceSearchResult = {
  cases: Pick<Case, "id" | "title" | "status" | "created_at">[];
  evidence: (Pick<Evidence, "id" | "case_id" | "title" | "source_type" | "collected_at" | "created_at"> & {
    case_title: string;
  })[];
  has_more: boolean;
};

export type VerifyResult = {
  evidence_id: number;
  verified: boolean;
  expected_sha256: string;
  actual_sha256: string;
  size_bytes: number;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "Cannot reach the EYE API. Make sure the backend is running on port 8000.",
    );
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body: { detail?: unknown } = await response.json();
      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        message = body.detail
          .map((item: { msg?: string }) =>
            (item.msg ?? "Invalid input").replace(/^Value error, /, ""),
          )
          .join("; ");
      }
    } catch {
      // Keep the generic HTTP message when the body is not JSON.
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

async function listAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await request<T[]>(path + "?limit=100&offset=" + offset);
    items.push(...page);
    if (page.length < 100) return items;
  }
}

export type Hit = {title: string; summary: string; url: string};
export type Catalog = {name: string; available: boolean; hits: Hit[]};

export const api = {
  discover: (query: string, language: string, source: string) => request<Catalog[]>("/api/v1/discover", {
    method: "POST", body: JSON.stringify({query, language, source}),
  }),
  health: () => request<{ status: string }>("/health/ready"),

  searchWorkspace: (query: string, scope: WorkspaceScope, limit = 20, offset = 0) =>
    request<WorkspaceSearchResult>("/api/v1/workspace/search", {
      method: "POST",
      body: JSON.stringify({ query, scope, limit, offset }),
    }),

  listCases: () => listAll<Case>("/api/v1/cases"),

  getCase: (id: number) => request<Case>(`/api/v1/cases/${id}`),

  createCase: (payload: { title: string; description?: string | null }) =>
    request<Case>("/api/v1/cases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCase: (
    id: number,
    payload: Partial<Pick<Case, "title" | "description" | "status">>,
  ) =>
    request<Case>(`/api/v1/cases/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listEvidence: (caseId: number) =>
    listAll<Evidence>(`/api/v1/cases/${caseId}/evidence`),

  addNote: (caseId: number, title: string, summary: string, source_url: string | null, collector: string | null) =>
    request<Evidence>("/api/v1/cases/" + caseId + "/evidence", {
      method: "POST",
      body: JSON.stringify({ title, summary, source_url, collector, source_type: "manual" }),
    }),

  capture: (caseId: number, source_url: string, title: string | null, collector: string | null) =>
    request<Evidence>("/api/v1/cases/" + caseId + "/evidence/capture", {
      method: "POST",
      body: JSON.stringify({ source_url, title, collector }),
    }),

  runDomainRecon: (caseId: number, domain: string) =>
    request<Evidence>(`/api/v1/cases/${caseId}/recon/domain`, {
      method: "POST",
      body: JSON.stringify({ domain }),
    }),

  artifactUrl: (id: number) => API_BASE + "/api/v1/evidence/" + id + "/artifact",

  verifyEvidence: (evidenceId: number) =>
    request<VerifyResult>(`/api/v1/evidence/${evidenceId}/verify`),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

export function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
