import React from "react";

export function Card({ children, className = "", style = {}, onClick }) {
  return (
    <div
      className={`drawer-card-section ${className}`}
      style={{ background: "#ffffff", ...style }}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

export function StatCard({ title, value, sub, variant = "default", className = "" }) {
  return (
    <div className={`inventory-summary-card ${variant === "accent" ? "accent" : variant === "warning" ? "warning" : ""} ${className}`}>
      <span>{title}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function SectionCard({ title, kicker, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-head">
        {kicker && <p className="kicker">{kicker}</p>}
        {title && <h3>{title}</h3>}
      </div>
      {children}
    </section>
  );
}
