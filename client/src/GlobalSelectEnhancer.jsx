import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

function isEnhanceableSelect(el) {
  if (!el || el.tagName !== "SELECT") return false;
  if (el.disabled || el.multiple) return false;
  if (Number(el.size || 0) > 1) return false;
  if (el.dataset?.nativeSelect === "true") return false;
  return true;
}

function readSelectItems(selectEl) {
  const items = [];
  let flatIdx = 0;

  for (const child of Array.from(selectEl.children || [])) {
    if (child.tagName === "OPTGROUP") {
      items.push({
        kind: "group",
        key: `grp-${flatIdx++}-${child.label}`,
        label: child.label || ""
      });
      for (const opt of Array.from(child.children || [])) {
        if (opt.tagName !== "OPTION") continue;
        items.push({
          kind: "option",
          key: `opt-${flatIdx++}-${opt.value}`,
          value: opt.value,
          label: opt.textContent?.trim() || opt.label || opt.value,
          disabled: Boolean(opt.disabled || child.disabled),
          selected: opt.value === selectEl.value
        });
      }
    } else if (child.tagName === "OPTION") {
      items.push({
        kind: "option",
        key: `opt-${flatIdx++}-${child.value}`,
        value: child.value,
        label: child.textContent?.trim() || child.label || child.value,
        disabled: Boolean(child.disabled),
        selected: child.value === selectEl.value
      });
    }
  }
  return items;
}

function commitSelectValue(selectEl, nextValue) {
  if (!selectEl || !document.body.contains(selectEl)) return;
  const previous = selectEl.value;
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value");
  if (descriptor?.set) {
    descriptor.set.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }
  if (previous !== nextValue) {
    selectEl.dispatchEvent(new Event("input", { bubbles: true }));
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

function computeMenuGeometry(selectEl, optionCount) {
  const rect = selectEl.getBoundingClientRect();
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const estimatedHeight = Math.min(300, optionCount * 40 + (optionCount >= 10 ? 54 : 16));
  const width = Math.min(viewportW - 16, Math.max(rect.width + 44, 248));
  const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));
  const spaceBelow = viewportH - rect.bottom - 10;
  const spaceAbove = rect.top - 10;
  const openUpward = spaceBelow < Math.min(estimatedHeight, 220) && spaceAbove > spaceBelow;

  if (openUpward) {
    return {
      left,
      width,
      bottom: viewportH - rect.top + 6,
      maxHeight: Math.max(120, Math.min(300, spaceAbove - 8)),
      openUpward: true
    };
  }
  return {
    left,
    width,
    top: rect.bottom + 6,
    maxHeight: Math.max(120, Math.min(300, spaceBelow - 8)),
    openUpward: false
  };
}

