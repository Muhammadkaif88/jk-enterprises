import crypto from "node:crypto";

// Signed session tokens: base64url(payload) + "." + base64url(HMAC-SHA256(payload)).
// The server verifies the signature and expiry on EVERY request; it never trusts
// identity or role values sent by the browser.

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

let cachedSecret = null;

function resolveSecret() {
  if (cachedSecret) {
    return cachedSecret;
  }
  const explicit = process.env.SESSION_SECRET;
  if (explicit && explicit.length >= 16) {
    cachedSecret = explicit;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    // Works out of the box on a deployment that already has the (server-only) Supabase key.
    // Set SESSION_SECRET explicitly for a dedicated signing secret.
    cachedSecret = crypto
      .createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY)
      .update("erms-session-secret-v1")
      .digest("hex");
  } else if (!process.env.VERCEL && process.env.NODE_ENV !== "production") {
    cachedSecret = crypto.randomBytes(32).toString("hex");
    console.warn("[security] SESSION_SECRET not set - using a random per-process secret (logins reset on restart).");
  } else {
    throw new Error("SESSION_SECRET is not configured on the server.");
  }
  return cachedSecret;
}

export function _resetSecretForTests() {
  cachedSecret = null;
}

const b64url = (input) => Buffer.from(input).toString("base64url");

function sign(encodedPayload) {
  return crypto.createHmac("sha256", resolveSecret()).update(encodedPayload).digest("base64url");
}

export function signSession(user, nowMs = Date.now(), ttlSeconds = SESSION_TTL_SECONDS) {
  const iat = Math.floor(nowMs / 1000);
  const payload = b64url(JSON.stringify({ v: 1, uid: user.id, iat, iatMs: nowMs, exp: iat + ttlSeconds }));
  return `${payload}.${sign(payload)}`;
}

export function verifySession(token, nowMs = Date.now()) {
  if (typeof token !== "string") {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  const expected = Buffer.from(sign(encodedPayload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (payload?.v !== 1 || !Number.isFinite(payload.uid) || !Number.isFinite(payload.exp)) {
      return null;
    }
    if (payload.exp * 1000 <= nowMs) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function signOAuthState(payload, ttlSeconds = 600, nowMs = Date.now()) {
  const iat = Math.floor(nowMs / 1000);
  const encoded = b64url(JSON.stringify({ v: 1, ...payload, iat, exp: iat + ttlSeconds }));
  return `${encoded}.${sign(encoded)}`;
}

export function verifyOAuthState(token, expectedPurpose, nowMs = Date.now()) {
  if (typeof token !== "string") {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  const expected = Buffer.from(sign(encodedPayload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (payload?.v !== 1 || !Number.isFinite(payload.exp)) {
      return null;
    }
    if (expectedPurpose && payload.purpose !== expectedPurpose) {
      return null;
    }
    if (payload.exp * 1000 <= nowMs) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function integrationCipherKey() {
  return crypto
    .createHash("sha256")
    .update(`erms-integration-key-v1:${resolveSecret()}`)
    .digest();
}

export function encryptIntegrationSecret(plainText) {
  const value = String(plainText || "");
  if (!value) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", integrationCipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptIntegrationSecret(sealed) {
  const raw = String(sealed || "");
  if (!raw) return "";
  if (!raw.startsWith("v1:")) {
    return raw;
  }
  const parts = raw.split(":");
  if (parts.length !== 4) {
    throw new Error("Stored Google Drive credentials are corrupted.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    integrationCipherKey(),
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
