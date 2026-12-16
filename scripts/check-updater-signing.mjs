import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifySignedFile } from "./verify-release.mjs";

async function checkSigning() {
  const key = process.env.TAURI_SIGNING_PRIVATE_KEY;
  if (!key) throw new Error("Missing TAURI_SIGNING_PRIVATE_KEY");
  const config = JSON.parse(readFileSync(process.argv[2] ?? "src-tauri/tauri.conf.json", "utf8"));
  const pubkey = config.plugins?.updater?.pubkey;
  if (!pubkey) throw new Error("Missing plugins.updater.pubkey");
  const header = Buffer.from(key, "base64").toString("utf8").split("\n", 1)[0];
  if (key.trim() === pubkey.trim() || header.includes("minisign public key")) {
    throw new Error("TAURI_SIGNING_PRIVATE_KEY contains a public key. Use the full .key file, not .key.pub.");
  }

  const dir = mkdtempSync(join(tmpdir(), "astro-signing-"));
  try {
    const file = join(dir, "probe");
    writeFileSync(file, "Astro Studio updater signing check\n");
    const result = spawnSync(process.execPath, [
      "node_modules/@tauri-apps/cli/tauri.js", "signer", "sign", file,
    ], { encoding: "utf8", timeout: 30000, stdio: ["ignore", "ignore", "pipe"] });
    // Never forward the CLI output, which may include signing material.
    if (result.error) throw new Error("Tauri signing probe failed to start or timed out");
    if (result.status !== 0) {
      if (/wrong password/i.test(result.stderr)) {
        throw new Error("TAURI_SIGNING_PRIVATE_KEY_PASSWORD does not unlock the signing key");
      }
      throw new Error("Cannot sign with TAURI_SIGNING_PRIVATE_KEY. Check the complete .key contents and password.");
    }
    const signature = readFileSync(file + ".sig", "utf8");
    try {
      await verifySignedFile(file, pubkey, signature);
    } catch {
      throw new Error("Updater signature does not match plugins.updater.pubkey");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  await checkSigning();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
