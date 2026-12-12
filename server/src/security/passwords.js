import crypto from "node:crypto";

// Password hashing with scrypt (Node built-in). Stored format:
//   scrypt$N$r$p$<salt base64>$<hash base64>
// Older accounts stored the password as plain text; verifyPassword() still accepts those
// (needsRehash() === true) so they can be upgraded transparently on the next login.

const PREFIX = "scrypt";
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

export function isHashed(stored) {
  return typeof stored === "string" && stored.startsWith(`${PREFIX}$`);
}

export function needsRehash(stored) {
  return !isHashed(stored);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, KEY_LENGTH, { N, r: R, p: P });
  return [PREFIX, N, R, P, salt.toString("base64"), hash.toString("base64")].join("$");
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left); // keep timing similar
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

export function verifyPassword(password, stored) {
  if (typeof stored !== "string" || stored.length === 0) {
    return false;
  }
  if (!isHashed(stored)) {
    return constantTimeEqual(password, stored); // legacy plain-text account
  }
  const parts = stored.split("$");
  if (parts.length !== 6) {
    return false;
  }
  try {
    const [, n, r, p, saltB64, hashB64] = parts;
    const expected = Buffer.from(hashB64, "base64");
    const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, "base64"), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p)
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export const MIN_PASSWORD_LENGTH = 8;
