import { useState } from "react";
import {
  Command,
  DotsThreeVertical,
  GitBranch,
  MagnifyingGlass,
  Play,
  Plus,
  GearSix,
  Sparkle,
  SquaresFour,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "../BrandMark";
import { SelectMenu } from "./SelectMenu";
import { ModeSwitcher } from "../ModeSwitcher";
import { useAiStore } from "../../stores/useAiStore";
import { useIdeStore } from "../../stores/ide";
import { useSettingsStore } from "../../stores/useSettingsStore";

type TopbarProps = {
  onOpenExplorer: () => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  onRun: () => void;
  onSwitchToSolo: () => void;
};

function WorkspaceSwitcher() {
  const { t } = useTranslation();
  const { workspaces, activeWorkspaceId, switchWorkspace, createWorkspace, renameWorkspace, deleteWorkspace } =
    useIdeStore();
  const [manageOpen, setManageOpen] = useState(false);
  const active = workspaces.find((item) => item.id === activeWorkspaceId);
  const displayName = (name: string) => name || t("workspaceManager.defaultName");
  const singleWorkspace = workspaces.length <= 1;

  return (
    <div className="flex items-center gap-1">
      <SelectMenu
        className="w-[140px] min-w-0 max-w-[180px] max-[1080px]:w-[110px] max-[760px]:w-[100px]"
        value={activeWorkspaceId}
        onValueChange={(value) => void switchWorkspace(value)}
        ariaLabel={t("workspaceManager.switch")}
        options={workspaces.map((item) => ({ value: item.id, label: displayName(item.name) }))}
      />
      <button
        className="ui-control grid size-8 shrink-0 place-items-center text-dim"
        onClick={() => void createWorkspace(`${t("workspaceManager.defaultName")} ${workspaces.length + 1}`)}
        title={t("workspaceManager.new")}
        aria-label={t("workspaceManager.new")}
      >
        <Plus size={13} weight="bold" />
      </button>
      <details
        className="relative max-[760px]:hidden"
        open={manageOpen}
        onToggle={(event) => setManageOpen(event.currentTarget.open)}
      >
        <summary
          className="ui-control grid size-8 cursor-pointer place-items-center text-dim [&::-webkit-details-marker]:hidden"
          aria-label={t("workspaceManager.rename")}
          title={`${t("workspaceManager.rename")} / ${t("workspaceManager.delete")}`}
        >
          <DotsThreeVertical size={13} weight="bold" />
        </summary>
        <div className="select-menu-popover mt-1 w-max min-w-0" style={{ left: "auto", right: 0 }}>
          <button
            className="select-menu-option"
            onClick={() => {
              setManageOpen(false);
              const next = window.prompt(t("workspaceManager.renamePrompt"), active?.name ?? "");
              if (next?.trim()) renameWorkspace(activeWorkspaceId, next);
            }}
          >
            <span>{t("workspaceManager.rename")}</span>
          </button>
          <button
            className="select-menu-option text-danger disabled:cursor-not-allowed disabled:opacity-45"
            disabled={singleWorkspace}
            title={singleWorkspace ? t("workspaceManager.deleteDisabled") : undefined}
            onClick={() => {
              setManageOpen(false);
              const name = displayName(active?.name ?? "");
              if (window.confirm(t("workspaceManager.deleteConfirm", { name }))) {
                void deleteWorkspace(activeWorkspaceId);
                // Drop the deleted workspace's AI conversation group.
                useAiStore.getState().purgeWorkspace(activeWorkspaceId);
              }
            }}
          >
            <span>{t("workspaceManager.delete")}</span>
          </button>
        </div>
      </details>
    </div>
  );
}

export function Topbar({ onOpenExplorer, onOpenPalette, onOpenSettings, onRun, onSwitchToSolo }: TopbarProps) {
  const { t, i18n } = useTranslation();
  const patchPreferences = useSettingsStore((state) => state.patch);
  return (
    <div
      role="banner"
      className="workbench-topbar col-span-full z-10 flex h-[54px] items-center gap-[14px] border-b border-line bg-canvas px-[15px] shadow-[0_8px_22px_rgba(5,9,16,.22)] max-[760px]:h-[52px] max-[760px]:gap-2 max-[760px]:px-[11px]"
    >
      <button
        className="flex min-w-[92px] items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent max-[760px]:min-w-0"
        onClick={onOpenExplorer}
        title={t("aria.explorer")}
      >
        <span className="brand-mark grid size-7 place-items-center rounded-md border border-edge bg-raised text-accent shadow-[inset_0_1px_0_rgba(255,255,255,.05)]">
          <BrandMark className="size-[18px]" />
        </span>
        <span className="text-[17px] font-bold tracking-[-0.03em] text-ink">Web IDE</span>
      </button>
      <WorkspaceSwitcher />
      <button
        className="ui-control ml-auto flex h-[33px] w-[min(390px,35vw)] items-center gap-2 bg-deep/70 px-2.5 text-left text-[11px] text-dim hover:bg-panel max-[760px]:ml-0 max-[760px]:w-auto max-[760px]:flex-1"
        onClick={onOpenPalette}
      >
        <MagnifyingGlass size={13} />
        <span className="flex-1 max-[760px]:hidden">{t("search")}</span>
        <kbd className="rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-[9px] text-dim max-[760px]:hidden">
          <Command size={9} className="mb-px inline align-middle" aria-hidden="true" /> K
        </kbd>
      </button>
      <button className="ui-button-primary px-3 py-[7px] text-[11px] max-[760px]:px-2.5" onClick={onRun}>
        <Play size={10} weight="fill" />
        {t("run")}
      </button>
      <ModeSwitcher mode="ide" onSwitch={(next) => next === "solo" && onSwitchToSolo()} />
      <button
        className="ui-control min-w-7 p-1 font-mono text-[10px] text-dim"
        onClick={() => {
          const language = i18n.language.startsWith("zh") ? "en" : "zh";
          void i18n.changeLanguage(language);
          patchPreferences({ language });
        }}
      >
        {i18n.language.startsWith("zh") ? "EN" : "中"}
      </button>
      <button
        className="ui-control grid size-7 place-items-center text-dim"
        onClick={onOpenSettings}
        aria-label={t("aria.settings")}
        title={t("aria.settings")}
      >
        <GearSix size={15} />
      </button>
    </div>
  );
}

const railBase = "ui-control relative grid size-10 place-items-center rounded-lg";

export function ActivityRail({
  onOpenPalette,
  onOpenExplorer,
  onOpenGit,
  onOpenAi,
  onOpenSettings,
}: {
  onOpenPalette: () => void;
  onOpenExplorer: () => void;
  onOpenGit: () => void;
  onOpenAi: () => void;
  onOpenSettings: () => void;
}) {
  const { t } = useTranslation();
  return (
    <nav className="activity-rail row-start-2 flex min-h-0 flex-col items-center gap-1.5 border-r border-line pt-2 max-[760px]:hidden">
      <button
        className={`${railBase} text-accent before:absolute before:-left-1.5 before:h-5 before:w-0.5 before:rounded-full before:bg-accent hover:text-accent-bright`}
        aria-label={t("aria.explorer")}
        title={t("aria.explorer")}
        onClick={onOpenExplorer}
      >
        <SquaresFour size={19} />
      </button>
      <button
        className={`${railBase} text-faint hover:text-ink`}
        onClick={onOpenPalette}
        aria-label={t("aria.search")}
        title={t("aria.search")}
      >
        <MagnifyingGlass size={19} />
      </button>
      <button
        className={`${railBase} text-faint hover:text-ink`}
        onClick={onOpenGit}
        aria-label={t("aria.sourceControl")}
        title={t("aria.sourceControl")}
      >
        <GitBranch size={19} />
      </button>
      <span className="flex-1" />
      <button
        className={`${railBase} text-faint hover:text-ink`}
        onClick={onOpenAi}
        aria-label={t("ai.title")}
        title={t("ai.title")}
      >
        <Sparkle size={19} />
      </button>
      <button
        className={`${railBase} mb-2 text-faint hover:text-ink`}
        onClick={onOpenSettings}
        aria-label={t("aria.settings")}
        title={t("aria.settings")}
      >
        <GearSix size={19} />
      </button>
    </nav>
  );
}
