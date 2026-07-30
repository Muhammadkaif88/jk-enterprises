import React from "react";

export function Badge({ children, variant = "default", className = "" }) {
  const badgeClass =
    variant === "success" || variant === "paid" || variant === "ok"
      ? "inv-badge badge-ok"
      : variant === "warning" || variant === "partial" || variant === "low"
      ? "inv-badge badge-low"
      : variant === "danger" || variant === "cancelled" || variant === "out"
      ? "inv-badge badge-out"
      : "inv-badge badge-draft";

  return <span className={`${badgeClass} ${className}`}>{children}</span>;
}

export function Alert({ title, desc, type = "info", className = "" }) {
  return (
    <div
      className={`inventory-summary-card ${type === "danger" || type === "warning" ? "warning" : ""} ${className}`}
      style={{ padding: "10px 14px" }}
    >
      {title && <span style={{ fontSize: "13px", fontWeight: "bold" }}>{title}</span>}
      {desc && <small style={{ color: "var(--text-dark)", marginTop: "2px", display: "block" }}>{desc}</small>}
    </div>
  );
}
