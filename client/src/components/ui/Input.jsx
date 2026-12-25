import ErpIcon from "../ErpIcon";
import React from "react";

export function Input({
  label,
  error,
  helperText,
  className = "",
  type = "text",
  required = false,
  ...props
}) {
  return (
    <div className={`form-group ${className}`}>
      {label && (
        <label>
          {label} {required && <span style={{ color: "#dc2626" }}>*</span>}
        </label>
      )}
      <input type={type} required={required} {...props} />
      {error && <small style={{ color: "#dc2626", marginTop: "4px" }}>{error}</small>}
      {helperText && !error && <small className="muted-copy">{helperText}</small>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  helperText,
  className = "",
  rows = 3,
  required = false,
  ...props
}) {
  return (
    <div className={`form-group wide ${className}`}>
      {label && (
        <label>
          {label} {required && <span style={{ color: "#dc2626" }}>*</span>}
        </label>
      )}
      <textarea rows={rows} required={required} {...props} />
      {error && <small style={{ color: "#dc2626", marginTop: "4px" }}>{error}</small>}
      {helperText && !error && <small className="muted-copy">{helperText}</small>}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  onClear,
  placeholder = "Search...",
  className = ""
}) {
  return (
    <div className={`inventory-search-wrap ${className}`}>
      <span className="search-icon"><ErpIcon name="search" /></span>
      <input
        type="text"
        className="inventory-search-input"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
      {value && onClear && (
        <button type="button" className="clear-search-btn" onClick={onClear}>
          ✕
        </button>
      )}
    </div>
  );
}
