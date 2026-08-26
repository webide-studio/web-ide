import { useTranslation } from "react-i18next";

export function UnsupportedBrowser() {
  const { t } = useTranslation();
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-6 text-ink">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-lg font-bold tracking-tight">{t("unsupported.title")}</h1>
        <p className="text-[13px] leading-relaxed text-dim">{t("unsupported.description")}</p>
      </div>
    </main>
  );
}
