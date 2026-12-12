import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const store = await import("../src/data/store.js");

// A tiny in-memory stand-in for the Supabase table `erms_db` (single row, id = 1).
function fakeSupabase() {
  const state = { row: null, failReads: false, failWrites: false, upserts: 0, reads: 0 };
  const client = {
    state,
    from() {
      return {
        select: () => ({
          eq: () => ({
            single: async () => {
              state.reads += 1;
              if (state.failReads) return { data: null, error: { code: "08006", message: "connection lost" } };
              if (!state.row) return { data: null, error: { code: "PGRST116", message: "no rows" } };
              return { data: { data: JSON.parse(JSON.stringify(state.row)) }, error: null };
            }
          })
        }),
        upsert: async ({ data }) => {
          if (state.failWrites) return { error: { message: "write failed" } };
          state.upserts += 1;
          state.row = JSON.parse(JSON.stringify(data));
          return { error: null };
        }
      };
    }
  };
  return client;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("store: a failed read can never overwrite the real data", () => {
  it("cold start + read error -> unavailable, nothing is written, nothing is invented", async () => {
    const fake = fakeSupabase();
    fake.state.row = { marker: "REAL DATA" };
    fake.state.failReads = true;
    store.__setSupabaseClientForTests(fake);

    await assert.rejects(() => store.initDb(true), (e) => e.code === "DB_UNAVAILABLE");
    assert.throws(() => store.readDb(), (e) => e.code === "DB_UNAVAILABLE"); // no local/seed fallback
    assert.throws(() => store.writeDb({ companies: [], users: [], staff: [] }), (e) => e.code === "DB_UNAVAILABLE");
    assert.equal(fake.state.upserts, 0, "something was written to Supabase");
    assert.deepEqual(fake.state.row, { marker: "REAL DATA" });
  });

  it("an empty table (first run) is seeded exactly once", async () => {
    const fake = fakeSupabase();
    store.__setSupabaseClientForTests(fake);
    await store.initDb(true);
    assert.equal(fake.state.upserts, 1);
    assert.ok(fake.state.row.users.length >= 1);
    assert.ok(store.readDb().companies.length >= 1);
  });

  it("after a good load, a later read failure keeps the last real snapshot for read-only use", async () => {
    const fake = fakeSupabase();
    store.__setSupabaseClientForTests(fake);
    await store.initDb(true); // seeds + loads
    fake.state.failReads = true;
    await assert.rejects(
      () => store.initDb(true),
      (e) => e.code === "DB_UNAVAILABLE" && e.stale && Array.isArray(e.stale.companies)
    );
  });

  it("a failed save is reported and the unsaved in-memory change is dropped", async () => {
    const fake = fakeSupabase();
    store.__setSupabaseClientForTests(fake);
    await store.initDb(true);
    const db = store.readDb();
    const before = db.companies.length;

    fake.state.failWrites = true;
    store.writeDb({ ...db, companies: [...db.companies, { id: 999, name: "Never saved", code: "never" }] });
    const results = await Promise.allSettled([...store.pendingWrites]);
    assert.equal(results[0].status, "rejected");
    await settle();

    // the cloud still has the old data, and memory no longer pretends otherwise
    assert.equal(fake.state.row.companies.length, before);
    fake.state.failWrites = false;
    await store.initDb(true);
    assert.equal(store.readDb().companies.length, before);
  });
});

describe("API: failures are reported honestly", () => {
  let fake, server, api, token;

  before(async () => {
    fake = fakeSupabase();
    store.__setSupabaseClientForTests(fake);
    const started = await startServer();
    server = started.server;
    api = client(started.base);
    const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    token = login.body.token;
  });

  after(() => server.close());

  it("a failed save returns 500 (not a fake success) and nothing is kept", async () => {
    fake.state.failWrites = true;
    const res = await api.post("/companies", { name: "Ghost Co" }, { token });
    assert.equal(res.status, 500);
    assert.match(res.body.message, /could not be saved/i);
    fake.state.failWrites = false;

    const list = await api.get("/companies", { token });
    assert.equal(list.status, 200);
    assert.equal(list.body.some((c) => c.name === "Ghost Co"), false);
  });

  it("while the database is unreachable, writes get 503 and nothing is written", async () => {
    const upsertsBefore = fake.state.upserts;
    fake.state.failReads = true;
    const res = await api.post("/companies", { name: "Blocked Co" }, { token });
    assert.equal(res.status, 503);
    assert.equal(fake.state.upserts, upsertsBefore);
  });

  it("while the database is unreachable, reads fall back to the last real snapshot (marked stale)", async () => {
    await new Promise((resolve) => setTimeout(resolve, 2200)); // let the 2 s read cache expire
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/companies`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-data-stale"), "1");
  });

  it("everything works again once the database is back", async () => {
    fake.state.failReads = false;
    const res = await api.post("/companies", { name: "Back Online Co" }, { token });
    assert.equal(res.status, 201);
    assert.equal(fake.state.row.companies.some((c) => c.name === "Back Online Co"), true);
  });
});
