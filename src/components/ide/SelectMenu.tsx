import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SelectMenuProps = {
  value: string;
  options: SelectOption[];
  onValueChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
};

export function SelectMenu({
  value,
  options,
  onValueChange,
  ariaLabel,
  className = "",
}: SelectMenuProps) {
  const [isOpen, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState(value);
  const root = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const selected =
    options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      window.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [isOpen]);

  const enabledOptions = options.filter((option) => !option.disabled);
  const currentActiveValue = isOpen ? activeValue : value;
  const moveActive = (direction: 1 | -1) => {
    const index = Math.max(
      0,
      enabledOptions.findIndex((option) => option.value === currentActiveValue),
    );
    const next =
      enabledOptions[
        (index + direction + enabledOptions.length) % enabledOptions.length
      ];
    if (next) setActiveValue(next.value);
  };
  const select = (nextValue: string) => {
    onValueChange(nextValue);
    setActiveValue(nextValue);
    setOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) setOpen(true);
      moveActive(event.key === "ArrowDown" ? 1 : -1);
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (!isOpen) setOpen(true);
      const next =
        event.key === "Home" ? enabledOptions[0] : enabledOptions.at(-1);
      if (next) setActiveValue(next.value);
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (isOpen) select(currentActiveValue);
      else {
        setActiveValue(value);
        setOpen(true);
      }
    }
    if (event.key === "Escape") setOpen(false);
  };

  return (
    <div className={`select-menu ${className}`} ref={root}>
      <button
        type="button"
        className="select-menu-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-activedescendant={
          isOpen ? `${listboxId}-${currentActiveValue}` : undefined
        }
        onClick={() => {
          if (!isOpen) setActiveValue(value);
          setOpen((open) => !open);
        }}
        onKeyDown={onKeyDown}
      >
        <span className="truncate">{selected?.label}</span>
        <span
          className={`select-menu-chevron ${isOpen ? "is-open" : ""}`}
          aria-hidden="true"
        >
          ⌄
        </span>
      </button>
      {isOpen && (
        <div
          id={listboxId}
          className="select-menu-popover"
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((option) => (
            <button
              key={option.value}
              id={`${listboxId}-${option.value}`}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={`select-menu-option ${option.value === currentActiveValue ? "is-active" : ""}`}
              disabled={option.disabled}
              onMouseEnter={() => setActiveValue(option.value)}
              onClick={() => select(option.value)}
            >
              <span className="truncate">{option.label}</span>
              {option.value === value && (
                <span className="select-menu-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
