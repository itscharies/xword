import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "./icons.tsx";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

/**
 * The dropdown both controls below are made of: a trigger button that opens
 * a `.menu` listbox. Used instead of a native
 * `<select>` where options carry icons, and where focus must stay on a
 * button rather than a form field — the builder types into the grid from
 * the window's keydown, which a focused `<select>` would swallow.
 *
 * Focus stays on the trigger while open; arrows move the highlight, Enter or
 * Space picks, Escape closes. The menu flips to open upward or hang from
 * the trigger's right edge when it would otherwise leave the viewport.
 */
function Dropdown<T extends string>({
  options,
  isSelected,
  onPick,
  closeOnPick,
  label,
  ariaLabel,
  trigger,
  triggerClassName = "btn select-trigger",
  className = "",
  disabled,
}: {
  options: SelectOption<T>[];
  isSelected: (value: T) => boolean;
  onPick: (value: T) => void;
  /** Single choice closes on a pick; picking several keeps the menu open. */
  closeOnPick: boolean;
  /** Names the listbox, e.g. "Tool". */
  label: string;
  /** Names the trigger, e.g. "Tool: Paint". */
  ariaLabel: string;
  /** What the trigger button shows. */
  trigger: ReactNode;
  triggerClassName?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [place, setPlace] = useState({ up: false, right: false });
  const wrapRef = useRef<HTMLDivElement>(null);
  const id = useId();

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
    setCursor(Math.max(0, options.findIndex((o) => isSelected(o.value))));
    setOpen(true);
  };

  const pick = (o: SelectOption<T>) => {
    if (!o || o.disabled) return;
    if (closeOnPick) setOpen(false);
    onPick(o.value);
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
        className={triggerClassName}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${cursor}` : undefined}
        aria-label={ariaLabel}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={`menu select-menu ${place.up ? "up" : ""} ${place.right ? "right" : ""}`}
          role="listbox"
          id={`${id}-list`}
          aria-label={label}
          aria-multiselectable={!closeOnPick || undefined}
        >
          {options.map((o, i) => (
            <button
              key={o.value}
              type="button"
              id={`${id}-${i}`}
              role="option"
              aria-selected={isSelected(o.value)}
              disabled={o.disabled}
              tabIndex={-1}
              className={i === cursor ? "active" : ""}
              onPointerMove={() => !o.disabled && setCursor(i)}
              onClick={() => pick(o)}
            >
              {o.icon && <span className="btn-icon">{o.icon}</span>}
              <span className="select-option-label">{o.label}</span>
              {isSelected(o.value) && (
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

/**
 * Single-choice dropdown: the trigger shows the current option (icon + label
 * + chevron), and picking another closes the menu.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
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
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <Dropdown
      options={options}
      isSelected={(v) => v === value}
      onPick={(v) => v !== value && onChange(v)}
      closeOnPick
      label={label}
      ariaLabel={`${label}: ${current.label}`}
      className={className}
      disabled={disabled}
      trigger={
        <>
          {current.icon && <span className="btn-icon">{current.icon}</span>}
          <span className="select-value">{current.label}</span>
          <span className="btn-caret">
            <ChevronDownIcon />
          </span>
        </>
      }
    />
  );
}

/**
 * Pick-several dropdown: every chosen option carries a check, picking one
 * toggles it and leaves the menu open. The trigger is the caller's own —
 * typically an icon button — since there is no single value to show.
 */
export function MultiSelect<T extends string>({
  values,
  options,
  onToggle,
  label,
  children,
  triggerClassName,
  className,
  disabled,
}: {
  values: T[];
  options: SelectOption<T>[];
  /** Called with the option picked and whether that turns it on. */
  onToggle: (value: T, on: boolean) => void;
  /** Accessible name for the control, e.g. "Linked clues". */
  label: string;
  /** The trigger button's content. */
  children: ReactNode;
  triggerClassName?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Dropdown
      options={options}
      isSelected={(v) => values.includes(v)}
      onPick={(v) => onToggle(v, !values.includes(v))}
      closeOnPick={false}
      label={label}
      ariaLabel={values.length ? `${label}: ${values.length} chosen` : label}
      triggerClassName={triggerClassName}
      className={className}
      disabled={disabled}
      trigger={children}
    />
  );
}
