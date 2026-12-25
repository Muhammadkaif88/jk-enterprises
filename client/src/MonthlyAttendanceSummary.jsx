import ErpIcon from "./components/ErpIcon";
import { useEffect, useState } from "react";
import { API_URL, authFetch } from "./authFetch.js";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export default function MonthlyAttendanceSummary({
  selectedCompany = "all",
  canManagePeople = false,
  refreshKey = 0
}) {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadReport = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          month: String(month),
          year: String(year),
          companyId: String(selectedCompany || "all")
        });
        const res = await authFetch(`${API_URL}/staff-tracking/monthly-report?${params.toString()}`);
        if (res.ok && active) {
          setReport(await res.json());
        }
      } catch {
        // Keep previous state cleanly on transient error
      } finally {
        if (active) setLoading(false);
      }
    };
    loadReport();
    return () => {
      active = false;
    };
  }, [month, year, selectedCompany, refreshKey]);

  const totals = report?.totals || {
    staffCount: 0,
    totalDaysPresent: 0,
    totalLeaveDays: 0,
    totalWorkedMinutes: 0,
    totalWorkedDuration: "0h 00m",
    totalWorkedHours: 0,
    totalPayableUnits: 0
  };
  const staffRows = report?.staffRows || [];
  const avgOverallDailyHours =
    totals.totalDaysPresent > 0
      ? (totals.totalWorkedMinutes / 60 / totals.totalDaysPresent).toFixed(2)
      : "0.00";

  const handleExportCsv = () => {
    const headers = [
      "Staff Name",
      "Company",
      "Days Present",
      "Full Days",
      "3/4 Days",
      "Half Days",
      "Leaves",
      "Payable Units",
      "Total Worked Duration",
      "Total Worked Hours",
      "Avg Hours/Day"
    ];
    const rows = staffRows.map((r) => [
      `"${String(r.staffName || "").replace(/"/g, '""')}"`,
      `"${String(r.companyName || "").replace(/"/g, '""')}"`,
      r.daysPresent,
      r.fullDays,
      r.threeQuarterDays,
      r.halfDays,
      r.leaveDays,
      r.payableUnits,
      `"${r.totalWorkedDuration}"`,
      r.totalWorkedHours,
      r.averageDailyHours
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance_monthly_${year}_${String(month).padStart(2, "0")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="monthly-attendance-wrap" style={{ margin: "18px 0 22px" }}>
      <div className="inventory-header-bar" style={{ marginBottom: "12px" }}>
        <div>
          <span className="inventory-kicker">Monthly Work & Attendance Tracker</span>
          <h3 style={{ margin: "2px 0 0", fontSize: "17px", fontWeight: 700 }}>
            <ErpIcon name="chart" /> {MONTH_NAMES[month - 1]} {year} — {canManagePeople ? "Team Summary" : "My Attendance Summary"}
          </h3>
        </div>

        <div className="inventory-action-group" style={{ gap: "8px", flexWrap: "wrap" }}>
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTH_NAMES.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button type="button" className="btn-secondary" onClick={handleExportCsv} disabled={!staffRows.length}>
            <ErpIcon name="upload" /> Export Monthly CSV
          </button>
        </div>
      </div>

      <div className="inventory-summary-grid" style={{ marginBottom: "14px" }}>
        <div className="inventory-summary-card">
          <span>Days Present (Month)</span>
          <strong>{loading ? "..." : totals.totalDaysPresent}</strong>
          <small>{staffRows.length} staff tracked</small>
        </div>
        <div className="inventory-summary-card accent">
          <span>Total Worked Hours</span>
          <strong>{loading ? "..." : totals.totalWorkedDuration}</strong>
          <small>{totals.totalWorkedHours} hrs total</small>
        </div>
        <div className="inventory-summary-card">
          <span>Avg Hours / Day</span>
          <strong>{loading ? "..." : `${avgOverallDailyHours} hrs`}</strong>
          <small>Across present days</small>
        </div>
        <div className="inventory-summary-card">
          <span>Leaves & Payable Units</span>
          <strong>{loading ? "..." : `${totals.totalPayableUnits} units`}</strong>
          <small>{totals.totalLeaveDays} leave day(s)</small>
        </div>
      </div>

      <div style={{ overflowX: "auto", border: "1px solid var(--line)", borderRadius: "var(--radius-md)", background: "#ffffff" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Staff Name</th>
              {selectedCompany === "all" ? <th>Company</th> : null}
              <th>Days Present</th>
              <th>Full / 3/4 / Half</th>
              <th>Leaves</th>
              <th>Payable Units</th>
              <th>Total Worked Hours</th>
              <th>Avg / Day</th>
            </tr>
          </thead>
          <tbody>
            {staffRows.length ? (
              staffRows.map((row) => (
                <tr key={row.staffId}>
                  <td><strong>{row.staffName}</strong></td>
                  {selectedCompany === "all" ? <td>{row.companyName || "-"}</td> : null}
                  <td>{row.daysPresent}</td>
                  <td>
                    {row.fullDays} / {row.threeQuarterDays} / {row.halfDays}
                  </td>
                  <td>{row.leaveDays}</td>
                  <td><strong>{row.payableUnits}</strong></td>
                  <td>
                    <strong>{row.totalWorkedDuration}</strong>{" "}
                    <span className="muted-copy" style={{ fontSize: "12px" }}>({row.totalWorkedHours}h)</span>
                  </td>
                  <td>{row.averageDailyHours} hrs</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={selectedCompany === "all" ? 8 : 7} style={{ textAlign: "center", color: "var(--muted)" }}>
                  {loading ? "Calculating monthly attendance..." : "No attendance records for this month."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
