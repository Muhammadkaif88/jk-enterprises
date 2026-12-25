import ErpIcon from "../components/ErpIcon";
import { useEffect, useState } from "react";
import { authFetch } from "../authFetch.js";

export default function SystemPreferencesWorkspace({ API_URL = "/api" }) {
  const [settings, setSettings] = useState({
    recycleBinRetentionDays: 10,
    currency: "INR",
    dateFormat: "DD/MM/YYYY",
    invoicePrefix: "INV-",
    quotationPrefix: "QTN-",
    customerPrefix: "CUST-",
    productPrefix: "PRD-",
    timezone: "Asia/Kolkata"
  });
  const [backupHistory, setBackupHistory] = useState([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadData = async () => {
    try {
      const [sRes, bRes] = await Promise.all([
        authFetch(`${API_URL}/rbac/settings`),
        authFetch(`${API_URL}/rbac/backup-history`)
      ]);
      if (sRes.ok) {
        const sData = await sRes.json();
        setSettings((prev) => ({ ...prev, ...sData }));
      }
      if (bRes.ok) {
        setBackupHistory(await bRes.json());
      }
    } catch {
      // Keep defaults on error
    }
  };

  useEffect(() => {
    loadData();
  }, [API_URL]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const res = await authFetch(`${API_URL}/rbac/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to save system preferences.");
      setSettings((prev) => ({ ...prev, ...data }));
      setMessage("System preferences and retention rules saved.");
    } catch (err) {
      setMessage(`${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-section-view">
      <div className="section-title-wrap">
        <span className="radar-kicker">Global Configuration & Retention</span>
        <h2><ErpIcon name="settings" /> System Preferences</h2>
        <p className="section-sub">
          Configure Recycle Bin retention period, ID prefixes, regional formats, and view verified backup history.
        </p>
      </div>

      <form onSubmit={handleSave} className="backup-action-card" style={{ marginTop: "16px" }}>
        <h3>Global & Recycle Bin Settings</h3>
        <div className="form-group-grid">
          <div className="form-group">
            <label>Recycle Bin Retention (Days)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={settings.recycleBinRetentionDays}
              onChange={(e) => setSettings((p) => ({ ...p, recycleBinRetentionDays: Number(e.target.value) }))}
            />
          </div>
          <div className="form-group">
            <label>Currency</label>
            <input
              type="text"
              value={settings.currency}
              onChange={(e) => setSettings((p) => ({ ...p, currency: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Date Format</label>
            <select
              value={settings.dateFormat}
              onChange={(e) => setSettings((p) => ({ ...p, dateFormat: e.target.value }))}
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>
          <div className="form-group">
            <label>Timezone</label>
            <input
              type="text"
              value={settings.timezone}
              onChange={(e) => setSettings((p) => ({ ...p, timezone: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Customer ID Prefix</label>
            <input
              type="text"
              value={settings.customerPrefix}
              onChange={(e) => setSettings((p) => ({ ...p, customerPrefix: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Quotation Prefix</label>
            <input
              type="text"
              value={settings.quotationPrefix}
              onChange={(e) => setSettings((p) => ({ ...p, quotationPrefix: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Product ID Prefix</label>
            <input
              type="text"
              value={settings.productPrefix}
              onChange={(e) => setSettings((p) => ({ ...p, productPrefix: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Invoice Prefix</label>
            <input
              type="text"
              value={settings.invoicePrefix}
              onChange={(e) => setSettings((p) => ({ ...p, invoicePrefix: e.target.value }))}
            />
          </div>
        </div>

        {message ? <p className="restore-status-message">{message}</p> : null}

        <div>
          <button type="submit" className="save-row-btn" disabled={saving}>
            {saving ? "Saving..." : (<><ErpIcon name="save" /> Save System Preferences</>)}
          </button>
        </div>
      </form>

      <div className="backup-action-card" style={{ marginTop: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h3>Verified Backup History</h3>
            <p className="muted-copy">Automatic log of manual downloads and Google Drive cloud snapshots with SHA-256 checksums.</p>
          </div>
          <button type="button" className="filter-btn" onClick={loadData}>↻ Refresh</button>
        </div>

        <div style={{ overflowX: "auto", marginTop: "8px" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Status</th>
                <th>Destination</th>
                <th>SHA-256 (Short)</th>
              </tr>
            </thead>
            <tbody>
              {backupHistory.length ? (
                backupHistory.map((b) => (
                  <tr key={b.id}>
                    <td>{new Date(b.createdAt).toLocaleString()}</td>
                    <td>{b.backupType}</td>
                    <td><span className="drive-status-pill connected">{b.status}</span></td>
                    <td>{b.storageRef}</td>
                    <td><code>{String(b.checksumSha256 || "").slice(0, 14)}…</code></td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", color: "var(--muted)" }}>
                    No backups recorded yet. Download a backup or click Backup to Google Drive in Backup & Restore.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
