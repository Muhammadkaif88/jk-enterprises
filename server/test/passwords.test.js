import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, needsRehash, isHashed } from "../src/security/passwords.js";

describe("password hashing", () => {
  it("hashes with a random salt (same password -> different hashes) and verifies", () => {
    const a = hashPassword("Correct-Horse-1");
    const b = hashPassword("Correct-Horse-1");
    assert.notEqual(a, b);
    assert.ok(isHashed(a));
    assert.equal(verifyPassword("Correct-Horse-1", a), true);
    assert.equal(verifyPassword("Correct-Horse-2", a), false);
    assert.equal(verifyPassword("", a), false);
  });

  it("still verifies legacy plain-text stored passwords, and flags them for upgrade", () => {
    assert.equal(verifyPassword("old-pass", "old-pass"), true);
    assert.equal(verifyPassword("other", "old-pass"), false);
    assert.equal(needsRehash("old-pass"), true);
    assert.equal(needsRehash(hashPassword("x")), false);
  });

  it("never accepts anything for an empty / missing / corrupt stored value", () => {
    assert.equal(verifyPassword("", ""), false);
    assert.equal(verifyPassword("anything", ""), false);
    assert.equal(verifyPassword("anything", undefined), false);
    assert.equal(verifyPassword("anything", null), false);
    assert.equal(verifyPassword("anything", "scrypt$broken"), false);
  });
});
