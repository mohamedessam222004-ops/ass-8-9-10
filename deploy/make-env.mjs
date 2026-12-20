// Builds deploy/.out/.env.production from .env.development (run on your PC; nothing is printed).
// Keeps: ENC_KEY / salt / IV_LENGTH (needed to read the encrypted data already in the database), SMTP, Google client id.
// WARNING: only for a NEW server whose database is a copy of the local one (encrypted with the local ENC_KEY).
// The live server (arrive-eg.duckdns.org, ~/backend) has its OWN ENC_KEY since 2026-12-02: never copy this file there,
// or phone numbers / national IDs become unreadable. To change the live key use scripts/rotate-enc-key.mjs on the server.
// New: token signatures (everyone signs in again), database password, production addresses.
// usage: node deploy/make-env.mjs example.com
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const domain = String(process.argv[2] ?? "").trim().toLowerCase();
if (!/^[a-z0-9.-]+\.[a-z0-9-]+$/.test(domain)) {
    console.error("usage: node deploy/make-env.mjs your-domain.com");
    process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "deploy", ".out");
fs.mkdirSync(out, { recursive: true });

const dev = Object.fromEntries(
    fs.readFileSync(path.join(root, ".env.development"), "utf8")
        .split(/\r?\n/)
        .filter((l) => /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l))
        .map((l) => {
            const i = l.indexOf("=");
            return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"(.*)"$/, "$1")];
        })
);
const secret = () => crypto.randomBytes(48).toString("base64url");
const dbPass = fs.existsSync(path.join(out, "dbpass")) ? fs.readFileSync(path.join(out, "dbpass"), "utf8").trim() : crypto.randomBytes(24).toString("hex");

// https only: the servers refuse plain http in production (FORCE_HTTPS)
const site = [`https://${domain}`, `https://www.${domain}`];
const admin = [`https://admin.${domain}`];
const env = {
    port: "3000",
    db_uri: `postgres://arrive:${dbPass}@localhost:5432/its_final`,
    salt: dev.salt,
    ENC_KEY: dev.ENC_KEY,
    // after a key change: the old key, so the server can read and re-encrypt its data (node scripts/rotate-enc-key.mjs --apply)
    ENC_KEY_PREVIOUS: dev.ENC_KEY_PREVIOUS,
    IV_LENGTH: dev.IV_LENGTH,
    ACCESS_USER_TOKEN_SIGNATURE: secret(),
    ACCESS_ADMIN_TOKEN_SIGNATURE: secret(),
    REFRESH_USER_TOKEN_SIGNATURE: secret(),
    REFRESH_ADMIN_TOKEN_SIGNATURE: secret(),
    ACCESS_TOKEN_EXPIRES_IN: dev.ACCESS_TOKEN_EXPIRES_IN,
    REFRESH_TOKEN_EXPIRES_IN: dev.REFRESH_TOKEN_EXPIRES_IN,
    WEB_CLIENT_ID: dev.WEB_CLIENT_ID,
    SMTP_HOST: dev.SMTP_HOST,
    SMTP_PORT: dev.SMTP_PORT,
    SMTP_SECURE: dev.SMTP_SECURE,
    SMTP_USER: dev.SMTP_USER,
    SMTP_PASS: dev.SMTP_PASS,
    CORS_ORIGINS: site.join(","),
    ADMIN_PORT: "4000",
    ADMIN_WEB_URL: `https://admin.${domain}`,
    PUBLIC_WEB_URL: `https://${domain}`,
    ADMIN_CORS_ORIGINS: admin.join(","),
    AI_SERVICE_URL: "http://127.0.0.1:8000",
    // nginx on the same machine: the real visitor IP (rate limits) comes from X-Forwarded-For
    TRUST_PROXY: "loopback",
    FORCE_HTTPS: "true",
    // the payment gateway is still the sandbox one
    ALLOW_MOCK_GATEWAY_IN_PRODUCTION: "true",
    ...(dev.ANTHROPIC_API_KEY && { ANTHROPIC_API_KEY: dev.ANTHROPIC_API_KEY })
};
const text = Object.entries(env).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
fs.writeFileSync(path.join(out, ".env.production"), text, { mode: 0o600 });
fs.writeFileSync(path.join(out, "dbpass"), dbPass, { mode: 0o600 });
const missing = ["salt", "ENC_KEY", "WEB_CLIENT_ID", "SMTP_USER", "SMTP_PASS"].filter((k) => !env[k]);
console.log(`.env.production written for ${domain}${missing.length ? ` (empty: ${missing.join(", ")})` : ""}`);