export default function GlobalSelectEnhancer() {
  const [menuState, setMenuState] = useState(null);
  const [search, setSearch] = useState("");
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  const menuRef = useRef(null);
  const searchInputRef = useRef(null);
  const activeSelectRef = useRef(null);

  const closeMenu = () => {
    if (activeSelectRef.current) {
      activeSelectRef.current.removeAttribute("data-erp-select-open");
      activeSelectRef.current = null;
    }
    setMenuState(null);
    setSearch("");
    setHighlightedIdx(-1);
  };

  const openForSelect = (selectEl) => {
    if (!isEnhanceableSelect(selectEl)) return;
    if (activeSelectRef.current && activeSelectRef.current !== selectEl) {
      activeSelectRef.current.removeAttribute("data-erp-select-open");
    }
    const items = readSelectItems(selectEl);
    const optionItems = items.filter((it) => it.kind === "option");
    const selectedIdx = optionItems.findIndex((it) => it.selected && !it.disabled);
    const firstEnabledIdx = optionItems.findIndex((it) => !it.disabled);

    selectEl.setAttribute("data-erp-select-open", "true");
    activeSelectRef.current = selectEl;
    setSearch("");
    setHighlightedIdx(selectedIdx >= 0 ? selectedIdx : firstEnabledIdx);
    setMenuState({
      selectEl,
      items,
      optionCount: optionItems.length,
      geometry: computeMenuGeometry(selectEl, optionItems.length)
    });
  };

  const filteredItems = useMemo(() => {
    if (!menuState) return [];
    const q = search.trim().toLowerCase();
    if (!q) return menuState.items;
    return menuState.items.filter(
      (it) => it.kind === "option" && it.label.toLowerCase().includes(q)
    );
  }, [menuState, search]);

  const selectableOptions = useMemo(
    () => filteredItems.filter((it) => it.kind === "option"),
    [filteredItems]
  );

  // Focus search input when opening a long dropdown, and scroll selected option into view
  useEffect(() => {
    if (!menuState) return;
    const raf = window.requestAnimationFrame(() => {
      if (menuState.optionCount >= 10 && searchInputRef.current) {
        searchInputRef.current.focus({ preventScroll: true });
      }
      const selectedNode = menuRef.current?.querySelector(".erp-select-option.is-selected");
      if (selectedNode) {
        selectedNode.scrollIntoView({ block: "nearest" });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [menuState]);

  // Global capture listeners to replace native OS square popup everywhere
  useEffect(() => {
    const handleMouseDown = (e) => {
      const target = e.target;

      // Click inside our custom dropdown menu -> let menu handle it
      if (menuRef.current && menuRef.current.contains(target)) {
        return;
      }

      if (isEnhanceableSelect(target) && e.button === 0) {
        e.preventDefault();
        target.focus({ preventScroll: true });
        if (activeSelectRef.current === target) {
          closeMenu();
        } else {
          openForSelect(target);
        }
        return;
      }

      if (activeSelectRef.current) {
        closeMenu();
      }
    };

    const handleKeyDown = (e) => {
      const target = e.target;

      // Open on ArrowDown / ArrowUp / Space / Enter when focused on a closed <select>
      if (!activeSelectRef.current) {
        if (isEnhanceableSelect(target) && ["ArrowDown", "ArrowUp", " ", "Enter"].includes(e.key)) {
          e.preventDefault();
          openForSelect(target);
        }
        return;
      }

      if (e.key === "Escape" || e.key === "Tab") {
        const el = activeSelectRef.current;
        if (e.key === "Escape") e.preventDefault();
        closeMenu();
        if (e.key === "Escape" && el) {
          el.focus({ preventScroll: true });
        }
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIdx((prev) => {
          const opts = menuRef.current?.querySelectorAll(".erp-select-option:not(.is-disabled)");
          if (!opts || opts.length === 0) return -1;
          const delta = e.key === "ArrowDown" ? 1 : -1;
          let next = prev;
          const total = selectableOptions.length;
          for (let step = 0; step < total; step += 1) {
            next = (next + delta + total) % total;
            if (!selectableOptions[next]?.disabled) {
              return next;
            }
          }
          return prev;
        });
        return;
      }

      if (e.key === "Enter" || (e.key === " " && target !== searchInputRef.current)) {
        e.preventDefault();
        const chosen = selectableOptions[highlightedIdx];
        const el = activeSelectRef.current;
        if (chosen && !chosen.disabled && el) {
          commitSelectValue(el, chosen.value);
        }
        closeMenu();
        if (el) el.focus({ preventScroll: true });
      }
    };

    const handleScrollOrResize = (e) => {
      if (!activeSelectRef.current) return;
      if (e.type === "scroll" && menuRef.current && menuRef.current.contains(e.target)) {
        return;
      }
      if (!document.body.contains(activeSelectRef.current)) {
        closeMenu();
        return;
      }
      setMenuState((prev) =>
        prev
          ? {
              ...prev,
              geometry: computeMenuGeometry(prev.selectEl, prev.optionCount)
            }
          : null
      );
    };

    document.addEventListener("mousedown", handleMouseDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [selectableOptions, highlightedIdx]);

  if (!menuState) return null;

  const { geometry, optionCount } = menuState;
  const style = {
    left: `${geometry.left}px`,
    width: `${geometry.width}px`,
    ...(geometry.openUpward
      ? { bottom: `${geometry.bottom}px` }
      : { top: `${geometry.top}px` })
  };

  let optionRenderIndex = -1;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      className={`erp-select-menu${geometry.openUpward ? " erp-select-menu--up" : ""}`}
      style={style}
      onMouseDown={(e) => {
        // Keep focus cleanly inside menu without closing
        if (e.target !== searchInputRef.current) {
          e.preventDefault();
        }
      }}
    >
      {optionCount >= 10 && (
        <div className="erp-select-search-wrap">
          <input
            ref={searchInputRef}
            type="text"
            className="erp-select-search-input"
            placeholder="Search options..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setHighlightedIdx(0);
            }}
          />
        </div>
      )}

      <div
        className="erp-select-options"
        style={{ maxHeight: `${geometry.maxHeight}px` }}
      >
        {filteredItems.length === 0 ? (
          <div className="erp-select-empty">No matching options</div>
        ) : (
          filteredItems.map((item) => {
            if (item.kind === "group") {
              return (
                <div key={item.key} className="erp-select-group-label">
                  {item.label}
                </div>
              );
            }
            optionRenderIndex += 1;
            const currentIdx = optionRenderIndex;
            const isHighlighted = currentIdx === highlightedIdx;
            return (
              <button
                key={item.key}
                type="button"
                role="option"
                aria-selected={item.selected}
                disabled={item.disabled}
                className={[
                  "erp-select-option",
                  item.selected ? "is-selected" : "",
                  isHighlighted ? "is-highlighted" : "",
                  item.disabled ? "is-disabled" : ""
                ]
                  .filter(Boolean)
                  .join(" ")}
                onMouseEnter={() => {
                  if (!item.disabled) setHighlightedIdx(currentIdx);
                }}
                onClick={() => {
                  if (item.disabled) return;
                  const el = activeSelectRef.current;
                  commitSelectValue(el, item.value);
                  closeMenu();
                  if (el) el.focus({ preventScroll: true });
                }}
              >
                <span className="erp-select-option-label">{item.label}</span>
                {item.selected && (
                  <span className="erp-select-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>,
    document.body
  );
}
