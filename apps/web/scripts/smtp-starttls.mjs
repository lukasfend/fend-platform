// Local STARTTLS SMTP relay for the production e2e run (M15).
// The app enforces STARTTLS in production (lib/mail.ts), but Mailpit speaks plaintext SMTP.
// This relay terminates STARTTLS with a self-signed localhost cert and forwards the decrypted
// stream to Mailpit. The app trusts the cert through NODE_EXTRA_CA_CERTS, so production TLS
// behaviour stays on: nothing in the app is bypassed or weakened.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";

const PORT = Number(process.env.SMTP_RELAY_PORT ?? 1587);
const CERT_DIR = process.env.SMTP_CERT_DIR ?? join(tmpdir(), "fend-e2e-smtp");
const TARGET = process.env.SMTP_TARGET ?? "127.0.0.1:1025";
const [TARGET_HOST, TARGET_PORT] = TARGET.split(":");

/** Self-signed cert for localhost, regenerated per run; no key material is committed. */
function createCertificate() {
  const cert = join(CERT_DIR, "cert.pem");
  const key = join(CERT_DIR, "key.pem");
  rmSync(CERT_DIR, { recursive: true, force: true });
  mkdirSync(CERT_DIR, { recursive: true });
  try {
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-days", "1", "-nodes",
        "-keyout", key,
        "-out", cert,
        "-subj", "/CN=localhost",
        "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch (e) {
    if (e.code === "ENOENT") {
      console.error(
        "smtp-starttls: the openssl CLI is missing. `pnpm e2e:prod` needs it for a self-signed localhost certificate.\n" +
          "Git for Windows bundles openssl; on Linux install the openssl package.",
      );
    } else {
      console.error(`smtp-starttls: openssl failed: ${e.stderr?.toString().trim() ?? e.message}`);
    }
    process.exit(1);
  }
  return { cert, key, context: tls.createSecureContext({ cert: readFileSync(cert), key: readFileSync(key) }) };
}

const { cert, key, context } = createCertificate();

const server = net.createServer((client) => {
  const upstream = net.connect(Number(TARGET_PORT), TARGET_HOST);
  let clientOut = client;
  let buffer = "";

  const reply = (line) => client.write(`${line}\r\n`);

  // Mailpit's greeting and anything after the TLS upgrade go straight through.
  const onUpstreamData = (chunk) => clientOut.write(chunk);
  upstream.on("data", onUpstreamData);
  upstream.on("error", () => client.destroy());
  client.on("error", () => upstream.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());

  function startTls() {
    client.removeListener("data", onClientData);
    reply("220 2.0.0 Ready to start TLS");
    const tlsSocket = new tls.TLSSocket(client, { isServer: true, secureContext: context });
    clientOut = tlsSocket;
    tlsSocket.on("error", () => upstream.destroy());
    tlsSocket.once("secure", () => {
      upstream.removeListener("data", onUpstreamData);
      upstream.pipe(tlsSocket);
      tlsSocket.pipe(upstream);
    });
  }

  // Before TLS: answer EHLO ourselves so the client sees STARTTLS, and swallow STARTTLS.
  // Everything else is forwarded unchanged; after the upgrade the streams are raw pipes.
  function onClientData(chunk) {
    buffer += chunk.toString("latin1");
    for (;;) {
      const end = buffer.indexOf("\r\n");
      if (end === -1) return;
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const verb = line.split(/\s+/, 1)[0].toUpperCase();
      if (verb === "EHLO") {
        reply("250-localhost");
        reply("250-STARTTLS");
        reply("250 SIZE 10485760");
      } else if (verb === "HELO") {
        reply("250 localhost");
      } else if (verb === "STARTTLS") {
        startTls();
        return;
      } else if (verb === "QUIT") {
        reply("221 Bye");
        client.end();
        upstream.end();
      } else {
        upstream.write(`${line}\r\n`);
      }
    }
  }

  client.on("data", onClientData);
});

function cleanup() {
  server.close();
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    cleanup();
    process.exit(0);
  });
}

server.on("error", (e) => {
  console.error(`smtp-starttls: cannot listen on :${PORT}: ${e.message}`);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`smtp-starttls: localhost:${PORT} (STARTTLS) -> ${TARGET}, cert ${cert} (key ${key})`);
});
