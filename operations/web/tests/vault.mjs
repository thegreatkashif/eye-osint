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
