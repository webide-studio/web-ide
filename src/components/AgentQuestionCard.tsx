import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChatsCircle, PaperPlaneRight } from "@phosphor-icons/react";
import { useAiStore } from "../stores/useAiStore";

export function AgentQuestionCard() {
  const { t } = useTranslation();
  const pendingQuestion = useAiStore((state) => state.pendingQuestion);
  const resolvePendingQuestion = useAiStore((state) => state.resolvePendingQuestion);
  const [draft, setDraft] = useState("");
  if (!pendingQuestion) return null;
  const submit = (answer: string) => {
    const trimmed = answer.trim();
    if (!trimmed) return;
    resolvePendingQuestion(trimmed);
    setDraft("");
  };
  return (
    <section
      className="mb-3 animate-[ui-enter_180ms_ease-out] rounded-xl border border-accent/40 bg-accent/10 p-3 shadow-[0_12px_32px_rgba(5,9,16,.28)]"
      aria-label={t("ai.agent.questionTitle")}
    >
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-accent/15 text-accent">
          <ChatsCircle size={13} weight="fill" aria-hidden="true" />
        </span>
        <p className="m-0 text-xs font-bold text-accent-bright">{t("ai.agent.questionTitle")}</p>
      </div>
      <p className="mb-2 mt-2 whitespace-pre-wrap text-[11px] leading-5 text-dim">{pendingQuestion.question}</p>
      {pendingQuestion.options.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pendingQuestion.options.map((option) => (
            <button
              key={option}
              className="ui-control px-2.5 py-1 text-[10px] text-dim hover:border-accent/50 hover:text-ink"
              onClick={() => submit(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {pendingQuestion.allowFreeText && (
        <div className="mt-2 flex gap-2">
          <input
            className="ui-input min-w-0 flex-1 px-2 py-1.5 text-[10px]"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit(draft);
              }
            }}
            placeholder={t("ai.agent.questionPlaceholder")}
            aria-label={t("ai.agent.questionInputLabel")}
          />
          <button
            className="ui-button-primary grid size-8 place-items-center px-2 py-1 text-[10px] disabled:opacity-40"
            disabled={!draft.trim()}
            aria-label={t("ai.agent.questionSubmit")}
            onClick={() => submit(draft)}
          >
            <PaperPlaneRight size={12} weight="fill" />
          </button>
        </div>
      )}
      <div className="mt-2 flex justify-end">
        <button className="ui-control px-2 py-1 text-[10px] text-faint" onClick={() => resolvePendingQuestion(null)}>
          {t("ai.agent.questionDismiss")}
        </button>
      </div>
    </section>
  );
}
