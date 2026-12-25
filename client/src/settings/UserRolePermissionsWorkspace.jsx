import ErpIcon from "../components/ErpIcon";
import { useEffect, useState } from "react";
import { authFetch } from "../authFetch.js";

const MATRIX_ACTIONS = ["view", "create", "edit", "delete", "approve", "export", "print", "assign", "manage_settings"];

export default function UserRolePermissionsWorkspace({ API_URL = "/api" }) {
  const [subTab, setSubTab] = useState("users"); // 'users' | 'matrix' | 'modules' | 'audit'
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Users & Overrides
  const [usersData, setUsersData] = useState([]);
  const [roles, setRoles] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [editRoleIds, setEditRoleIds] = useState([]);
  const [editOverrides, setEditOverrides] = useState([]);
  const [overrideDraft, setOverrideDraft] = useState({
    moduleKey: "customers",
    action: "view",
    effect: "deny",
    scope: "company",
    reason: ""
  });

  // Matrix & Roles
  const [modules, setModules] = useState([]);
  const [rolePermissions, setRolePermissions] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");

  // Module toggles per company
  const [companies, setCompanies] = useState([]);
  const [companyModules, setCompanyModules] = useState([]);
  const [moduleCompanyId, setModuleCompanyId] = useState("");

  // Audit logs
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditModuleFilter, setAuditModuleFilter] = useState("");

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [usersRes, matrixRes, modsRes, auditRes] = await Promise.all([
        authFetch(`${API_URL}/rbac/users`),
        authFetch(`${API_URL}/rbac/matrix`),
        authFetch(`${API_URL}/rbac/modules`),
        authFetch(`${API_URL}/rbac/audit-logs?limit=150`)
      ]);

      if (usersRes.ok) {
        const uJson = await usersRes.json();
        setUsersData(uJson.users || []);
        if (!selectedUserId && (uJson.users || []).length) {
          const first = uJson.users[0];
          setSelectedUserId(first.id);
          setEditRoleIds(
            first.hasExplicitRoles ? (first.roleIds || []) : (first.effectiveRoleIds || first.roleIds || [])
          );
          setEditOverrides(first.overrides || []);
        }
      }
      if (matrixRes.ok) {
        const mJson = await matrixRes.json();
        setModules(mJson.modules || []);
        setRoles(mJson.roles || []);
        setRolePermissions(mJson.rolePermissions || []);
        if (!selectedRoleId && (mJson.roles || []).length) {
          const nonSuper = mJson.roles.find((r) => r.code !== "super_admin") || mJson.roles[0];
          setSelectedRoleId(nonSuper.id);
        }
      }
      if (modsRes.ok) {
        const modJson = await modsRes.json();
        setCompanies(modJson.companies || []);
        setCompanyModules(modJson.companyModules || []);
        if (!moduleCompanyId && (modJson.companies || []).length) {
          setModuleCompanyId(String(modJson.companies[0].id));
        }
      }
      if (auditRes.ok) {
        setAuditLogs(await auditRes.json());
      }
    } catch (err) {
      setErrorMsg(err.message || "Failed to load RBAC configuration.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [API_URL]);

  const selectedUser = usersData.find((u) => Number(u.id) === Number(selectedUserId)) || null;
  const selectedRole = roles.find((r) => Number(r.id) === Number(selectedRoleId)) || null;

  const handleSelectUser = (user) => {
    setSelectedUserId(user.id);
    setEditRoleIds(
      user.hasExplicitRoles ? (user.roleIds || []) : (user.effectiveRoleIds || user.roleIds || [])
    );
    setEditOverrides(user.overrides || []);
    setNotice("");
    setErrorMsg("");
  };

  const handleToggleUserStatus = async (user) => {
    const nextDisabled = !user.disabled;
    setNotice("");
    setErrorMsg("");
    try {
      const res = await authFetch(`${API_URL}/rbac/users/${user.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabled: nextDisabled })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to update user status.");
      setUsersData((prev) => prev.map((u) => (u.id === user.id ? { ...u, disabled: data.disabled } : u)));
      setNotice(`${user.email} is now ${data.disabled ? "Deactivated" : "Active"}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveUserPermissions = async () => {
    if (!selectedUser) return;
    setNotice("");
    setErrorMsg("");
    try {
      const res = await authFetch(`${API_URL}/rbac/users/${selectedUser.id}/permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleIds: editRoleIds, overrides: editOverrides })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to save user permissions.");
      setUsersData((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id
            ? {
                ...u,
                hasExplicitRoles: true,
                roleIds: data.roleIds,
                effectiveRoleIds: data.roleIds,
                overrides: data.overrides
              }
            : u
        )
      );
      window.dispatchEvent(new CustomEvent("erms:rbac-updated"));
      setNotice(`Saved roles & permission overrides for ${selectedUser.email}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setNotice("");
    setErrorMsg("");
    try {
      const res = await authFetch(`${API_URL}/rbac/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newRoleName.trim(), description: newRoleDesc.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not create role.");
      setRoles((prev) => [...prev, data]);
      setSelectedRoleId(data.id);
      setNewRoleName("");
      setNewRoleDesc("");
      setNotice(`Created custom role "${data.name}".`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteRole = async (roleObj) => {
    if (!window.confirm(`Delete custom role "${roleObj.name}"?`)) return;
    setNotice("");
    setErrorMsg("");
    try {
      const res = await authFetch(`${API_URL}/rbac/roles/${roleObj.id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "Could not delete role.");
      }
      const nextRoles = roles.filter((r) => r.id !== roleObj.id);
      setRoles(nextRoles);
      setRolePermissions((prev) => prev.filter((rp) => Number(rp.roleId) !== Number(roleObj.id)));
      if (Number(selectedRoleId) === Number(roleObj.id) && nextRoles.length) {
        setSelectedRoleId(nextRoles[0].id);
      }
      setNotice(`Deleted role "${roleObj.name}".`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const toggleMatrixPermission = (moduleKey, action) => {
    if (!selectedRole) return;
    const exists = rolePermissions.some(
      (rp) => Number(rp.roleId) === Number(selectedRole.id) && rp.moduleKey === moduleKey && rp.action === action
    );
    if (exists) {
      setRolePermissions((prev) =>
        prev.filter(
          (rp) => !(Number(rp.roleId) === Number(selectedRole.id) && rp.moduleKey === moduleKey && rp.action === action)
        )
      );
    } else {
      setRolePermissions((prev) => [
        ...prev,
        { roleId: selectedRole.id, moduleKey, action, scope: "company" }
      ]);
    }
  };

  const handleSaveRoleMatrix = async () => {
    if (!selectedRole) return;
    setNotice("");
    setErrorMsg("");
    const grants = rolePermissions
      .filter((rp) => Number(rp.roleId) === Number(selectedRole.id))
      .map(({ moduleKey, action, scope }) => ({ moduleKey, action, scope: scope || "company" }));
    try {
      const res = await authFetch(`${API_URL}/rbac/matrix/${selectedRole.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: grants })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to save matrix.");
      setNotice(`Saved ${grants.length} permissions for role "${selectedRole.name}".`);
      window.dispatchEvent(new CustomEvent("erms:rbac-updated"));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleToggleCompanyModule = async (moduleKey, nextEnabled) => {
    if (!moduleCompanyId) return;
    setNotice("");
    setErrorMsg("");
    try {
      const res = await authFetch(`${API_URL}/rbac/modules/${moduleCompanyId}/${moduleKey}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not update module status.");
      setCompanyModules((prev) => {
        const rest = prev.filter(
          (m) => !(Number(m.companyId) === Number(moduleCompanyId) && m.moduleKey === moduleKey)
        );
        return [...rest, data];
      });
      setNotice(`Module "${moduleKey}" is now ${nextEnabled ? "Enabled" : "Disabled"} for selected company.`);
      window.dispatchEvent(new CustomEvent("erms:rbac-updated"));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleReloadAudit = async (modFilter = auditModuleFilter) => {
    const q = new URLSearchParams({ limit: "150" });
    if (modFilter) q.set("moduleKey", modFilter);
    const res = await authFetch(`${API_URL}/rbac/audit-logs?${q.toString()}`);
    if (res.ok) {
      setAuditLogs(await res.json());
    }
  };

  return (
    <div className="settings-section-view">
      <div className="section-title-wrap">
        <span className="radar-kicker">Dynamic RBAC & Security Control</span>
        <h2><ErpIcon name="users" /> User, Role & Permission Management</h2>
        <p className="section-sub">
          Configure custom roles, module permission matrix, per-user allow/deny overrides, company modules, and review read-only audit logs.
        </p>
      </div>

      <div className="master-subtab-bar" style={{ marginBottom: "16px" }}>
        {[
          { id: "users", icon: "user", label: "Users & Overrides" },
          { id: "matrix", icon: "shield", label: "Roles & Permission Matrix" },
          { id: "modules", icon: "puzzle", label: "Company Modules" },
          { id: "audit", icon: "history", label: "Audit Logs" }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`filter-btn ${subTab === tab.id ? "active" : ""}`}
            onClick={() => setSubTab(tab.id)}
          >
            <ErpIcon name={tab.icon} size={15} /> {tab.label}
          </button>
        ))}
      </div>

      {notice ? (
        <div className="drive-feedback-banner" style={{ marginBottom: "12px", borderColor: "#86efac", background: "#f0fdf4", color: "#166534" }}>
          <ErpIcon name="checkCircle" /> {notice}
        </div>
      ) : null}
      {errorMsg ? (
        <div className="drive-feedback-banner" style={{ marginBottom: "12px", borderColor: "#fca5a5", background: "#fef2f2", color: "#b91c1c" }}>
          <ErpIcon name="xCircle" /> {errorMsg}
        </div>
      ) : null}

      {loading ? <p className="muted-copy">Loading RBAC settings...</p> : null}

      {!loading && subTab === "users" && (
        <div className="rbac-split-grid">
          <div className="backup-action-card">
            <h3>User Accounts ({usersData.length})</h3>
            <div className="rbac-user-list">
              {usersData.map((u) => (
                <div
                  key={u.id}
                  className={`rbac-user-item ${Number(selectedUserId) === Number(u.id) ? "active" : ""}`}
                  onClick={() => handleSelectUser(u)}
                >
                  <div>
                    <strong>{u.fullName || u.email}</strong>
                    <div className="muted-copy" style={{ fontSize: "12px" }}>
                      {u.email} · {u.staffCategory || u.role || "Pending"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <span className={`drive-status-pill ${u.disabled ? "disconnected" : "connected"}`}>
                      {u.disabled ? "Disabled" : "Active"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="backup-action-card">
            {selectedUser ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <div>
                    <h3>{selectedUser.fullName || selectedUser.email}</h3>
                    <p className="muted-copy">{selectedUser.email} · Primary role: {selectedUser.role || "pending"}</p>
                  </div>
                  <button
                    type="button"
                    className="filter-btn"
                    onClick={() => handleToggleUserStatus(selectedUser)}
                  >
                    {selectedUser.disabled ? (<><ErpIcon name="checkCircle" /> Activate User</>) : (<><ErpIcon name="ban" /> Deactivate User</>)}
                  </button>
                </div>

                <div style={{ marginTop: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span className="drive-meta-label">
                      Assigned Roles ({selectedUser.hasExplicitRoles ? "Custom Admin Assignment" : "Default Role Active"})
                    </span>
                    {!selectedUser.isSuperAdmin ? (
                      <button
                        type="button"
                        className="filter-btn"
                        style={{ padding: "4px 10px", fontSize: "12px" }}
                        onClick={() => setEditRoleIds([])}
                      >
                        <ErpIcon name="ban" /> Clear All Roles (Zero Access)
                      </button>
                    ) : null}
                  </div>
                  <div className="rbac-chip-grid">
                    {roles.map((r) => {
                      const checked = editRoleIds.includes(r.id);
                      return (
                        <label key={r.id} className={`rbac-role-chip ${checked ? "checked" : ""}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setEditRoleIds((prev) => [...prev, r.id]);
                              else setEditRoleIds((prev) => prev.filter((id) => id !== r.id));
                            }}
                          />
                          <span>{r.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ marginTop: "14px" }}>
                  <span className="drive-meta-label">Individual User Overrides (Explicit Deny overrides Role Allow)</span>
                  <div className="rbac-override-add">
                    <select
                      value={overrideDraft.moduleKey}
                      onChange={(e) => setOverrideDraft((p) => ({ ...p, moduleKey: e.target.value }))}
                    >
                      {modules.map((m) => (
                        <option key={m.key} value={m.key}>{m.name}</option>
                      ))}
                    </select>
                    <select
                      value={overrideDraft.action}
                      onChange={(e) => setOverrideDraft((p) => ({ ...p, action: e.target.value }))}
                    >
                      {MATRIX_ACTIONS.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                    <select
                      value={overrideDraft.effect}
                      onChange={(e) => setOverrideDraft((p) => ({ ...p, effect: e.target.value }))}
                    >
                      <option value="deny">Deny</option>
                      <option value="allow">Allow</option>
                    </select>
                    <button
                      type="button"
                      className="filter-btn"
                      onClick={() => {
                        setEditOverrides((prev) => [
                          ...prev.filter(
                            (o) => !(o.moduleKey === overrideDraft.moduleKey && o.action === overrideDraft.action)
                          ),
                          { ...overrideDraft }
                        ]);
                      }}
                    >
                      + Add Override
                    </button>
                  </div>

                  {editOverrides.length > 0 ? (
                    <div className="rbac-overrides-list">
                      {editOverrides.map((o, idx) => (
                        <div key={`${o.moduleKey}-${o.action}-${idx}`} className="rbac-override-row">
                          <span>
                            <strong>{o.effect.toUpperCase()}</strong> — {o.moduleKey} ({o.action})
                          </span>
                          <button
                            type="button"
                            className="filter-btn"
                            onClick={() => setEditOverrides((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-copy" style={{ fontSize: "12px", marginTop: "6px" }}>No user overrides set.</p>
                  )}
                </div>

                <div style={{ marginTop: "14px" }}>
                  <button type="button" className="save-row-btn" onClick={handleSaveUserPermissions}>
                    <ErpIcon name="save" /> Save User Roles & Overrides
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {!loading && subTab === "matrix" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <form onSubmit={handleCreateRole} className="backup-action-card" style={{ gap: "10px" }}>
            <h3>Create Custom Role</h3>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="Role name (e.g. Sales Manager)"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Description"
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
              />
              <button type="submit" className="save-row-btn">+ Create Role</button>
            </div>
          </form>

          <div className="backup-action-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                <strong>Editing Role:</strong>
                <select
                  value={selectedRoleId || ""}
                  onChange={(e) => setSelectedRoleId(Number(e.target.value))}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.isSystem ? "(System)" : "(Custom)"}
                    </option>
                  ))}
                </select>
                {selectedRole && !selectedRole.isSystem ? (
                  <button type="button" className="filter-btn" onClick={() => handleDeleteRole(selectedRole)}>
                    <ErpIcon name="trash" /> Delete Role
                  </button>
                ) : null}
              </div>
              <button type="button" className="save-row-btn" onClick={handleSaveRoleMatrix}>
                <ErpIcon name="save" /> Save Matrix for Role
              </button>
            </div>

            <div style={{ overflowX: "auto", marginTop: "12px" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    {MATRIX_ACTIONS.map((a) => (
                      <th key={a} style={{ textAlign: "center", textTransform: "capitalize" }}>
                        {a.replace("_", " ")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {modules.map((m) => (
                    <tr key={m.key}>
                      <td><strong>{m.name}</strong></td>
                      {MATRIX_ACTIONS.map((a) => {
                        const checked = rolePermissions.some(
                          (rp) =>
                            Number(rp.roleId) === Number(selectedRoleId) &&
                            rp.moduleKey === m.key &&
                            rp.action === a
                        );
                        return (
                          <td key={a} style={{ textAlign: "center" }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMatrixPermission(m.key, a)}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!loading && subTab === "modules" && (
        <div className="backup-action-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h3>Enable / Disable Modules per Company</h3>
              <p className="muted-copy">Disabling a module hides it and blocks access without deleting any stored records.</p>
            </div>
            <select
              value={moduleCompanyId}
              onChange={(e) => setModuleCompanyId(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="rbac-modules-grid">
            {modules.map((m) => {
              const row = companyModules.find(
                (cm) => Number(cm.companyId) === Number(moduleCompanyId) && cm.moduleKey === m.key
              );
              const enabled = row ? row.enabled !== false : true;
              return (
                <label key={m.key} className="rbac-module-toggle">
                  <div>
                    <strong>{m.name}</strong>
                    <div className="muted-copy" style={{ fontSize: "11px" }}>{m.category}</div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={m.key === "settings"}
                    checked={enabled}
                    onChange={(e) => handleToggleCompanyModule(m.key, e.target.checked)}
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {!loading && subTab === "audit" && (
        <div className="backup-action-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <h3>Server Audit Log (Read-Only)</h3>
            <div style={{ display: "flex", gap: "8px" }}>
              <select
                value={auditModuleFilter}
                onChange={(e) => {
                  setAuditModuleFilter(e.target.value);
                  handleReloadAudit(e.target.value);
                }}
              >
                <option value="">All Modules</option>
                {modules.map((m) => (
                  <option key={m.key} value={m.key}>{m.name}</option>
                ))}
              </select>
              <button type="button" className="filter-btn" onClick={() => handleReloadAudit()}>
                ↻ Refresh
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto", marginTop: "12px" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Module</th>
                  <th>Action</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length ? (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{new Date(log.createdAt).toLocaleString()}</td>
                      <td>{log.actorEmail}</td>
                      <td>{log.moduleKey}</td>
                      <td><strong>{log.action}</strong></td>
                      <td>{log.summary}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", color: "var(--muted)" }}>
                      No audit events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
