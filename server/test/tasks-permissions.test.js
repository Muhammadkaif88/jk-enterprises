import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
let adminToken;
let staffA;
let staffB;
let managerUser;

async function createAndLogin({ fullName, email, role, staffCategory, canAssignTasks = false }) {
  const created = await api.post(
    "/team",
    {
      companyId: 1,
      fullName,
      email,
      phone: "9999999999",
      password: "Password123!",
      role,
      staffCategory,
      canAssignTasks,
      dailyWage: 500
    },
    { token: adminToken }
  );
  assert.equal(created.status, 201);
  const login = await api.post("/auth/login", { email, password: "Password123!" });
  assert.equal(login.status, 200);
  return { staff: created.body, token: login.body.token, user: login.body.user };
}

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;
  staffA = await createAndLogin({ fullName: "Staff A", email: "staffa@example.com", role: "technician", staffCategory: "Trainer" });
  staffB = await createAndLogin({ fullName: "Staff B", email: "staffb@example.com", role: "technician", staffCategory: "Trainer" });
  managerUser = await createAndLogin({ fullName: "Mgr One", email: "mgrone@example.com", role: "manager", staffCategory: "Manager" });
});

after(() => server.close());

describe("task assignment delegation and step-by-step checklists", () => {
  it("blocks ordinary staff from creating or deleting tasks", async () => {
    const res = await api.post(
      "/tasks",
      { companyId: 1, title: "Unauthorized Task", assigneeId: staffB.staff.id },
      { token: staffA.token }
    );
    assert.equal(res.status, 403);
  });

  it("blocks a manager from granting canAssignTasks (admin only)", async () => {
    const res = await api.put(
      `/team/${staffA.staff.id}`,
      { ...staffA.staff, canAssignTasks: true },
      { token: managerUser.token }
    );
    assert.equal(res.status, 403);
  });

  it("allows admin to grant canAssignTasks to staff, who can then assign checklist tasks", async () => {
    const grant = await api.put(
      `/team/${staffA.staff.id}`,
      { ...staffA.staff, canAssignTasks: true },
      { token: adminToken }
    );
    assert.equal(grant.status, 200);
    assert.equal(grant.body.canAssignTasks, true);

    const created = await api.post(
      "/tasks",
      {
        companyId: 1,
        title: "Build Demo Kit",
        assigneeId: staffB.staff.id,
        dueDate: "2026-12-20",
        checklistText: "Circuit design\nSolder PCB\nFinal QC"
      },
      { token: staffA.token }
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.assignedBy, "Staff A");
    assert.equal(created.body.checklist.length, 3);
    assert.equal(created.body.checklist[0].text, "Circuit design");
    assert.equal(created.body.checklist[0].done, false);

    // Assigned employee (Staff B) ticks step 1 -> auto moves todo to in-progress
    const ticked = await api.put(
      `/tasks/${created.body.id}`,
      {
        checklist: [
          { id: created.body.checklist[0].id, text: "HACKED TITLE", done: true },
          { id: "injected-step", text: "Injected", done: true }
        ]
      },
      { token: staffB.token }
    );
    assert.equal(ticked.status, 200);
    assert.equal(ticked.body.status, "in-progress");
    assert.equal(ticked.body.checklist.length, 3, "employee cannot inject extra steps");
    assert.equal(ticked.body.checklist[0].done, true);
    assert.equal(ticked.body.checklist[0].text, "Circuit design", "employee cannot rename step text");

    // Assigned employee cannot delete the task
    const delFail = await api.del(`/tasks/${created.body.id}`, { token: staffB.token });
    assert.equal(delFail.status, 403);
  });
});
