import { useRegisterSW } from "virtual:pwa-register/react";
import { useTranslation } from "react-i18next";
import { Command } from "@phosphor-icons/react";

export function PwaUpdatePrompt() {
  const { t } = useTranslation();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();
  const visible = needRefresh || offlineReady;

  if (!visible) return null;

  const dismiss = () => {
    setNeedRefresh(false);
    setOfflineReady(false);
  };
  return (
    <aside
      className="ui-dialog fixed bottom-9 right-4 z-40 w-[min(360px,calc(100vw_-_32px))] animate-[ui-enter_220ms_ease-out] p-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex gap-3">
        <span
          className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-accent/35 bg-accent/10 text-accent-bright"
          aria-hidden="true"
        >
          <Command size={15} weight="bold" />
        </span>
        <div>
          <h2 className="text-sm font-bold text-ink">{needRefresh ? t("pwa.updateTitle") : t("pwa.offlineTitle")}</h2>
          <p className="mt-1 text-xs leading-5 text-dim">
            {needRefresh ? t("pwa.updateDescription") : t("pwa.offlineDescription")}
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="ui-control px-3 py-2 text-xs text-dim" onClick={dismiss}>
          {t("pwa.dismiss")}
        </button>
        {needRefresh && (
          <button className="ui-button-primary px-3 py-2 text-xs" onClick={() => void updateServiceWorker(true)}>
            {t("pwa.updateAction")}
          </button>
        )}
      </div>
    </aside>
  );
}
