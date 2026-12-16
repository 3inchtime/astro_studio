import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const root = resolve(__dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "astro-signing-test-"));
const password = "temporary-test-password";
const key = join(dir, "test.key");
let privateKey: string, publicKey: string;

beforeAll(() => {
  const result = spawnSync(process.execPath, [
    "node_modules/@tauri-apps/cli/tauri.js", "signer", "generate", "--ci",
    "-p", password, "-w", key,
  ], { cwd: root, stdio: "ignore" });
  expect(result.status).toBe(0);
  privateKey = readFileSync(key, "utf8").trim();
  publicKey = readFileSync(key + ".pub", "utf8").trim();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function probe(secret: string, pass = password, pubkey = publicKey) {
  const config = join(dir, "tauri.conf.json");
  writeFileSync(config, JSON.stringify({ plugins: { updater: { pubkey } } }));
  const result = spawnSync(process.execPath, ["scripts/check-updater-signing.mjs", config], {
    cwd: root, encoding: "utf8", timeout: 15000,
    env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: secret, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: pass },
  });
  expect(result.error).toBeUndefined();
  for (const value of [secret, pass]) {
    if (value) expect(result.stdout + result.stderr).not.toContain(value);
  }
  return result;
}

it("signs a probe with the real Tauri CLI and verifies it against the app public key", () => {
  expect(probe(privateKey).status).toBe(0);
});

it("distinguishes a pasted public key from a bad password", () => {
  const wrongKey = probe(publicKey);
  expect(wrongKey.status).toBe(1);
  expect(wrongKey.stderr).toContain("public key");
  const wrongPassword = probe(privateKey, "wrong-test-password");
  expect(wrongPassword.status).toBe(1);
  expect(wrongPassword.stderr).toContain("TAURI_SIGNING_PRIVATE_KEY_PASSWORD");
});

it("rejects an empty or truncated secret and a mismatched app key", () => {
  for (const secret of ["", privateKey.slice(0, -40)]) {
    expect(probe(secret).status).toBe(1);
  }
  const appKey = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")).plugins.updater.pubkey;
  const mismatch = probe(privateKey, password, appKey);
  expect(mismatch.status).toBe(1);
  expect(mismatch.stderr).toContain("plugins.updater.pubkey");
});

it("runs the release-only check with both secrets before the signed build", () => {
  const workflow = readFileSync(join(root, ".github/workflows/build-desktop.yml"), "utf8");
  const steps = workflow.split(/^      - /m);
  const check = steps.findIndex(step => step.includes("check-updater-signing.mjs"));
  const build = steps.findIndex(step => step.includes("createUpdaterArtifacts"));
  expect(check).toBeGreaterThan(0);
  expect(check).toBeLessThan(build);
  expect(steps[check]).toContain("if: needs.resolve.outputs.release == 'true'");
  for (const name of ["TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD"]) {
    const binding = name + ": ${{ secrets." + name + " }}";
    expect(steps[check]).toContain(binding);
    expect(steps[build]).toContain(binding);
  }
});
