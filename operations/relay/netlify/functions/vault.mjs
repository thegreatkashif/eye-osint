import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

const origin = "https://thegreatkashif.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, X-Vault-Version",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Expose-Headers": "X-Vault-Version",
  "Access-Control-Max-Age": "600",
  "Cache-Control": "private, no-store",
  "Netlify-CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Type": "application/octet-stream",
  Vary: "Origin",
};
const result = (status, body = null, etag) =>
  new Response(body, {
    status,
    headers: etag ? { ...headers, "X-Vault-Version": etag } : headers,
  });
export async function serve(req, storage) {
  if (req.headers.get("origin") !== origin || new URL(req.url).search)
    return result(403);
  if (req.method === "OPTIONS") return result(204);
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return result(401);
  // The opaque capability selects exactly one file. Never log credentials or file contents.
  const path = createHash("sha256").update(token).digest("hex");
  const store = storage();
  if (req.method === "GET") {
    const previous = req.headers.get("x-vault-version");
    const entry = await store.getWithMetadata(path, {
      type: "arrayBuffer",
      ...(previous ? { etag: previous } : {}),
    });
    if (!entry) return result(401);
    if (previous === entry.etag) return result(304);
    return result(200, entry.data, entry.etag);
  }
  if (!["PUT", "POST"].includes(req.method)) return result(405);
  if (req.headers.get("content-type") !== "application/octet-stream")
    return result(415);
  const version = req.headers.get("x-vault-version");
  if (
    req.method === "PUT" &&
    (!version ||
      version.length > 160 ||
      version.includes("*") ||
      version.includes(","))
  )
    return result(428);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > 1048576) return result(413);
  if (bytes.byteLength < 30) return result(400);
  const options =
    req.method === "POST" ? { onlyIfNew: true } : { onlyIfMatch: version };
  const write = await store.set(path, bytes, options);
  if (!write.modified) return result(409);
  return result(200, null, write.etag);
}
export default async function vault(req) {
  try {
    return await serve(req, () =>
      getStore({ name: "eye-vault-files-v1", consistency: "strong" }),
    );
  } catch {
    return result(503);
  }
}
export const config = {
  path: "/vault",
  rateLimit: {
    action: "rate_limit",
    aggregateBy: ["ip", "domain"],
    windowSize: 60,
    windowLimit: 80,
  },
};
