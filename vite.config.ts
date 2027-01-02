import fs from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { viteProxySecure } from "./server/oauth";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const devPort = Number(env.VITE_DEV_SERVER_PORT || "5173");
  const apiHost = env.HOST?.trim() || "127.0.0.1";
  const apiPort = env.SERVER_PORT?.trim() || "3001";
  const configuredProxy = env.VITE_API_PROXY?.trim() || "";
  const callback = env.SCHWAB_CALLBACK_URL?.trim() || "";
  const certPath = env.SSL_CERT_PATH?.trim() || "certs/cert.pem";
  const keyPath = env.SSL_KEY_PATH?.trim() || "certs/key.pem";
  // The API serves HTTPS whenever the local certificate files exist, even before a callback URL is set.
  const apiHttps =
    callback.startsWith("https://") ||
    (fs.existsSync(path.resolve(certPath)) && fs.existsSync(path.resolve(keyPath)));
  const proxyTarget =
    configuredProxy && !(apiHttps && configuredProxy.startsWith("http://127.0.0.1"))
      ? configuredProxy
      : `${apiHttps ? "https" : "http"}://${apiHost}:${apiPort}`;
  return {
    plugins: [react()],
    server: {
      host: env.VITE_DEV_SERVER_HOST?.trim() || "127.0.0.1",
      port: Number.isInteger(devPort) && devPort > 0 ? devPort : 5173,
      strictPort: true,
      proxy: {
        "/api": {
          target: proxyTarget,
          changeOrigin: true,
          // Node does not use the macOS trust store, so an mkcert cert for 127.0.0.1
          // fails verification. Only loopback HTTPS skips that check.
          secure: viteProxySecure(proxyTarget),
          // Server-sent events must not be buffered by the dev proxy.
          configure: (proxy) => {
            proxy.on("proxyRes", (proxyRes) => {
              if (proxyRes.headers["content-type"]?.includes("text/event-stream")) {
                proxyRes.headers["cache-control"] = "no-store";
              }
            });
          },
        },
      },
    },
  };
});
