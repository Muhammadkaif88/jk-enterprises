import React from "react";
import ErpIcon from "../ErpIcon";

export default function EmptyState({
  icon = "clipboard",
  title = "No Records Found",
  desc = "There are no data records available for this view.",
  actionText,
  onAction,
  className = ""
}) {
  return (
    <div className={`radar-empty-state ${className}`} style={{ padding: "30px", textAlign: "center" }}>
      <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "48px", height: "48px", borderRadius: "14px", background: "var(--surface-alt, #f1f5f9)", color: "var(--muted)", marginBottom: "10px" }}>
        {typeof icon === "string" ? <ErpIcon name={icon} size={24} /> : icon}
      </span>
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
