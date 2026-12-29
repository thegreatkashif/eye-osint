import test from "node:test";
import assert from "node:assert/strict";
import {
  generate,
  credentials,
  encrypt,
  decrypt,
  emptyFile,
} from "../src/vault.ts";

test("Two independent sessions restore the same file, without sending the vault key", async () => {
  const code = generate();
  const a = await credentials(code);
  const b = await credentials(code);
  const file = emptyFile();
  file.cases[0].name = "Sample note";
  const payload = await encrypt(a.key, file);
  assert.equal(a.key.extractable, false);
  assert.equal(a.token, b.token);
  assert.ok(!code.includes(a.token));
  assert.ok(!new TextDecoder().decode(payload).includes("Sample note"));
  assert.deepEqual(await decrypt(b.key, payload.buffer), file);
  assert.notDeepEqual(await encrypt(b.key, file), payload);
});
test("Invalid keys, oversized files and accidental changes fail closed", async () => {
  await assert.rejects(credentials("bad key"));
  const a = await credentials(generate());
  const file = emptyFile();
  const encrypted = await encrypt(a.key, file);
  const other = await credentials(generate());
  await assert.rejects(decrypt(other.key, encrypted.buffer));
  encrypted[13] ^= 1;
  await assert.rejects(decrypt(a.key, encrypted.buffer));
  file.cases[0].name = "x".repeat(1048576);
  await assert.rejects(encrypt(a.key, file), /Vault full/);
});

const sample = {
  id: "sample-1",
  title: "Synthetic reference",
  detail: "",
  source: "Example",
  url: "https://example.test/reference",
  observed: 1700000000,
  fetched: 1700000001,
  rank: 0,
  lat: null,
  lon: null,
  data: {},
};
const fixture = () => ({
  version: 1,
  cases: [
    { id: "inbox", name: "Inbox", items: [{ ...sample, status: "DEMO" }] },
  ],
  log: [{
    item: sample,
    note: "Synthetic note",
    action: "Reviewed",
    status: "DEMO",
    mode: "demo",
    at: 1700000001,
    replay: null,
  }],
});

test("A populated version-one vault remains compatible", async () => {
  const auth = await credentials(generate());
  const file = fixture();
  const encrypted = await encrypt(auth.key, file);
  assert.deepEqual(await decrypt(auth.key, encrypted.buffer), file);
});

test("Malformed authenticated vaults are rejected before rendering or sync", async () => {
  const auth = await credentials(generate());
  const variants = [
    { ...fixture(), cases: "not an array" },
    { ...fixture(), cases: [null] },
    { ...fixture(), cases: [{ id: "inbox", name: "Inbox", items: null }] },
    { ...fixture(), cases: [
      { id: "inbox", name: "Inbox", items: [] },
      { id: "inbox", name: "Duplicate", items: [] },
    ] },
    { ...fixture(), cases: [{
      id: "inbox",
      name: "Inbox",
      items: [{ ...sample, status: "DEMO", fetched: 1e30 }],
    }] },
    { ...fixture(), log: [null] },
    { ...fixture(), log: [{ ...fixture().log[0], item: null }] },
    { ...fixture(), log: [{ ...fixture().log[0], at: "yesterday" }] },
    { ...fixture(), log: [{ ...fixture().log[0], action: "Unknown" }] },
  ];
  for (const variant of variants) {
    const bytes = await encrypt(auth.key, variant);
    await assert.rejects(decrypt(auth.key, bytes.buffer), /Unsupported vault format/);
  }
});

test("Invalid decrypted JSON returns a generic message, not plaintext", async () => {
  const auth = await credentials(generate());
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const invalid = new TextEncoder().encode("private synthetic text");
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, auth.key, invalid),
  );
  const bytes = new Uint8Array(iv.length + data.length);
  bytes.set(iv);
  bytes.set(data, iv.length);
  await assert.rejects(
    decrypt(auth.key, bytes.buffer),
    (error) => error.message === "Unsupported vault format.",
  );
});
