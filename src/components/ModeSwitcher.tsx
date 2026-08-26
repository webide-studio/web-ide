import { useTranslation } from "react-i18next";
import type { AppMode } from "../utils/appMode";

const modes: AppMode[] = ["ide", "solo"];

type ModeSwitcherProps = { mode: AppMode; onSwitch: (mode: AppMode) => void };

export function ModeSwitcher({ mode, onSwitch }: ModeSwitcherProps) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t("aria.mode")}
      className="relative grid grid-cols-2 rounded-lg border border-line bg-canvas-deep/70 p-[3px] font-mono text-[10px]"
    >
      <span
        aria-hidden="true"
        className="absolute bottom-[3px] left-[3px] top-[3px] w-[calc(50%-3px)] rounded-md border border-accent/35 bg-raised shadow-[inset_0_1px_0_rgba(255,255,255,.05)] duration-300 [transition-property:transform] [transition-timing-function:cubic-bezier(.34,1.56,.64,1)]"
        style={{ transform: `translateX(${modes.indexOf(mode) * 100}%)` }}
      />
      {modes.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={mode === item}
          onClick={() => onSwitch(item)}
          className={`relative z-10 px-2.5 py-1 tracking-[.08em] active:scale-[0.96] ${
            mode === item
              ? "font-bold text-accent-bright delay-100 duration-300"
              : "text-dim duration-150 hover:text-ink"
          } transition-[color,scale]`}
        >
          {t(`modes.${item}`)}
        </button>
      ))}
    </div>
  );
}
