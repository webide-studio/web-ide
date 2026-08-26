import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowsClockwise, X } from "@phosphor-icons/react";
import { useIdeStore } from "../../stores/ide";
import { GitHubActions } from "./GitHubActions";

const authorStorageKey = "orbit-web-ide-git-author";

export function GitPanel() {
  const { t } = useTranslation();
  const {
    files,
    gitState,
    closeGit,
    refreshGit,
    initializeGit,
    stageGitChanges,
    unstageGitChanges,
    commitGitChanges,
    createGitBranch,
    checkoutGitBranch,
  } = useIdeStore();
  const [message, setMessage] = useState("");
  const [branch, setBranch] = useState("");
  const [author, setAuthor] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(authorStorageKey) ?? '{"name":"WebIDE Studio","email":"contact@webide.site"}',
      ) as { name: string; email: string };
    } catch {
      return { name: "", email: "" };
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const staged = useMemo(() => gitState.changes.filter((change) => change.staged), [gitState.changes]);
  const unstaged = useMemo(() => gitState.changes.filter((change) => !change.staged), [gitState.changes]);

  useEffect(() => {
    void refreshGit().catch(() => undefined);
  }, [files, refreshGit]);
  const perform = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : "unknown";
      setError(t(`git.errors.${detail}`, { defaultValue: detail }));
    } finally {
      setBusy(false);
    }
  };
  const saveAuthor = (next: { name: string; email: string }) => {
    setAuthor(next);
    try {
      localStorage.setItem(authorStorageKey, JSON.stringify(next));
    } catch {
      /* preferences are optional */
    }
  };

  return (
    <aside className="ui-surface fixed bottom-6 left-[52px] top-[54px] z-20 flex w-[min(340px,calc(100vw_-_52px))] flex-col overflow-hidden border-y-0 border-l-0 animate-[ui-slide-left_260ms_ease-out] max-[760px]:left-0 max-[760px]:top-[52px] max-[760px]:w-[min(340px,100vw)]">
      <header className="flex h-[43px] items-center justify-between border-b border-line px-3 font-mono text-[10px] tracking-[.1em] text-dim">
        <span>{t("git.title")}</span>
        <button className="ui-control px-1.5 py-0.5 text-base" onClick={closeGit} aria-label={t("git.close")}>
          <X size={13} />
        </button>
      </header>
      {!gitState.initialized ? (
        <div className="p-4">
          <p className="m-0 text-xs leading-5 text-dim">{t("git.initializeDescription")}</p>
          <button
            className="ui-button-primary mt-4 w-full justify-center px-3 py-2 text-xs"
            disabled={busy}
            onClick={() => void perform(initializeGit)}
          >
            {t("git.initialize")}
          </button>
          {error && (
            <p className="mb-0 mt-2 text-[10px] text-danger" role="status">
              {error}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="border-b border-line bg-canvas-deep px-3 py-2.5">
            <div className="flex items-center gap-2">
              <b className="size-2 rounded-full bg-success" />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink">{gitState.branch}</span>
              <button
                className="ui-control px-1.5 py-0.5 text-[10px] text-dim"
                onClick={() => void perform(refreshGit)}
                aria-label={t("git.refresh")}
              >
                <ArrowsClockwise size={11} />
              </button>
            </div>
            {gitState.branches.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {gitState.branches.map((item) => (
                  <button
                    key={item}
                    className={`ui-control px-1.5 py-0.5 font-mono text-[9px] ${item === gitState.branch ? "border-accent/40 text-accent-bright" : "text-faint"}`}
                    disabled={busy || item === gitState.branch}
                    onClick={() => void perform(() => checkoutGitBranch(item))}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
            <form
              className="mt-2 flex gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                void perform(async () => {
                  await createGitBranch(branch);
                  setBranch("");
                });
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-md border border-line bg-canvas-deep px-2 py-1.5 font-mono text-[10px] text-ink outline-none focus:border-accent"
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
                placeholder={t("git.branchPlaceholder")}
              />
              <button className="ui-control px-2 text-[10px] text-accent-bright" disabled={busy}>
                {t("git.newBranch")}
              </button>
            </form>
          </div>
          <section className="border-b border-line">
            <div className="flex items-center justify-between px-3 py-2 font-mono text-[9px] tracking-[.08em] text-dim">
              <span>{t("git.changes", { count: unstaged.length })}</span>
              {unstaged.length > 0 && (
                <button
                  className="ui-control px-1.5 py-0.5 text-[9px] text-accent-bright"
                  disabled={busy}
                  onClick={() => void perform(() => stageGitChanges(unstaged.map((change) => change.path)))}
                >
                  {t("git.stageAll")}
                </button>
              )}
            </div>
            {unstaged.map((change) => (
              <div
                key={change.path}
                className="group flex min-h-[30px] items-center gap-2 px-3 font-mono text-[10px] text-dim"
              >
                <span
                  className={
                    change.kind === "deleted"
                      ? "text-danger"
                      : change.kind === "untracked"
                        ? "text-success"
                        : "text-warn"
                  }
                >
                  {t(`git.kinds.${change.kind}`)}
                </span>
                <span className="min-w-0 flex-1 truncate" title={change.path}>
                  {change.path}
                </span>
                <button
                  className="ui-control px-1.5 py-0.5 text-[9px] opacity-0 group-hover:opacity-100 focus:opacity-100"
                  disabled={busy}
                  onClick={() => void perform(() => stageGitChanges([change.path]))}
                >
                  {t("git.stage")}
                </button>
              </div>
            ))}
          </section>
          <section className="border-b border-line">
            <div className="flex items-center justify-between px-3 py-2 font-mono text-[9px] tracking-[.08em] text-dim">
              <span>{t("git.staged", { count: staged.length })}</span>
              {staged.length > 0 && (
                <button
                  className="ui-control px-1.5 py-0.5 text-[9px] text-accent-bright"
                  disabled={busy}
                  onClick={() => void perform(() => unstageGitChanges(staged.map((change) => change.path)))}
                >
                  {t("git.unstageAll")}
                </button>
              )}
            </div>
            {staged.map((change) => (
              <div
                key={change.path}
                className="group flex min-h-[30px] items-center gap-2 px-3 font-mono text-[10px] text-dim"
              >
                <span className="text-accent-bright">{t(`git.kinds.${change.kind}`)}</span>
                <span className="min-w-0 flex-1 truncate" title={change.path}>
                  {change.path}
                </span>
                <button
                  className="ui-control px-1.5 py-0.5 text-[9px] opacity-0 group-hover:opacity-100 focus:opacity-100"
                  disabled={busy}
                  onClick={() => void perform(() => unstageGitChanges([change.path]))}
                >
                  {t("git.unstage")}
                </button>
              </div>
            ))}
          </section>
          <form
            className="border-b border-line p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void perform(async () => {
                await commitGitChanges(message, author);
                setMessage("");
              });
            }}
          >
            <textarea
              className="ui-input min-h-[58px] w-full resize-none p-2 text-xs"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={t("git.commitPlaceholder")}
            />
            <details className="mt-2">
              <summary className="cursor-pointer font-mono text-[9px] text-dim">{t("git.author")}</summary>
              <div className="mt-2 grid gap-1">
                <input
                  className="ui-input px-2 py-1.5 text-[10px]"
                  value={author.name}
                  onChange={(event) => saveAuthor({ ...author, name: event.target.value })}
                  placeholder={t("git.authorName")}
                />
                <input
                  className="ui-input px-2 py-1.5 text-[10px]"
                  value={author.email}
                  onChange={(event) => saveAuthor({ ...author, email: event.target.value })}
                  placeholder={t("git.authorEmail")}
                />
              </div>
            </details>
            <button
              className="ui-button-primary mt-2 w-full justify-center px-3 py-2 text-xs disabled:opacity-45"
              disabled={busy || !staged.length}
            >
              {t("git.commit")}
            </button>
            {error && (
              <p className="mb-0 mt-2 text-[10px] text-danger" role="status">
                {error}
              </p>
            )}
          </form>
          <GitHubActions />
          <section className="min-h-0 flex-1 overflow-auto">
            <h2 className="m-0 px-3 py-2 font-mono text-[9px] font-normal tracking-[.08em] text-dim">
              {t("git.history")}
            </h2>
            {gitState.commits.length ? (
              gitState.commits.map((commit) => (
                <article key={commit.oid} className="border-t border-line px-3 py-2">
                  <p className="m-0 truncate text-[11px] text-ink">{commit.message}</p>
                  <p className="mb-0 mt-1 font-mono text-[9px] text-faint">
                    {commit.oid.slice(0, 7)} · {commit.author}
                  </p>
                </article>
              ))
            ) : (
              <p className="m-0 px-3 py-3 text-[10px] text-faint">{t("git.emptyHistory")}</p>
            )}
          </section>
        </>
      )}
    </aside>
  );
}
