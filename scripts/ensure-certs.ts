import { callbackNeedsHttps, ensureLocalCerts, resolveSslPaths } from "../server/certs";
import { loadConfig } from "../server/env";

const config = loadConfig();
const existing = resolveSslPaths(config.sslCertPath, config.sslKeyPath);
if (existing) {
  console.log(`HTTPS certificate ready: ${existing.certPath}`);
  process.exit(0);
}

if (!callbackNeedsHttps(config.callbackUrl) && !config.callbackUrl) {
  console.log("No HTTPS callback configured. Demo mode can stay on HTTP.");
  process.exit(0);
}

const created = ensureLocalCerts();
console.log(`Created local HTTPS certificate: ${created.certPath}`);
console.log("If Chrome warns about the certificate, open https://127.0.0.1:3001/api/health and continue, or run mkcert -install.");
