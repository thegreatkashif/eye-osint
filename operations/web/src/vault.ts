import type { Review } from "./triage";
import type { Citation } from "./Notebook";

export type Case = { id: string; name: string; items: Citation[] };
export type FileData = { version: 1; log: Review[]; cases: Case[] };
export const emptyFile = (): FileData => ({
  version: 1,
  log: [],
  cases: [{ id: "inbox", name: "Inbox", items: [] }],
});
const endpoint = "https://eye-osint-feeds-k19.netlify.app/vault";
const encode = (v: string) => new TextEncoder().encode(v);
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
export const generate = () => "eye1-" + hex(random(32));
export async function credentials(code: string) {
  if (!/^eye1-[a-f0-9]{64}$/.test(code))
    throw Error("Enter the complete EYE vault key.");
  const root = await crypto.subtle.importKey(
    "raw",
    encode(code),
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );
  const params = (use: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: encode("eye-osint-vault-v1"),
    info: encode(use),
  });
  const key = await crypto.subtle.deriveKey(
    params("file"),
    root,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const token = hex(
    new Uint8Array(await crypto.subtle.deriveBits(params("access"), root, 256)),
  );
  return { key, token };
}
export async function encrypt(key: CryptoKey, file: FileData) {
  const iv = random(12);
  const data = encode(JSON.stringify(file));
  if (data.length + 28 > 1048576)
    throw Error("Vault full. Export a backup and reduce the file below 1 MiB.");
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    data,
  );
  const bytes = new Uint8Array(cipher.byteLength + 12);
  bytes.set(iv);
  bytes.set(new Uint8Array(cipher), 12);
  return bytes;
}
// Validate decrypted data before letting it replace the in-memory workspace.
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const timestamp = (value: unknown) =>
  finite(value) && Math.abs(value) <= 8.64e12;
const textFields = (value: Record<string, unknown>, fields: string[]) =>
  fields.every((field) => typeof value[field] === "string");
const coordinate = (value: unknown) => value === null || finite(value);

function validItem(value: unknown): boolean {
  return (
    object(value) &&
    textFields(value, ["id", "title", "detail", "source", "url"]) &&
    timestamp(value.observed) &&
    timestamp(value.fetched) &&
    finite(value.rank) &&
    coordinate(value.lat) &&
    coordinate(value.lon) &&
    object(value.data)
  );
}

function validReview(value: unknown): boolean {
  return (
    object(value) &&
    validItem(value.item) &&
    textFields(value, ["note", "status", "mode"]) &&
    ["New", "Flagged", "Reviewed", "Reopened"].some(
      (action) => action === value.action,
    ) &&
    (value.draft === undefined || typeof value.draft === "boolean") &&
    timestamp(value.at) &&
    (value.replay === null || timestamp(value.replay))
  );
}

function validFile(value: unknown): value is FileData {
  if (
    !object(value) ||
    value.version !== 1 ||
    !Array.isArray(value.cases) ||
    !value.cases.length ||
    !Array.isArray(value.log)
  ) {
    return false;
  }
  const ids = new Set<string>();
  for (const entry of value.cases) {
    if (
      !object(entry) ||
      typeof entry.id !== "string" ||
      !entry.id ||
      ids.has(entry.id) ||
      typeof entry.name !== "string" ||
      !Array.isArray(entry.items) ||
      !entry.items.every(
        (item: unknown) =>
          object(item) && validItem(item) && typeof item.status === "string",
      )
    ) {
      return false;
    }
    ids.add(entry.id);
  }
  return value.log.every(validReview);
}

export async function decrypt(key: CryptoKey, bytes: ArrayBuffer) {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  );
  let file: unknown;
  try {
    file = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain));
  } catch {
    // SyntaxError messages may include fragments of decrypted notes.
    throw Error("Unsupported vault format.");
  }
  if (!validFile(file)) throw Error("Unsupported vault format.");
  return file;
}
export class Conflict extends Error {}
export async function transfer(
  auth: Awaited<ReturnType<typeof credentials>>,
  etag = "",
  file?: FileData,
) {
  const headers = new Headers({ Authorization: "Bearer " + auth.token });
  if (etag) headers.set("X-Vault-Version", etag);
  if (file) headers.set("Content-Type", "application/octet-stream");
  const response = await fetch(endpoint, {
    method: file ? (etag ? "PUT" : "POST") : "GET",
    headers,
    body: file ? await encrypt(auth.key, file) : undefined,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(18000),
  });
  if (response.status === 304 && etag && !file) return null;
  if (response.status === 401) throw Error("Vault not found. Check your key.");
  if (response.status === 409)
    throw new Conflict(
      "Another device saved changes. Your edits are still in this tab.",
    );
  const version = response.headers.get("X-Vault-Version");
  if (response.ok && etag && !file && version === etag) return null;
  if (!response.ok || !version) throw Error("Cloud unavailable. Try again.");
  return {
    etag: version,
    file: file || (await decrypt(auth.key, await response.arrayBuffer())),
  };
}
