import React from "react";

export function PageHeader({ kicker, title, actions, className = "" }) {
  return (
    <div className={`inventory-header-bar ${className}`}>
      <div>
        {kicker && <span className="inventory-kicker">{kicker}</span>}
        {title && <h2 className="inventory-title">{title}</h2>}
      </div>
      {actions && <div className="inventory-action-group">{actions}</div>}
    </div>
  );
}

export function SectionHeader({ icon, title, subtitle, action }) {
  return (
    <div className="drawer-card-header" style={{ justifyContent: "space-between" }}>
      <div className="drawer-card-header">
        {icon && <span className="section-icon">{icon}</span>}
        <div>
          <h3>{title}</h3>
          {subtitle && <small className="muted-copy">{subtitle}</small>}
        </div>
      </div>
      {action}
    </div>
  );
}
