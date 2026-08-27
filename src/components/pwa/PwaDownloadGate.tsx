import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowClockwise, Command, DownloadSimple } from "@phosphor-icons/react";
import { shouldShowGate, watchPrecache, type DownloadPhase } from "../../utils/precacheGate";

export function PwaDownloadGate({ onComplete }: { onComplete: () => void }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<DownloadPhase>(() => ({ kind: shouldShowGate() ? "checking" : "skipped" }));

  useEffect(() => {
    if (!shouldShowGate()) return;
    return watchPrecache(setPhase);
  }, []);

  useEffect(() => {
    if (phase.kind === "skipped") onComplete();
  }, [onComplete, phase.kind]);

  const percent = phase.kind === "downloading" && phase.total > 0 ? Math.round((phase.cached / phase.total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-canvas px-6" role="dialog" aria-live="polite">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-xl border border-accent/35 bg-raised text-2xl text-accent">
          {phase.kind === "failed" ? (
            <ArrowClockwise size={24} aria-hidden="true" />
          ) : (
            <DownloadSimple size={24} aria-hidden="true" />
          )}
        </div>
        <p className="m-0 font-mono text-[10px] uppercase tracking-[.22em] text-accent-bright">
          <Command size={10} className="mr-1 inline align-middle" aria-hidden="true" />
          Web IDE
        </p>
        <h1 className="mt-3 text-2xl font-extrabold tracking-[-.04em] text-ink">{t("pwa.downloadTitle")}</h1>
        {phase.kind === "failed" ? (
          <>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-dim">{t("pwa.downloadFailed")}</p>
            <div className="mt-6 flex items-center justify-center gap-2">
              <button className="ui-button-primary px-4 py-2 text-xs" onClick={() => window.location.reload()}>
                {t("pwa.retry")}
              </button>
              <button className="ui-control px-4 py-2 text-xs text-dim" onClick={onComplete}>
                {t("pwa.enterAnyway")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-dim">{t("pwa.downloadDescription")}</p>
            <div
              className="ui-surface mt-7 h-2.5 overflow-hidden rounded-full bg-deep"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label={t("pwa.downloadTitle")}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
                style={{ width: `${Math.max(percent, 4)}%` }}
              />
            </div>
            <p className="mt-3 font-mono text-[11px] text-dim" data-testid="download-progress">
              {phase.kind === "downloading"
                ? t("pwa.downloadProgress", { cached: phase.cached, total: phase.total })
                : t("pwa.downloadPreparing")}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
