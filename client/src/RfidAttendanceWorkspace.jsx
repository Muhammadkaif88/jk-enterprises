import ErpIcon from "./components/ErpIcon";
import { useCallback, useEffect, useMemo, useState } from "react";

function buildEsp32Sketch({ apiUrl, deviceKey }) {
  const safeUrl = apiUrl || "https://YOUR-ERP-DOMAIN/api/staff-tracking/rfid/scan";
  const safeKey = deviceKey || "PASTE_YOUR_DEVICE_KEY_HERE";
  return `/*
 * EDUKKIT ERP - ESP32 + RC522 RFID Attendance Terminal
 * Wiring (ESP32 -> RC522 RFID Reader):
 *   3.3V -> 3V3 (NEVER connect RC522 to 5V!)
 *   GND  -> GND
 *   SDA  -> GPIO 5
 *   SCK  -> GPIO 18
 *   MOSI -> GPIO 23
 *   MISO -> GPIO 19
 *   RST  -> GPIO 4
 *   Buzzer (+) -> GPIO 15, (-) -> GND
 *
 * Libraries needed in Arduino IDE:
 *   1. MFRC522 by GithubCommunity
 *   2. ArduinoJson by Benoit Blanchon (v6 or v7)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ArduinoJson.h>

const char* WIFI_SSID = "YOUR_OFFICE_WIFI_NAME";
const char* WIFI_PASS = "YOUR_OFFICE_WIFI_PASSWORD";

const char* ERP_SCAN_URL = "${safeUrl}";
const char* DEVICE_API_KEY = "${safeKey}";

#define SS_PIN      5
#define RST_PIN     4
#define BUZZER_PIN  15

MFRC522 rfid(SS_PIN, RST_PIN);

void beepOk() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(120);
  digitalWrite(BUZZER_PIN, LOW);
}

void beepError() {
  for (int i = 0; i < 2; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(90);
    digitalWrite(BUZZER_PIN, LOW);
    delay(90);
  }
}

String readUidHex() {
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  SPI.begin();
  rfid.PCD_Init();
  Serial.println("RC522 Initialized");

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\\nConnected! IP: " + WiFi.localIP().toString());
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(50);
    return;
  }

  String cardUid = readUidHex();
  Serial.println("Tapped Card UID: " + cardUid);

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    String url = String(ERP_SCAN_URL);
    if (url.startsWith("https://")) {
      WiFiClientSecure client;
      client.setInsecure(); // Replace with Root CA in high-security deployments
      http.begin(client, url);
    } else {
      http.begin(url);
    }

    http.addHeader("Content-Type", "application/json");
    http.addHeader("x-rfid-device-key", DEVICE_API_KEY);

    StaticJsonDocument<128> reqDoc;
    reqDoc["cardUid"] = cardUid;
    String body;
    serializeJson(reqDoc, body);

    int code = http.POST(body);
    String resp = http.getString();
    Serial.printf("HTTP %d -> %s\\n", code, resp.c_str());

    if (code >= 200 && code < 300) {
      beepOk();
    } else {
      beepError();
    }
    http.end();
  } else {
    beepError();
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1500);
}
`;
}

