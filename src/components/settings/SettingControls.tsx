import type { ReactNode } from "react";
import { matchesSettingQuery } from "./search";

export function SettingRow({
  label,
  description,
  query,
  keywords,
  children,
}: {
  label: string;
  description?: string;
  query: string;
  keywords?: string;
  children: ReactNode;
}) {
  if (!matchesSettingQuery(query, label, description, keywords)) return null;
  return (
    <div className="settings-row">
      <div className="min-w-0 pr-3">
        <p className="m-0 text-[13px] font-medium tracking-[-0.01em] text-ink">{label}</p>
        {description ? <p className="mb-0 mt-1 max-w-[52ch] text-[11px] leading-4 text-faint">{description}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsGroup({
  title,
  description,
  query,
  children,
}: {
  title: string;
  description?: string;
  query: string;
  children: ReactNode;
}) {
  const visible = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
  if (query.trim() && !visible) return null;
  return (
    <section className="mb-6">
      <header className="mb-1">
        <h3 className="m-0 text-[15px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
        {description ? <p className="mb-0 mt-1 text-[12px] leading-5 text-dim">{description}</p> : null}
      </header>
      <div className="mt-2 divide-y divide-line border-y border-line">{children}</div>
    </section>
  );
}

export function SettingsSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`settings-switch ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-switch-thumb" />
    </button>
  );
}

export function SettingsStepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <button
        type="button"
        className="ui-control grid size-7 place-items-center text-dim"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        -
      </button>
      <span className="min-w-8 text-center font-mono text-[12px] text-ink">{value}</span>
      <button
        type="button"
        className="ui-control grid size-7 place-items-center text-dim"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}
