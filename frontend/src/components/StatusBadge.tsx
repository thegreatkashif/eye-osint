import type { CaseStatus } from "@/lib/eye-api";

export default function StatusBadge({ status }: { status: CaseStatus }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}
