import React from "react";

export default function EmptyState({
  icon = "📋",
  title = "No Records Found",
  desc = "There are no data records available for this view.",
  actionText,
  onAction,
  className = ""
}) {
  return (
    <div className={`radar-empty-state ${className}`} style={{ padding: "30px", textAlign: "center" }}>
      <span style={{ fontSize: "32px", display: "block", marginBottom: "8px" }}>{icon}</span>
      <strong style={{ fontSize: "15px" }}>{title}</strong>
      <p style={{ color: "var(--muted)", margin: "4px 0 14px 0", fontSize: "13px" }}>{desc}</p>
      {actionText && onAction && (
        <button type="button" className="btn-primary" onClick={onAction}>
          {actionText}
        </button>
      )}
    </div>
  );
}
