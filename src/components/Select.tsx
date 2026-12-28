import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "./icons.tsx";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

/**
 * Single-choice dropdown: a button showing the current option (icon + label
 * + chevron) that opens a `.menu` listbox. Used instead of a native
 * `<select>` where options carry icons, and where focus must stay on a
 * button rather than a form field — the builder types into the grid from
 * the window's keydown, which a focused `<select>` would swallow.
 *
 * Focus stays on the trigger while open; arrows move the highlight, Enter or
 * Space picks, Escape closes. The menu flips to open upward or hang from
 * the trigger's right edge when it would otherwise leave the viewport.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
  disabled,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name for the control, e.g. "Tool". */
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [place, setPlace] = useState({ up: false, right: false });
  const wrapRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  // Tap/click elsewhere closes (pointerdown: iOS never blurs a tapped button).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const show = () => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (r) {
      // ~41px a row plus the menu's borders and offset.
      const menuH = Math.min(320, options.length * 41) + 14;
      setPlace({
        up: r.bottom + menuH > window.innerHeight && r.top > menuH,
        right: r.left + r.width / 2 > window.innerWidth / 2,
      });
    }
    setCursor(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  const pick = (o: SelectOption<T>) => {
    if (o.disabled) return;
    setOpen(false);
    if (o.value !== value) onChange(o.value);
  };

  const move = (dir: 1 | -1) => {
    let i = cursor;
    for (let n = 0; n < options.length; n++) {
      i = (i + dir + options.length) % options.length;
      if (!options[i].disabled) break;
    }
    setCursor(i);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key;
    const handled = () => {
      // Keep the key from reaching page-level shortcuts (the builder's grid).
      e.preventDefault();
      e.stopPropagation();
    };
    if (!open) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") {
        handled();
        show();
      }
      return;
    }
    if (k === "Tab") return setOpen(false);
    handled();
    if (k === "Escape") setOpen(false);
    else if (k === "ArrowDown") move(1);
    else if (k === "ArrowUp") move(-1);
    else if (k === "Home") setCursor(options.findIndex((o) => !o.disabled));
    else if (k === "Enter" || k === " ") pick(options[cursor]);
  };

  return (
    <div className={`select ${className}`} ref={wrapRef}>
      <button
        type="button"
        className="btn select-trigger"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${cursor}` : undefined}
        aria-label={`${label}: ${current.label}`}
      >
        {current.icon && <span className="btn-icon">{current.icon}</span>}
        <span className="select-value">{current.label}</span>
        <span className="btn-caret">
          <ChevronDownIcon />
        </span>
      </button>
      {open && (
        <div
          className={`menu select-menu ${place.up ? "up" : ""} ${place.right ? "right" : ""}`}
          role="listbox"
          id={`${id}-list`}
          aria-label={label}
        >
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              disabled={o.disabled}
              tabIndex={-1}
              className={i === cursor ? "active" : ""}
              onPointerMove={() => !o.disabled && setCursor(i)}
              onClick={() => pick(o)}
            >
              {o.icon && <span className="btn-icon">{o.icon}</span>}
              <span className="select-option-label">{o.label}</span>
              {o.value === value && (
                <span className="select-check">
                  <CheckIcon />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
