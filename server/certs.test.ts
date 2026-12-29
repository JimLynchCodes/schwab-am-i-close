import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { callbackNeedsHttps, ensureLocalCerts, resolveSslPaths } from "./certs";

describe("local HTTPS certificates", () => {
  it("treats the Schwab callback as HTTPS-only", () => {
    expect(callbackNeedsHttps("https://127.0.0.1:3001/api/auth/callback")).toBe(true);
    expect(callbackNeedsHttps("http://127.0.0.1:3001/api/auth/callback")).toBe(false);
  });

  it("finds the default cert files and can create them when they are missing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "am-i-close-certs-"));
    expect(resolveSslPaths("", "", dir)).toBeNull();
    const created = ensureLocalCerts(dir);
    expect(fs.existsSync(created.certPath)).toBe(true);
    expect(fs.readFileSync(created.certPath, "utf8")).toContain("BEGIN CERTIFICATE");
    expect(resolveSslPaths("", "", dir)?.certPath).toBe(created.certPath);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
