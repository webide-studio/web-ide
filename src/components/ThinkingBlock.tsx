import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CaretRight } from "@phosphor-icons/react";
import { MarkdownMessage } from "./MarkdownMessage";

interface ThinkingBlockProps {
  thinking: string;
  /** True while this message is still streaming. */
  live?: boolean;
}

export function ThinkingBlock({ thinking, live = false }: ThinkingBlockProps) {
  const { t } = useTranslation();
  // Starts expanded while the model reasons and simply stays open afterwards,
  // so the full reasoning trail remains visible; collapsing is up to the user.
  const [open, setOpen] = useState(live);
  return (
    <details
      className={`thinking-block ${live ? "is-live" : ""}`}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <CaretRight
          size={10}
          weight="bold"
          className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
          aria-hidden="true"
        />
        <span>{t("ai.thoughtProcess")}</span>
        {live && (
          <span className="flex gap-1" aria-hidden="true">
            <i className="size-1 animate-[soft-pulse_900ms_ease-in-out_infinite] rounded-full bg-accent" />
            <i className="size-1 animate-[soft-pulse_900ms_ease-in-out_150ms_infinite] rounded-full bg-accent" />
            <i className="size-1 animate-[soft-pulse_900ms_ease-in-out_300ms_infinite] rounded-full bg-accent" />
          </span>
        )}
      </summary>
      <div className="thinking-body">
        <MarkdownMessage content={thinking} />
      </div>
    </details>
  );
}
