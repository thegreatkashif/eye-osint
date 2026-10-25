
const API_BASE =
  process.env.NEXT_PUBLIC_EYE_API_URL ?? "http://127.0.0.1:8000";

export type CaseStatus = "open" | "paused" | "closed";

export type Investigation = {
  id: number;
  title: string;
  description: string | null;
  status: CaseStatus;
  created_at: string;
  updated_at: string;
};

export type CreateInvestigation = {
  title: string;
  description?: string | null;
  status?: CaseStatus;
};

export type Evidence = {
  id: number;
  case_id: number;
  title: string;
  source_type: "manual" | "url" | "public_record" | "api" | "file" | "other";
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

export type CaptureEvidenceRequest = {
  source_url: string;
  collector?: string;
  title?: string;
};

export type EvidenceVerification = {
  evidence_id: number;
  verified: boolean;
  expected_sha256: string;
  actual_sha256: string;
  size_bytes: number;
};

async function request<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new Error(
      "Cannot reach EYE API. Check that FastAPI is running on port 8000.",
    );
  }

  if (!response.ok) {
    let message = `API request failed (${response.status})`;

    try {
      const body: { detail?: unknown } = await response.json();

      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        message = body.detail
          .map((item: { msg?: string }) => item.msg ?? "Validation error")
          .join("; ");
      }
    } catch {
      // Keep the HTTP status if the server did not return JSON.
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export function listInvestigations(): Promise<Investigation[]> {
  return request<Investigation[]>("/api/v1/cases?limit=50");
}

export function createInvestigation(
  payload: CreateInvestigation,
): Promise<Investigation> {
  return request<Investigation>("/api/v1/cases", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listCaseEvidence(
  caseId: number,
): Promise<Evidence[]> {
  return request<Evidence[]>(
    `/api/v1/cases/${caseId}/evidence?limit=100`,
  );
}

export function captureUrlEvidence(
  caseId: number,
  payload: CaptureEvidenceRequest,
): Promise<Evidence> {
  return request<Evidence>(
    `/api/v1/cases/${caseId}/evidence/capture`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function verifyEvidenceIntegrity(
  evidenceId: number,
): Promise<EvidenceVerification> {
  return request<EvidenceVerification>(
    `/api/v1/evidence/${evidenceId}/verify`,
  );
}
