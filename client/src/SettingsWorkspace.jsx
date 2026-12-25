import ErpIcon from "./components/ErpIcon";
import { useEffect, useState } from "react";
import { authFetch } from "./authFetch.js";
import MasterDataWorkspace from "./MasterDataWorkspace";
import CompanyProfileWorkspace from "./CompanyProfileWorkspace";
import UserRolePermissionsWorkspace from "./settings/UserRolePermissionsWorkspace";
import SystemPreferencesWorkspace from "./settings/SystemPreferencesWorkspace";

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
      return "Google Drive connected successfully! Project files and cloud backups will now save to this Gmail account.";
    }
    return `Google Drive connection did not finish (${driveOAuthNotice.reason || "cancelled"}).`;
  });

  const [browserScan, setBrowserScan] = useState({ customers: 0, payments: 0, stock: 0, ledger: 0 });
  const [migratingBrowser, setMigratingBrowser] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState("");

  const scanBrowserLocalData = () => {
    try {
      let customers = 0;
      let payments = 0;
      let stock = 0;
      let ledger = 0;
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) || "";
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!Array.isArray(parsed)) continue;
        if (key.startsWith("erp_customer_store_")) customers += parsed.length;
        else if (key.startsWith("erp_payment_store_")) payments += parsed.length;
        else if (key === "erp_inventory_stock_logs" || key.startsWith("erp_stock_history_")) stock += parsed.length;
        else if (key.startsWith("erp_accounting_ledger_")) ledger += parsed.length;
      }
      setBrowserScan({ customers, payments, stock, ledger });
    } catch {
      // Ignore storage access errors
    }
  };

  useEffect(() => {
    if (activeTab === "backup") {
      scanBrowserLocalData();
    }
  }, [activeTab]);

  const handleMigrateBrowserData = async () => {
    setMigratingBrowser(true);
    setMigrationMessage("");
    try {
      const defaultCompanyId = selectedCompanyInfo?.id || 1;
      let importedCustomers = 0;
      let importedPayments = 0;
      let importedStock = 0;
      let importedLedger = 0;

      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) || "";
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!Array.isArray(parsed) || parsed.length === 0) continue;

        if (key.startsWith("erp_customer_store_")) {
          const suffix = key.replace("erp_customer_store_", "");
          const companyId = Number(suffix) || defaultCompanyId;
          const res = await authFetch(`${API_URL}/customers/import-browser`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ companyId, customers: parsed })
          });
          if (res.ok) importedCustomers += (await res.json()).importedCount || 0;
        } else if (key.startsWith("erp_payment_store_")) {
          const suffix = key.replace("erp_payment_store_", "");
          const companyId = Number(suffix) || defaultCompanyId;
          const res = await authFetch(`${API_URL}/payments/import-browser`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ companyId, payments: parsed })
          });
          if (res.ok) importedPayments += (await res.json()).importedCount || 0;
        } else if (key === "erp_inventory_stock_logs" || key.startsWith("erp_stock_history_")) {
          const suffix = key.startsWith("erp_stock_history_") ? key.replace("erp_stock_history_", "") : "";
          const companyId = Number(suffix) || defaultCompanyId;
          const res = await authFetch(`${API_URL}/stock-movements/import-browser`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ companyId, movements: parsed })
          });
          if (res.ok) importedStock += (await res.json()).importedCount || 0;
        } else if (key.startsWith("erp_accounting_ledger_")) {
          const suffix = key.replace("erp_accounting_ledger_", "");
          const companyId = Number(suffix) || defaultCompanyId;
          const res = await authFetch(`${API_URL}/accounting-ledger/import-browser`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ companyId, entries: parsed })
          });
          if (res.ok) importedLedger += (await res.json()).importedCount || 0;
        }
      }

      setMigrationMessage(
        `Browser data synced to server: ${importedCustomers} customers, ${importedPayments} payments, ${importedStock} stock logs, ${importedLedger} ledger entries imported (duplicates skipped automatically).`
      );
    } catch (err) {
      setMigrationMessage(`Browser migration failed: ${err.message}`);
    } finally {
      setMigratingBrowser(false);
    }
  };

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
      setDriveFeedback(`${err.message}`);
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
      setDriveFeedback(`${err.message}`);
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
      setDriveFeedback(`Uploaded ${data.fileName || "database backup"} to Google Drive!`);
    } catch (err) {
      setDriveFeedback(`${err.message}`);
    } finally {
      setDriveBusy(false);
    }
  };

  // Admin access check
  if (!isAdmin && role !== "admin") {
    return (
      <SectionCard title="Settings & Administration" kicker="Restricted Access">
        <div className="radar-empty-state" style={{ padding: "40px 20px" }}>
          <span style={{ fontSize: "36px" }}><ErpIcon name="lock" /></span>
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

    if (!window.confirm("WARNING: Restoring backup data will overwrite current system records. Do you want to proceed?")) {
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
        setRestoreMessage("System backup restored successfully! Reloading...");
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        setRestoreMessage(`Restore failed: ${resData.message || "Invalid file format."}`);
      }
    } catch (err) {
      setRestoreMessage(`Restore failed: ${err.message}`);
    } finally {
      setIsRestoring(false);
    }
  };

  const navItems = [
    { id: "company", icon: "building", label: "Company Profile", tag: "Active" },
    { id: "master-data", icon: "tag", label: "Master Data", tag: "Active" },
    { id: "users", icon: "users", label: "Users & RBAC", tag: "Active" },
    { id: "backup", icon: "save", label: "Backup & Restore", tag: "Active" },
    { id: "preferences", icon: "settings", label: "System Preferences", tag: "Active" }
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
                <span className="nav-item-icon"><ErpIcon name={item.icon} size={16} /></span>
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

          {/* TAB 3: User Management & Dynamic RBAC */}
          {activeTab === "users" && <UserRolePermissionsWorkspace API_URL={API_URL} />}

          {/* TAB 4: Backup & Restore (ACTIVE FUNCTIONAL TAB) */}
          {activeTab === "backup" && (
            <div className="settings-section-view">
              <div className="section-title-wrap">
                <span className="radar-kicker">System Maintenance & Cloud Sync</span>
                <h2><ErpIcon name="save" /> Backup & Restore</h2>
                <p className="section-sub">Connect a Google Drive account for cloud backups & Project Vault files, or download/restore JSON snapshots.</p>
              </div>

              {/* Google Drive Account Connection & Cloud Backup */}
              <div className="drive-connect-card">
                <div className="drive-connect-head">
                  <div>
                    <span className="radar-kicker">Google Drive Cloud Storage</span>
                    <h3><ErpIcon name="cloud" /> Connected Gmail / Google Drive</h3>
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
                          <ErpIcon name="folder" /> Open Drive Folder (Edukkit ERP)
                        </a>
                      ) : null}
                      {driveStatus.backupsFolderUrl ? (
                        <a href={driveStatus.backupsFolderUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          <ErpIcon name="database" /> Backups Folder
                        </a>
                      ) : null}
                      {driveStatus.projectsFolderUrl ? (
                        <a href={driveStatus.projectsFolderUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          <ErpIcon name="wrench" /> Projects Folder
                        </a>
                      ) : null}
                      {driveStatus.lastBackupUrl ? (
                        <a href={driveStatus.lastBackupUrl} target="_blank" rel="noreferrer" className="filter-btn">
                          <ErpIcon name="file" /> Latest Backup File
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
                        {driveBusy ? "Working..." : (<><ErpIcon name="cloud" /> Backup to Google Drive Now</>)}
                      </button>
                      <button
                        type="button"
                        className="filter-btn"
                        disabled={driveBusy || !driveStatus.oauthClientConfigured}
                        onClick={handleConnectGoogleDrive}
                      >
                        <ErpIcon name="refresh" /> Switch Gmail Account
                      </button>
                      <button
                        type="button"
                        className="cancel-row-btn"
                        disabled={driveBusy}
                        onClick={handleDisconnectGoogleDrive}
                        style={{ background: "#fef2f2", color: "#dc2626", borderColor: "#fca5a5" }}
                      >
                        <ErpIcon name="plug" /> Disconnect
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
                        {driveBusy ? "Opening Google..." : (<><ErpIcon name="link" /> Connect Google Drive</>)}
                      </button>
                      {driveStatus?.configured && driveStatus?.source === "env" ? (
                        <button
                          type="button"
                          className="filter-btn"
                          disabled={driveBusy}
                          onClick={handleBackupToGoogleDrive}
                        >
                          <ErpIcon name="cloud" /> Backup via Env Drive Now
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>

              <div className="backup-card-grid">
                {/* Download Backup */}
                <div className="backup-action-card">
                  <div className="backup-card-icon"><ErpIcon name="download" /></div>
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
                    <ErpIcon name="download" /> Download Backup (.JSON)
                  </button>
                </div>

                {/* Restore System Data */}
                <div className="backup-action-card">
                  <div className="backup-card-icon"><ErpIcon name="upload" /></div>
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
                      {isRestoring ? "Restoring..." : (<><ErpIcon name="upload" /> Restore System Backup</>)}
                    </button>
                  </form>
                </div>
              </div>
              <div className="drive-connect-card" style={{ marginTop: "20px" }}>
                <div className="drive-connect-head">
                  <div>
                    <span className="radar-kicker">Phase A Data Migration (S8)</span>
                    <h3><ErpIcon name="smartphone" /> Migrate This Browser&apos;s Saved Data to Server</h3>
                    <p className="muted-copy">
                      Imports older customers, payment receipts, stock logs, and ledger entries stored in this browser&apos;s localStorage onto the shared server database safely without duplicates.
                    </p>
                  </div>
                </div>
                <div className="drive-links-row" style={{ marginTop: "4px" }}>
                  <span className="filter-btn">Customers found: {browserScan.customers}</span>
                  <span className="filter-btn">Payments found: {browserScan.payments}</span>
                  <span className="filter-btn">Stock logs found: {browserScan.stock}</span>
                  <span className="filter-btn">Ledger entries found: {browserScan.ledger}</span>
                </div>
                {migrationMessage ? (
                  <div className="drive-feedback-banner">{migrationMessage}</div>
                ) : null}
                <div className="drive-btn-row" style={{ marginTop: "4px" }}>
                  <button
                    type="button"
                    className="save-row-btn"
                    disabled={migratingBrowser}
                    onClick={handleMigrateBrowserData}
                  >
                    {migratingBrowser ? "Migrating..." : "⬆️ Migrate Browser Data to Server"}
                  </button>
                  <button type="button" className="filter-btn" onClick={scanBrowserLocalData}>
                    <ErpIcon name="search" /> Rescan Browser
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: System Preferences */}
          {activeTab === "preferences" && <SystemPreferencesWorkspace API_URL={API_URL} />}
        </div>
      </div>
    </div>
  );
}