export default function RfidAttendanceWorkspace({
  api,
  companies = [],
  selectedCompany = "all",
  isAdmin = false,
  canManageRfid = false,
  refreshAll,
  SectionCard
}) {
  const canEditRfid = Boolean(isAdmin || canManageRfid);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [config, setConfig] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Rules form
  const [rulesForm, setRulesForm] = useState({
    enabled: true,
    cooldownMinutes: 15,
    graceHour: 9,
    graceMinute: 30,
    allowLaterCheckoutUpdate: true
  });

  // New device form
  const [deviceName, setDeviceName] = useState("");
  const [deviceCompanyId, setDeviceCompanyId] = useState("all");
  const [latestGeneratedKey, setLatestGeneratedKey] = useState("");

  // Staff card mapping edits
  const [uidDrafts, setUidDrafts] = useState({});

  // Simulator
  const [simUid, setSimUid] = useState("");
  const [simResult, setSimResult] = useState(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("/staff-tracking/rfid/config");
      setConfig(data);
      if (data?.settings) {
        setRulesForm({
          enabled: data.settings.enabled !== false,
          cooldownMinutes: Number(data.settings.cooldownMinutes ?? 15),
          graceHour: Number(data.settings.graceHour ?? 9),
          graceMinute: Number(data.settings.graceMinute ?? 30),
          allowLaterCheckoutUpdate: data.settings.allowLaterCheckoutUpdate !== false
        });
      }
      const nextDrafts = {};
      (data?.staff || []).forEach((s) => {
        nextDrafts[s.id] = s.rfidUid || "";
      });
      setUidDrafts(nextDrafts);
    } catch (err) {
      setError(err.message || "Could not load RFID setup.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (expanded) {
      loadConfig();
    }
  }, [expanded, selectedCompany, loadConfig]);

  const scanEndpointUrl = useMemo(() => {
    if (typeof window === "undefined") return "/api/staff-tracking/rfid/scan";
    const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const base = isLocal ? "http://YOUR_PC_LAN_IP:4000/api" : `${window.location.origin}/api`;
    return `${base}/staff-tracking/rfid/scan`;
  }, []);

  const sketchCode = useMemo(
    () => buildEsp32Sketch({ apiUrl: scanEndpointUrl, deviceKey: latestGeneratedKey }),
    [scanEndpointUrl, latestGeneratedKey]
  );

  const handleSaveRules = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      await api("/staff-tracking/rfid/config", {
        method: "PUT",
        body: JSON.stringify({
          enabled: Boolean(rulesForm.enabled),
          cooldownMinutes: Number(rulesForm.cooldownMinutes || 0),
          graceHour: Number(rulesForm.graceHour || 0),
          graceMinute: Number(rulesForm.graceMinute || 0),
          allowLaterCheckoutUpdate: Boolean(rulesForm.allowLaterCheckoutUpdate)
        })
      });
      setNotice("RFID attendance rules saved.");
      await loadConfig();
    } catch (err) {
      setError(err.message || "Failed to save RFID rules.");
    }
  };

  const handleCreateDevice = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const res = await api("/staff-tracking/rfid/devices", {
        method: "POST",
        body: JSON.stringify({
          name: deviceName,
          companyId: deviceCompanyId === "all" ? null : Number(deviceCompanyId)
        })
      });
      setDeviceName("");
      setLatestGeneratedKey(res.deviceKey || "");
      setNotice(`Registered scanner "${res.device?.name}". Copy the device key below right now!`);
      await loadConfig();
    } catch (err) {
      setError(err.message || "Failed to register RFID scanner.");
    }
  };

  const handleDeleteDevice = async (id) => {
    if (!window.confirm("Revoke this RFID scanner key? The hardware will stop authenticating immediately.")) {
      return;
    }
    try {
      await api(`/staff-tracking/rfid/devices/${id}`, { method: "DELETE" });
      await loadConfig();
    } catch (err) {
      setError(err.message || "Failed to revoke scanner.");
    }
  };

  const handleAssignUid = async (staffId, overrideUid = null) => {
    setError("");
    setNotice("");
    const rfidUid = overrideUid !== null ? overrideUid : uidDrafts[staffId] || "";
    try {
      const res = await api("/staff-tracking/rfid/assign", {
        method: "PUT",
        body: JSON.stringify({ staffId, rfidUid })
      });
      setNotice(
        res.rfidUid
          ? `Assigned card ${res.rfidUid} to ${res.fullName}.`
          : `Cleared RFID card from ${res.fullName}.`
      );
      await loadConfig();
      await refreshAll(true);
    } catch (err) {
      setError(err.message || "Could not assign RFID UID.");
    }
  };

  const handleSimulateTap = async (e) => {
    e.preventDefault();
    setError("");
    setSimResult(null);
    try {
      const res = await api("/staff-tracking/rfid/simulate", {
        method: "POST",
        body: JSON.stringify({ cardUid: simUid })
      });
      setSimResult(res);
      await loadConfig();
      await refreshAll(true);
    } catch (err) {
      setError(err.message || "Simulated tap failed.");
      await loadConfig();
    }
  };

  const copyText = (text, label) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      setNotice(`${label} copied to clipboard.`);
    }
  };

  const downloadSketch = () => {
    const blob = new Blob([sketchCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "edukkit_rfid_attendance.ino";
    a.click();
    URL.revokeObjectURL(url);
  };

  const lastUnmapped = config?.settings?.lastUnmappedScan;

  return (
    <div className="rfid-setup-wrapper">
      <div className="rfid-toggle-bar">
        <div>
          <strong><ErpIcon name="radio" /> RFID Attendance Scanner Integration (ESP32 + RC522 / Manual Unified)</strong>
          <p className="muted-copy" style={{ margin: "2px 0 0", fontSize: "12.5px" }}>
            Connect office RFID hardware so staff card taps automatically log Check-in, Cooldown protection, and Check-out alongside manual clicks.
          </p>
        </div>
        <button
          type="button"
          className={expanded ? "cancel-row-btn" : "save-row-btn"}
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "Hide RFID Setup" : (<><ErpIcon name="radio" /> Configure RFID & Cards</>)}
        </button>
      </div>

      {expanded ? (
        <div className="section-stack" style={{ marginTop: "14px" }}>
          {error ? <div className="error-banner">{error}</div> : null}
          {notice ? <div className="alert">{notice}</div> : null}
          {loading && !config ? <p className="muted-copy">Loading RFID configuration...</p> : null}

          {lastUnmapped?.cardUid ? (
            <div className="loan-alerts-panel">
              <div className="loan-alerts-head" style={{ marginBottom: 0 }}>
                <div>
                  <strong>🆕 Unknown Card Tapped: <code>{lastUnmapped.cardUid}</code></strong>
                  <span className="muted-copy" style={{ marginLeft: "10px", fontSize: "12px" }}>
                    Scanner: {lastUnmapped.deviceName || "Office"} • Tap &ldquo;Use Tapped UID&rdquo; on any staff row below to link immediately.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => copyText(lastUnmapped.cardUid, "Card UID")}
                >
                  Copy UID
                </button>
              </div>
            </div>
          ) : null}

          {/* 1. Shift Rules & Cooldown */}
          <SectionCard title="1. Shift Grace Time & Anti-Bounce Rules" kicker="Unified Check-in / Check-out Logic">
            <form className="form-grid" onSubmit={handleSaveRules}>
              <div className="form-group">
                <label>RFID Scanning Status</label>
                <label className="loan-checkbox-inline">
                  <input
                    type="checkbox"
                    disabled={!canEditRfid}
                    checked={rulesForm.enabled}
                    onChange={(e) => setRulesForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                  />
                  <span>Accept Hardware RFID Scans</span>
                </label>
              </div>

              <div className="form-group">
                <label>Anti-Bounce Cooldown (Minutes)</label>
                <input
                  type="number"
                  min="0"
                  max="240"
                  disabled={!canEditRfid}
                  value={rulesForm.cooldownMinutes}
                  onChange={(e) => setRulesForm((prev) => ({ ...prev, cooldownMinutes: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label>On-Time Grace Hour (24h IST)</label>
                <input
                  type="number"
                  min="0"
                  max="23"
                  disabled={!canEditRfid}
                  value={rulesForm.graceHour}
                  onChange={(e) => setRulesForm((prev) => ({ ...prev, graceHour: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label>On-Time Grace Minute</label>
                <input
                  type="number"
                  min="0"
                  max="59"
                  disabled={!canEditRfid}
                  value={rulesForm.graceMinute}
                  onChange={(e) => setRulesForm((prev) => ({ ...prev, graceMinute: e.target.value }))}
                />
              </div>

              <div className="form-group wide">
                <label className="loan-checkbox-inline">
                  <input
                    type="checkbox"
                    disabled={!canEditRfid}
                    checked={rulesForm.allowLaterCheckoutUpdate}
                    onChange={(e) => setRulesForm((prev) => ({ ...prev, allowLaterCheckoutUpdate: e.target.checked }))}
                  />
                  <span>Last scan wins: allow updating Check-Out time if staff leaves &amp; taps again later in the day</span>
                </label>
              </div>

              {canEditRfid ? (
                <div className="form-group">
                  <button type="submit" className="save-row-btn">Save RFID Rules</button>
                </div>
              ) : (
                <p className="muted-copy wide">Only Admin or RBAC-authorized accounts can change scanner rules or register devices.</p>
              )}
            </form>
          </SectionCard>

          {/* 2. Office Scanner Registration */}
          <SectionCard title="2. Office Scanner Devices & API Key" kicker="Hardware Authentication">
            {latestGeneratedKey ? (
              <div className="rfid-secret-box">
                <div>
                  <strong><ErpIcon name="key" /> New Scanner API Key (shown once — copy into ESP32 code):</strong>
                  <div style={{ marginTop: "6px", wordBreak: "break-all" }}>
                    <code>{latestGeneratedKey}</code>
                  </div>
                </div>
                <button
                  type="button"
                  className="save-row-btn"
                  onClick={() => copyText(latestGeneratedKey, "Scanner API Key")}
                >
                  Copy Key
                </button>
              </div>
            ) : null}

            {canEditRfid ? (
              <form className="form-grid" onSubmit={handleCreateDevice} style={{ marginBottom: "14px" }}>
                <div className="form-group">
                  <label>Scanner Name</label>
                  <input
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="e.g. Edukkit Reception ESP32"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Company Scope</label>
                  <select value={deviceCompanyId} onChange={(e) => setDeviceCompanyId(e.target.value)}>
                    <option value="all">All Companies (Shared Entrance)</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ alignSelf: "end" }}>
                  <button type="submit" className="save-row-btn">+ Register Scanner &amp; Generate Key</button>
                </div>
              </form>
            ) : null}

            {(config?.settings?.devices || []).length === 0 ? (
              <div className="task-empty">No physical RFID scanners registered yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Scanner Name</th>
                      <th>Company</th>
                      <th>Key Preview</th>
                      <th>Last Seen / UID</th>
                      {canEditRfid ? <th>Action</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {(config?.settings?.devices || []).map((dev) => (
                      <tr key={dev.id}>
                        <td><strong>{dev.name}</strong></td>
                        <td>{dev.companyName || "All Companies"}</td>
                        <td><code>{dev.keyPreview}</code></td>
                        <td>
                          {dev.lastSeenAt ? `${dev.lastSeenAt.slice(0, 16).replace("T", " ")} (${dev.lastScanUid || "—"})` : "Never"}
                        </td>
                        {canEditRfid ? (
                          <td>
                            <button type="button" className="cancel-row-btn" onClick={() => handleDeleteDevice(dev.id)}>
                              Revoke
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          {/* 3. Staff Card Mapping */}
          <SectionCard title="3. Staff RFID Card Mapping" kicker="Link each employee to an RFID Card / Keyfob UID">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Staff Name</th>
                    <th>Company</th>
                    <th>RFID Card UID (Hex)</th>
                    {canEditRfid ? <th>Assign / Clear</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {(config?.staff || []).map((member) => (
                    <tr key={member.id}>
                      <td>
                        <strong>{member.fullName}</strong>
                        <div className="muted-copy" style={{ fontSize: "12px" }}>{member.email}</div>
                      </td>
                      <td>{member.companyName}</td>
                      <td>
                        <input
                          value={uidDrafts[member.id] ?? member.rfidUid ?? ""}
                          disabled={!canEditRfid}
                          onChange={(e) =>
                            setUidDrafts((prev) => ({
                              ...prev,
                              [member.id]: e.target.value.toUpperCase()
                            }))
                          }
                          placeholder="e.g. A1B2C3D4"
                          style={{ maxWidth: "180px", fontFamily: "monospace" }}
                        />
                      </td>
                      {canEditRfid ? (
                        <td>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="save-row-btn"
                              onClick={() => handleAssignUid(member.id)}
                            >
                              Save Card
                            </button>
                            {lastUnmapped?.cardUid ? (
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => handleAssignUid(member.id, lastUnmapped.cardUid)}
                              >
                                Use {lastUnmapped.cardUid}
                              </button>
                            ) : null}
                            {member.rfidUid ? (
                              <button
                                type="button"
                                className="cancel-row-btn"
                                onClick={() => handleAssignUid(member.id, "")}
                              >
                                Clear
                              </button>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {/* 4. Test Simulator */}
          <SectionCard title="4. Test RFID Card Tap Simulator" kicker="Test Check-in, Cooldown & Check-out right from browser">
            <form className="form-grid" onSubmit={handleSimulateTap}>
              <div className="form-group">
                <label>Card UID to Simulate</label>
                <input
                  value={simUid}
                  onChange={(e) => setSimUid(e.target.value.toUpperCase())}
                  placeholder="Enter mapped UID (e.g. A1B2C3D4)"
                  required
                />
              </div>
              <div className="form-group" style={{ alignSelf: "end" }}>
                <button type="submit" className="save-row-btn">Simulate Tap Scan</button>
              </div>
            </form>
            {simResult ? (
              <div className="rfid-sim-response">
                <strong>Scanner Display:</strong> {simResult.displayTitle} — {simResult.displaySubtitle} ({simResult.action})
              </div>
            ) : null}
          </SectionCard>

          {/* 5. Hardware Wiring & ESP32 Code */}
          <SectionCard title="5. ESP32 + RC522 Hardware Wiring & Firmware Code" kicker="Arduino IDE Sketch">
            <div className="rfid-wiring-grid">
              <div>
                <strong>Wiring (Use 3.3V only!):</strong>
                <ul className="rfid-wiring-list">
                  <li><code>RC522 3.3V</code> → <code>ESP32 3V3</code> (DO NOT connect 5V)</li>
                  <li><code>RC522 GND</code> → <code>ESP32 GND</code></li>
                  <li><code>RC522 SDA</code> → <code>ESP32 GPIO 5</code></li>
                  <li><code>RC522 SCK</code> → <code>ESP32 GPIO 18</code></li>
                  <li><code>RC522 MOSI</code> → <code>ESP32 GPIO 23</code></li>
                  <li><code>RC522 MISO</code> → <code>ESP32 GPIO 19</code></li>
                  <li><code>RC522 RST</code> → <code>ESP32 GPIO 4</code></li>
                  <li><code>Buzzer (+)</code> → <code>GPIO 15</code> (Optional I2C LCD: <code>SDA 21</code>, <code>SCL 22</code>)</li>
                </ul>
              </div>
              <div>
                <strong>Endpoint:</strong> <code>POST {scanEndpointUrl}</code>
                <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                  <button type="button" className="save-row-btn" onClick={() => copyText(sketchCode, "ESP32 Sketch")}>
                    Copy ESP32 Code
                  </button>
                  <button type="button" className="btn-icon" onClick={downloadSketch}>
                    Download .ino File
                  </button>
                </div>
              </div>
            </div>
            <pre className="rfid-code-preview">{sketchCode}</pre>
          </SectionCard>
        </div>
      ) : null}
    </div>
  );
}
