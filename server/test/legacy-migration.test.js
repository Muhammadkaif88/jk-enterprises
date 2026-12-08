import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { setupTestEnv, startServer, client } from "./helpers.js";

const dir = setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
const dbFile = path.join(dir, "db.json");

after(() => server.close());

describe("plain-text passwords already in the database are converted on the first request", () => {
  it("converts every legacy account, keeps them able to log in, skips empty passwords", async () => {
    // 1. start from a normal database, then plant legacy accounts directly in the stored file
    const first = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
    assert.equal(first.status, 200);

    const stored = JSON.parse(fs.readFileSync(dbFile, "utf8"));
    const base = { role: "technician", staffCategory: "Freelancer", companyId: 1, companyName: "Edukkit", approvalStatus: "approved" };
    stored.users.push(
      { ...base, id: 501, email: "old1@example.com", fullName: "Old One", password: "plain-secret-one" },
      { ...base, id: 502, email: "old2@example.com", fullName: "Old Two", password: "plain-secret-two" },
      { ...base, id: 503, email: "nopass@example.com", fullName: "No Pass", password: "" }
    );
    fs.writeFileSync(dbFile, JSON.stringify(stored));

    // 2. the next write-type request reloads the file -> migration runs and is saved
    await api.post("/auth/login", { email: "nobody@example.com", password: "irrelevant-123" });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const onDisk = JSON.parse(fs.readFileSync(dbFile, "utf8"));
    const text = JSON.stringify(onDisk);
    assert.equal(text.includes("plain-secret-one"), false, "plain-text password still stored");
    assert.equal(text.includes("plain-secret-two"), false, "plain-text password still stored");
    for (const email of ["old1@example.com", "old2@example.com"]) {
      assert.ok(onDisk.users.find((u) => u.email === email).password.startsWith("scrypt$"));
    }

    // 3. nobody got locked out, and an empty password never became a valid password
    assert.equal((await api.post("/auth/login", { email: "old1@example.com", password: "plain-secret-one" })).status, 200);
    assert.equal((await api.post("/auth/login", { email: "old2@example.com", password: "plain-secret-two" })).status, 200);
    assert.equal((await api.post("/auth/login", { email: "old1@example.com", password: "wrong-wrong" })).status, 401);
    assert.equal((await api.post("/auth/login", { email: "nopass@example.com", password: "" })).status, 401);
    assert.equal(onDisk.users.find((u) => u.email === "nopass@example.com").password, "");
  });
});
