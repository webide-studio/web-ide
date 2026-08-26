import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useContextMenuStore } from "./contextMenu";

/** Singleton renderer for the imperative context menu. Mounted once per app
 * branch; the position is clamped to the viewport after measurement so the
 * menu never overflows near screen edges. */
export function ContextMenuHost() {
  const { open, x, y, items, close } = useContextMenuStore();
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const element = menuRef.current;
    if (!element) return;
    const width = element.offsetWidth || 200;
    const height = element.offsetHeight;
    setPosition({
      x: Math.min(Math.max(8, x), Math.max(8, window.innerWidth - width - 8)),
      y: Math.min(Math.max(8, y), Math.max(8, window.innerHeight - height - 8)),
    });
  }, [open, x, y, items]);

  useEffect(() => {
    if (!open) return;
    // Focus the first actionable entry so keyboard users land inside immediately.
    const focusTimer = window.setTimeout(() => itemRefs.current.find(Boolean)?.focus(), 0);
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    window.addEventListener("scroll", close, true);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) itemRefs.current = [];
  }, [open]);

  if (!open) return null;

  const buttons = items.filter((item) => !("kind" in item));
  let slot = -1;

  const focusNeighbour = (offset: number) => {
    const current = itemRefs.current.findIndex((element) => element === document.activeElement);
    const next = (current + offset + buttons.length) % buttons.length;
    itemRefs.current[next]?.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-orientation="vertical"
      className="ui-dialog fixed z-[60] min-w-[200px] animate-[ui-enter_150ms_ease-out] p-1.5"
      style={{ left: position.x, top: position.y }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          focusNeighbour(1);
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          focusNeighbour(-1);
        }
      }}
    >
      {items.map((item, index) =>
        "kind" in item ? (
          <div key={`separator-${index}`} role="separator" className="mx-1 my-1 h-px bg-line" />
        ) : (
          (() => {
            slot += 1;
            const currentSlot = slot;
            return (
              <button
                key={`${item.label}-${index}`}
                ref={(element) => {
                  itemRefs.current[currentSlot] = element;
                }}
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={`group flex w-full items-center gap-2.5 rounded-md px-2.5 py-[7px] text-left text-xs transition-colors duration-100 disabled:pointer-events-none disabled:opacity-40 ${
                  item.danger
                    ? "text-danger hover:bg-danger/10 focus-visible:bg-danger/10 focus-visible:text-danger focus-visible:outline-none"
                    : "text-dim hover:bg-accent/10 hover:text-ink focus-visible:bg-accent/10 focus-visible:text-ink focus-visible:outline-none"
                }`}
              >
                {item.icon && (
                  <item.icon
                    size={14}
                    className={`shrink-0 ${
                      item.danger ? "text-danger/80 group-hover:text-danger" : "text-faint group-hover:text-accent-bright"
                    }`}
                  />
                )}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.shortcut && <span className="shrink-0 font-mono text-[10px] tracking-tight text-faint">{item.shortcut}</span>}
              </button>
            );
          })()
        ),
      )}
    </div>,
    document.body,
  );
}
