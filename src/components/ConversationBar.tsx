import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DotsThreeVertical, Plus } from "@phosphor-icons/react";
import { useIdeStore } from "../stores/ide";
import { useAiStore } from "../stores/useAiStore";
import { SelectMenu } from "./ide/SelectMenu";

/** Conversation switcher for the active workspace's session group. */
export function ConversationBar({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const workspaceId = useIdeStore((state) => state.activeWorkspaceId);
  const {
    conversations,
    activeByWorkspace,
    newConversation,
    selectConversation,
    renameConversation,
    deleteConversation,
  } = useAiStore();
  const [manageOpen, setManageOpen] = useState(false);
  const group = conversations.filter((item) => item.workspaceId === workspaceId);
  const activeId = activeByWorkspace[workspaceId];
  const active = group.find((item) => item.id === activeId);
  const titleOf = (title: string) => title || t("ai.sessions.defaultTitle");

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <SelectMenu
        className="min-w-0 flex-1"
        value={activeId ?? ""}
        onValueChange={selectConversation}
        ariaLabel={t("ai.sessions.label")}
        options={[
          ...(activeId ? [] : [{ value: "", label: t("ai.sessions.defaultTitle") }]),
          ...group.map((item) => ({ value: item.id, label: titleOf(item.title) })),
        ]}
      />
      <button
        className="ui-control grid size-8 shrink-0 place-items-center text-dim"
        onClick={() => newConversation()}
        title={t("ai.sessions.new")}
        aria-label={t("ai.sessions.new")}
      >
        <Plus size={13} weight="bold" />
      </button>
      <details className="relative" open={manageOpen} onToggle={(event) => setManageOpen(event.currentTarget.open)}>
        <summary
          className="ui-control grid size-8 cursor-pointer place-items-center text-dim [&::-webkit-details-marker]:hidden"
          aria-label={t("ai.sessions.rename")}
          title={`${t("ai.sessions.rename")} / ${t("ai.sessions.delete")}`}
        >
          <DotsThreeVertical size={13} weight="bold" />
        </summary>
        <div className="select-menu-popover mt-1 w-max min-w-0" style={{ left: "auto", right: 0 }}>
          <button
            className="select-menu-option disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!active}
            onClick={() => {
              setManageOpen(false);
              const next = window.prompt(t("ai.sessions.renamePrompt"), active?.title ?? "");
              if (next?.trim() && active) renameConversation(active.id, next);
            }}
          >
            <span>{t("ai.sessions.rename")}</span>
          </button>
          <button
            className="select-menu-option text-danger disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!active}
            onClick={() => {
              setManageOpen(false);
              if (active && window.confirm(t("ai.sessions.deleteConfirm", { title: titleOf(active.title) })))
                deleteConversation(active.id);
            }}
          >
            <span>{t("ai.sessions.delete")}</span>
          </button>
        </div>
      </details>
    </div>
  );
}
