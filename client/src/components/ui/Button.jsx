import React from "react";

export default function Button({
  variant = "primary", // primary, secondary, ghost, danger
  size = "md",
  children,
  isLoading = false,
  disabled = false,
  className = "",
  type = "button",
  onClick,
  ...props
}) {
  const baseClass =
    variant === "primary"
      ? "btn-primary"
      : variant === "secondary"
      ? "btn-secondary"
      : variant === "danger"
      ? "btn-danger"
      : "btn-ghost";

  return (
    <button
      type={type}
      className={`${baseClass} ${className}`}
      disabled={disabled || isLoading}
      onClick={onClick}
      {...props}
    >
      {isLoading ? <span className="btn-spinner">⌛</span> : null}
      {children}
    </button>
  );
}
