// Local HTTPS reverse proxy for the production e2e run (M15).
// Mimics Traefik: terminates TLS, forwards to `next start` over HTTP and adds the same
// forwarding headers the app trusts in production. Node built-ins only; no key material is committed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.PROXY_PORT ?? 3443);
const TARGET = new URL(process.env.PROXY_TARGET ?? "http://127.0.0.1:3101");

/** Self-signed cert for localhost in a temp dir; generated per run so no key is ever checked in. */
function createCertificate() {
  const dir = mkdtempSync(join(tmpdir(), "fend-e2e-cert-"));
  try {
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-days", "1", "-nodes",
        "-keyout", join(dir, "key.pem"),
        "-out", join(dir, "cert.pem"),
        "-subj", "/CN=localhost",
        "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    if (e.code === "ENOENT") {
      console.error(
        "https-proxy: the openssl CLI is missing. `pnpm e2e:prod` needs it for a self-signed localhost certificate.\n" +
          "Git for Windows bundles openssl; on Linux install the openssl package.",
      );
    } else {
      console.error(`https-proxy: openssl failed: ${e.stderr?.toString().trim() ?? e.message}`);
    }
    process.exit(1);
  }
  return { dir, key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) };
}

/** Headers a proxy must not forward (RFC 7230 §6.1); Node re-creates framing itself. */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function withoutHopByHop(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers)) if (!HOP_BY_HOP.has(name)) out[name] = value;
  return out;
}

/** The original client address, as Traefik's X-Real-Ip would carry it. */
function realIp(socket) {
  const addr = socket.remoteAddress ?? "";
  return addr.startsWith("::ffff:") ? addr.slice("::ffff:".length) : addr;
}

function forward(req) {
  const headers = withoutHopByHop(req.headers);
  headers["host"] = req.headers.host ?? `localhost:${PORT}`;
  headers["x-forwarded-proto"] = "https";
  headers["x-forwarded-host"] = req.headers.host ?? `localhost:${PORT}`;
  headers["x-real-ip"] = realIp(req.socket);
  return headers;
}

const { dir, key, cert } = createCertificate();

const server = https.createServer({ key, cert }, (req, res) => {
  const upstream = http.request(
    {
      hostname: TARGET.hostname,
      port: TARGET.port,
      method: req.method,
      path: req.url,
      headers: forward(req),
    },
    (upRes) => {
      // Status, redirects and headers pass through unchanged; only hop-by-hop framing is dropped.
      res.writeHead(upRes.statusCode ?? 502, withoutHopByHop(upRes.headers));
      upRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end("Bad Gateway");
    } else {
      res.destroy();
    }
  });
  req.pipe(upstream);
});

function cleanup() {
  server.close();
  rmSync(dir, { recursive: true, force: true });
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    cleanup();
    process.exit(0);
  });
}

server.on("error", (e) => {
  console.error(`https-proxy: cannot listen on :${PORT}: ${e.message}`);
  cleanup();
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`https-proxy: https://localhost:${PORT} -> ${TARGET.href} (cert in ${dir})`);
});
