import { useEffect, useState } from "react";
import { authFetch } from "./authFetch.js";
import MasterDataWorkspace from "./MasterDataWorkspace";
import CompanyProfileWorkspace from "./CompanyProfileWorkspace";

export default function SettingsWorkspace({
  inventory = [],
  billing = [],
  selectedCompanyInfo = null,
  role = "admin",
  isAdmin = false,
  API_URL = "/api",
  handleAction,
  SectionCard,
  initialTab = "company",
  driveOAuthNotice = null
}) {
  const [activeTab, setActiveTab] = useState(initialTab || "company"); // 'company' | 'master-data' | 'users' | 'backup' | 'preferences'
  const [restoreFile, setRestoreFile] = useState(null);
  const [restoreMessage, setRestoreMessage] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);

  const [driveStatus, setDriveStatus] = useState(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveFeedback, setDriveFeedback] = useState(() => {
    if (!driveOAuthNotice) return "";
    if (driveOAuthNotice.status === "connected") {
      return "✅ Google Drive connected successfully! Project files and cloud backups will now save to this Gmail account.";
    }
    return `❌ Google Drive connection did not finish (${driveOAuthNotice.reason || "cancelled"}).`;
  });

  const loadDriveStatus = async () => {
    if (!isAdmin && role !== "admin") return;
    try {
      const res = await authFetch(`${API_URL}/integrations/google-drive/status`);
      if (res.ok) {
        setDriveStatus(await res.json());
      }
    } catch {
      // Keep UI resilient if status fetch fails temporarily
    }
  };

  useEffect(() => {
    if (activeTab === "backup" && (isAdmin || role === "admin")) {
      loadDriveStatus();
    }
  }, [activeTab, API_URL, isAdmin, role]);

  const handleConnectGoogleDrive = async () => {
    setDriveBusy(true);
    setDriveFeedback("");
    try {
      const res = await authFetch(`${API_URL}/integrations/google-drive/auth-url`);
      const data = await res.json();
      if (!res.ok || !data.authUrl) {
        throw new Error(data.message || "Could not start Google Drive connection.");
      }
      window.location.assign(data.authUrl);
    } catch (err) {
      setDriveFeedback(`❌ ${err.message}`);
      setDriveBusy(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    if (!window.confirm("Disconnect this Gmail account from Edukkit ERP Google Drive backup & project sync?")) {
      return;
    }
    setDriveBusy(true);
    setDriveFeedback("");
    try {
      const res = await authFetch(`${API_URL}/integrations/google-drive/disconnect`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to disconnect Google Drive.");
      }
      if (data.status) setDriveStatus(data.status);
      else await loadDriveStatus();
      setDriveFeedback("Google Drive account disconnected. You can connect another Gmail anytime.");
    } catch (err) {
      setDriveFeedback(`❌ ${err.message}`);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleBackupToGoogleDrive = async () => {
    setDriveBusy(true);
    setDriveFeedback("");
    try {
      const res = await authFetch(`${API_URL}/integrations/google-drive/backup`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Google Drive backup failed.");
      }
      if (data.status) setDriveStatus(data.status);
      else await loadDriveStatus();
      setDriveFeedback(`✅ Uploaded ${data.fileName || "database backup"} to Google Drive!`);
    } catch (err) {
      setDriveFeedback(`❌ ${err.message}`);
    } finally {
      setDriveBusy(false);
    }
  };

  // Admin access check
  if (!isAdmin && role !== "admin") {
    return (
      <SectionCard title="Settings & Administration" kicker="Restricted Access">
        <div className="radar-empty-state" style={{ padding: "40px 20px" }}>
          <span style={{ fontSize: "36px" }}>🔒</span>
          <h3 style={{ marginTop: "12px", color: "var(--ink)" }}>Administrator Access Required</h3>
          <p className="muted-copy" style={{ maxWidth: "450px", margin: "8px auto 0" }}>
            You do not have administrative permissions to view or configure ERP Settings. Please contact a system administrator.
          </p>
        </div>
      </SectionCard>
    );
  }

  // Handle Backup Export Download
  const handleExportBackup = async () => {
    try {
      const response = await authFetch(`${API_URL}/admin/export`);
      if (!response.ok) {
        throw new Error("Backup export failed. Please log in again and retry.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `erms_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      window.alert(error.message || "Backup export failed.");
    }
  };

  // Handle Backup Import Restore
  const handleRestoreBackup = async (e) => {
    e.preventDefault();
    if (!restoreFile) {
      setRestoreMessage("Please select a valid JSON backup file.");
      return;
    }

    if (!window.confirm("⚠️ WARNING: Restoring backup data will overwrite current system records. Do you want to proceed?")) {
      return;
    }

    setIsRestoring(true);
    setRestoreMessage("");

    try {
      const text = await restoreFile.text();
      const jsonData = JSON.parse(text);

      const response = await authFetch(`${API_URL}/admin/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jsonData)
      });

      const resData = await response.json();

      if (response.ok) {
        setRestoreMessage("✅ System backup restored successfully! Reloading...");
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        setRestoreMessage(`❌ Restore failed: ${resData.message || "Invalid file format."}`);
      }
    } catch (err) {
      setRestoreMessage(`❌ Restore failed: ${err.message}`);
    } finally {
      setIsRestoring(false);
    }
  };

  const navItems = [
    { id: "company", icon: "🏢", label: "Company Profile", tag: "Active" },
    { id: "master-data", icon: "🏷️", label: "Master Data", tag: "Active" },
    { id: "users", icon: "👥", label: "User Management", tag: "Phase 4.3" },
    { id: "backup", icon: "💾", label: "Backup & Restore", tag: "Active" },
    { id: "preferences", icon: "⚙️", label: "System Preferences", tag: "Phase 4.5" }
  ];

  return (
    <div className="settings-workspace">
      {/* 1. Header Bar */}
      <div className="inventory-header-bar">
        <div>
          <span className="inventory-kicker">ERP Administration & Configuration</span>
          <h2 className="inventory-title">Settings Desk</h2>
        </div>
        <div className="settings-breadcrumb">
          <span>Settings</span>
          <span>/</span>
          <strong>{navItems.find((n) => n.id === activeTab)?.label}</strong>
        </div>
      </div>

      {/* 2. Main 2-Column Grid Layout */}
      <div className="settings-grid-layout">
        {/* Left Navigation Sidebar */}
        <div className="settings-sidebar-card">
          <div className="settings-sidebar-header">
            <span className="radar-kicker">Configuration Menu</span>
            <h3>ERP Settings</h3>
          </div>

          <nav className="settings-nav-list">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item ${activeTab === item.id ? "active" : ""}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="nav-item-icon">{item.icon}</span>
                <span className="nav-item-label">{item.label}</span>
                <span className={`nav-item-tag ${item.tag === "Active" ? "active-tag" : ""}`}>
                  {item.tag}
                </span>
              </button>
            ))}
          </nav>
        </div>

        {/* Right Content Area */}
        <div className="settings-content-card">
          {/* TAB 1: Company Profile (ACTIVE MODULE) */}
          {activeTab === "company" && (
            <CompanyProfileWorkspace
              selectedCompanyInfo={selectedCompanyInfo}
              handleAction={handleAction}
              isAdmin={isAdmin}
              role={role}
            />
          )}

          {/* TAB 2: Master Data (ACTIVE MODULE) */}
          {activeTab === "master-data" && (
            <MasterDataWorkspace inventory={inventory} billing={billing} API_URL={API_URL} />
          )}

          {/* TAB 3: User Management */}
          {activeTab === "users" && (
            <div className="settings-section-view">
              <div className="section-title-wrap">
                <span className="radar-kicker">RBAC & Access Control</span>
                <h2>👥 User Management</h2>
                <p className="section-sub">Manage ERP users, permissions and roles.</p>
              </div>

              <div className="settings-placeholder-card">
                <div className="placeholder-badge">Phase 4.3 • Coming Soon</div>
                <h3>Role-Based Access Control (RBAC)</h3>
                <p>
                  User Management will enable administrators to invite team members, assign granular module permissions, configure roles (Admin, Manager, Technician, Staff), and monitor system activity logs.
                </p>

                <div className="settings-preview-box">
                  <h4>Upcoming Security & Access Features:</h4>
                  <ul>
                    <li>👥 <strong>User Account Directory & Invite Management</strong></li>
                    <li>🛡️ <strong>Role Assignment</strong> (Super Admin, Manager, Technician, Staff)</li>
                    <li>🔒 <strong>Module-Level Permissions</strong> (Accounting, Billing, Inventory, Projects)</li>
                    <li>📜 <strong>User Audit Logs & Login Session Tracking</strong></li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Backup & Restore (ACTIVE FUNCTIONAL TAB) */}
          {activeTab === "backup" && (
            <div className="settings-section-view">
              <div className="section-title-wrap">
                <span className="radar-kicker">System Maintenance & Cloud Sync</span>
                <h2>💾 Backup & Restore</h2>
                <p className="section-sub">Connect a Google Drive account for cloud backups & Project Vault files, or download/restore JSON snapshots.</p>
              </div>

              {/* Google Drive Account Connection & Cloud Backup */}
              <div className="drive-connect-card">
                <div className="drive-connect-head">
                  <div>
                    <span className="radar-kicker">Google Drive Cloud Storage</span>
                    <h3>☁️ Connected Gmail / Google Drive</h3>
                    <p className="muted-copy">
                      Automatically saves Project Vault files and full ERP JSON backups into <strong>Edukkit ERP</strong> on the connected Gmail&apos;s Drive.
                    </p>
                  </div>
                  <span className={`drive-status-pill ${driveStatus?.configured ? "connected" : "disconnected"}`}>
                    {driveStatus?.source === "settings"
                      ? `Connected: ${driveStatus.connectedEmail || "Gmail"}`
                      : driveStatus?.source === "env"
                        ? "Connected via Server Env"
                        : "Not Connected"}
                  </span>
                </div>

                {driveFeedback ? (
                  <div className="drive-feedback-banner" role="status">
                    {driveFeedback}
                  </div>
                ) : null}

                {driveStatus?.source === "settings" ? (
                  <div className="drive-connected-body">
                    <div className="drive-meta-grid">
                      <div>
                        <span className="drive-meta-label">Connected Gmail</span>
                        <strong>{driveStatus.connectedEmail || "Google Account"}</strong>
                      </div>
                      <div>
                        <span className="drive-meta-label">Last Cloud Backup</span>
                        <strong>
                          {driveStatus.lastBackupAt
                            ? new Date(driveStatus.lastBackupAt).toLocaleString()
                            : "No cloud backup uploaded yet"}
                        </strong>
                      </div>
                    </div>

                    <div className="drive-links-row">
                      {driveStatus.rootFolderUrl ? (
                        <a href={driveStatus.rootFolderUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          📁 Open Drive Folder (Edukkit ERP)
                        </a>
                      ) : null}
                      {driveStatus.backupsFolderUrl ? (
                        <a href={driveStatus.backupsFolderUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          🗄️ Backups Folder
                        </a>
                      ) : null}
                      {driveStatus.projectsFolderUrl ? (
                        <a href={driveStatus.projectsFolderUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          🛠️ Projects Folder
                        </a>
                      ) : null}
                      {driveStatus.lastBackupUrl ? (
                        <a href={driveStatus.lastBackupUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          📄 Latest Backup File
                        </a>
                      ) : null}
                    </div>

                    <div className="drive-btn-row">
                      <button
                        type="button"
                        className="save-row-btn"
                        disabled={driveBusy}
                        onClick={handleBackupToGoogleDrive}
                      >
                        {driveBusy ? "Working..." : "☁️ Backup to Google Drive Now"}
                      </button>
                      <button
                        type="button"
                        className="filter-btn"
                        disabled={driveBusy || !driveStatus.oauthClientConfigured}
                        onClick={handleConnectGoogleDrive}
                      >
                        🔄 Switch Gmail Account
                      </button>
                      <button
                        type="button"
                        className="cancel-row-btn"
                        disabled={driveBusy}
                        onClick={handleDisconnectGoogleDrive}
                        style={{ background: "#fef2f2", color: "#dc2626", borderColor: "#fca5a5" }}
                      >
                        🔌 Disconnect
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="drive-disconnected-body">
                    {driveStatus && !driveStatus.oauthClientConfigured ? (
                      <div className="drive-setup-hint">
                        Add <code>GOOGLE_DRIVE_CLIENT_ID</code> and <code>GOOGLE_DRIVE_CLIENT_SECRET</code> in your server <code>.env</code> / Vercel Environment Variables once, then click <strong>Connect Google Drive</strong> to pick any Gmail account.
                      </div>
                    ) : null}

                    <div className="drive-btn-row">
                      <button
                        type="button"
                        className="save-row-btn"
                        disabled={driveBusy || (driveStatus && !driveStatus.oauthClientConfigured)}
                        onClick={handleConnectGoogleDrive}
                      >
                        {driveBusy ? "Opening Google..." : "🔗 Connect Google Drive"}
                      </button>
                      {driveStatus?.configured && driveStatus?.source === "env" ? (
                        <button
                          type="button"
                          className="filter-btn"
                          disabled={driveBusy}
                          onClick={handleBackupToGoogleDrive}
                        >
                          ☁️ Backup via Env Drive Now
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>

              <div className="backup-card-grid">
                {/* Download Backup */}
                <div className="backup-action-card">
                  <div className="backup-card-icon">📥</div>
                  <div>
                    <h3>Download System Backup</h3>
                    <p>Export a full JSON database snapshot containing all companies, inventory, billing, accounting, staff, and project records.</p>
                  </div>
                  <button
                    type="button"
                    className="save-row-btn"
                    onClick={handleExportBackup}
                    style={{ width: "100%", marginTop: "12px" }}
                  >
                    📥 Download Backup (.JSON)
                  </button>
                </div>

                {/* Restore System Data */}
                <div className="backup-action-card">
                  <div className="backup-card-icon">📤</div>
                  <div>
                    <h3>Restore System Data</h3>
                    <p>Upload a previously exported ERP JSON backup file to restore database records.</p>
                  </div>

                  <form onSubmit={handleRestoreBackup} className="backup-restore-form">
                    <input
                      type="file"
                      accept=".json"
                      onChange={(e) => setRestoreFile(e.target.files[0])}
                      className="backup-file-input"
                    />

                    {restoreMessage ? (
                      <p className="restore-status-message">{restoreMessage}</p>
                    ) : null}

                    <button
                      type="submit"
                      className="cancel-row-btn"
                      disabled={!restoreFile || isRestoring}
                      style={{ width: "100%", marginTop: "12px", background: "#fef2f2", color: "#dc2626", borderColor: "#fca5a5" }}
                    >
                      {isRestoring ? "Restoring..." : "📤 Restore System Backup"}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: System Preferences */}
          {activeTab === "preferences" && (
            <div className="settings-section-view">
              <div className="section-title-wrap">
                <span className="radar-kicker">System Configuration</span>
                <h2>⚙️ System Preferences</h2>
                <p className="section-sub">Future system-wide settings including theme, language, notifications and regional settings.</p>
              </div>

              <div className="settings-placeholder-card">
                <div className="placeholder-badge">Phase 4.5 • Coming Soon</div>
                <h3>System Preference Controls</h3>
                <p>
                  System Preferences will control global ERP behaviors, UI themes, localization, regional currency formatting, and automated notification channels.
                </p>

                <div className="settings-preview-box">
                  <h4>Upcoming Preference Settings:</h4>
                  <ul>
                    <li>🎨 <strong>ERP UI Theme</strong> (Glassmorphism Dark / Premium Light / System Default)</li>
                    <li>🌐 <strong>Language & Localization Settings</strong></li>
                    <li>🔔 <strong>System & Low Stock Notification Rules</strong></li>
                    <li>🌍 <strong>Regional Date, Timezone & Currency Formatting</strong></li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
