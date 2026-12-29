import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_CERT_PATH = "certs/cert.pem";
export const DEFAULT_KEY_PATH = "certs/key.pem";

export interface SslPaths {
  certPath: string;
  keyPath: string;
}

export function callbackNeedsHttps(callbackUrl: string): boolean {
  try {
    return new URL(callbackUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/** Prefer explicit env paths. Otherwise use certs/cert.pem and certs/key.pem when both exist. */
export function resolveSslPaths(
  certPath: string,
  keyPath: string,
  cwd = process.cwd(),
): SslPaths | null {
  const cert = certPath.trim() ? path.resolve(cwd, certPath.trim()) : path.resolve(cwd, DEFAULT_CERT_PATH);
  const key = keyPath.trim() ? path.resolve(cwd, keyPath.trim()) : path.resolve(cwd, DEFAULT_KEY_PATH);
  if (fs.existsSync(cert) && fs.existsSync(key)) return { certPath: cert, keyPath: key };
  if (certPath.trim() || keyPath.trim()) return null;
  return null;
}

export function ensureLocalCerts(cwd = process.cwd()): SslPaths {
  const existing = resolveSslPaths("", "", cwd);
  if (existing) return existing;

  const certPath = path.resolve(cwd, DEFAULT_CERT_PATH);
  const keyPath = path.resolve(cwd, DEFAULT_KEY_PATH);
  fs.mkdirSync(path.dirname(certPath), { recursive: true });

  if (commandExists("mkcert")) {
    const result = spawnSync(
      "mkcert",
      ["-cert-file", certPath, "-key-file", keyPath, "127.0.0.1", "localhost"],
      { cwd, encoding: "utf8" },
    );
    if (result.status === 0 && fs.existsSync(certPath) && fs.existsSync(keyPath)) {
      return { certPath, keyPath };
    }
  }

  const openssl = spawnSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-sha256",
      "-days",
      "825",
      "-nodes",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-subj",
      "/CN=127.0.0.1",
      "-addext",
      "subjectAltName=IP:127.0.0.1,DNS:localhost",
    ],
    { cwd, encoding: "utf8" },
  );
  if (openssl.status !== 0 || !fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    const detail = (openssl.stderr || openssl.stdout || "openssl failed").trim();
    throw new Error(
      `Could not create a local HTTPS certificate for the Schwab callback. ${detail}`,
    );
  }
  fs.chmodSync(keyPath, 0o600);
  return { certPath, keyPath };
}

function commandExists(command: string): boolean {
  const result = spawnSync(command, ["-help"], { encoding: "utf8" });
  return result.error == null;
}
