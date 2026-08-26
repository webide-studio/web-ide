import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CaretDown, CaretRight, Circle, ArrowSquareOut, FileText, X } from "@phosphor-icons/react";
import { listGitHubWorkflowRuns, listWorkflowRunJobs, streamJobLog } from "../../services/githubActionsClient";
import { githubAuthUrl, githubProxyBase } from "../../services/githubAuthClient";
import { useGitHubStore } from "../../stores/useGitHubStore";
import type { GitHubConclusion, GitHubWorkflowJob, GitHubWorkflowRun, GitHubRunStatus } from "../../types/github";
import { formatRelativeTime } from "../../utils/formatRelativeTime";
import { capLogTail, findMarkerLine, stripAnsiEscapes } from "../../utils/logText";

const POLL_INTERVAL_MS = 30_000;
const LOG_FLUSH_MS = 120;
const MAX_LOG_CHARS = 200_000;
const LOG_ERROR_MARKER = "##[error]";
const STICK_BOTTOM_TOLERANCE_PX = 32;

type JobsState = { loading: boolean; jobs?: GitHubWorkflowJob[]; error?: string };

type ActiveLog = {
  runId: number;
  jobId: number;
  jobName: string;
  text: string;
  loading: boolean;
  truncated: boolean;
  failed: boolean;
  error?: string;
};

const failingConclusions: GitHubConclusion[] = ["failure", "timed_out", "startup_failure", "action_required"];

function toneClass(status: GitHubRunStatus, conclusion: GitHubConclusion | null): string {
  if (conclusion === "success") return "text-success";
  if (conclusion && failingConclusions.includes(conclusion)) return "text-danger";
  if (conclusion === "cancelled" || conclusion === "skipped") return "text-faint";
  if (status !== "completed") return "animate-[soft-pulse_1.4s_ease-in-out_infinite] text-accent";
  return "text-warn";
}

function statusKey(run: GitHubWorkflowRun): string {
  if (run.status !== "completed") return `github.statuses.${run.status}`;
  if (run.conclusion) return `github.conclusions.${run.conclusion}`;
  return "github.conclusions.success";
}

export function GitHubActions() {
  const { t, i18n } = useTranslation();
  const repository = useGitHubStore((state) => state.repository);
  const token = useGitHubStore((state) => state.token);
  const setRepository = useGitHubStore((state) => state.setRepository);
  const setToken = useGitHubStore((state) => state.setToken);
  const bffBaseUrl = useGitHubStore((state) => state.bffBaseUrl);
  const bffLogin = useGitHubStore((state) => state.bffLogin);
  const bffChecking = useGitHubStore((state) => state.bffChecking);
  const setBffBaseUrl = useGitHubStore((state) => state.setBffBaseUrl);
  const checkBffSession = useGitHubStore((state) => state.checkBffSession);
  const [bffDraft, setBffDraft] = useState(bffBaseUrl);
  // BFF 会话是 HttpOnly Cookie，只能通过探测 /api/github/user 获知登录态。
  useEffect(() => {
    if (bffBaseUrl.trim()) void checkBffSession();
  }, [bffBaseUrl, checkBffSession]);
  const proxyBase = bffLogin !== null ? githubProxyBase(bffBaseUrl) : "";
  const bffConnected = Boolean(proxyBase);
  const commitBffUrl = () => {
    if (bffDraft.trim() !== bffBaseUrl.trim()) setBffBaseUrl(bffDraft);
  };
  const signIn = () => {
    commitBffUrl();
    const target = bffDraft.trim() || bffBaseUrl.trim();
    if (target) window.location.assign(githubAuthUrl(target, "auth/github/start"));
  };
  const signOut = () => {
    if (bffBaseUrl.trim()) window.location.assign(githubAuthUrl(bffBaseUrl, "auth/logout"));
  };
  const [runs, setRuns] = useState<GitHubWorkflowRun[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [jobsByRun, setJobsByRun] = useState<Record<number, JobsState>>({});
  const [activeLog, setActiveLog] = useState<ActiveLog | null>(null);
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en";

  const logBufferRef = useRef("");
  const logFlushTimerRef = useRef<number | null>(null);
  const logAbortRef = useRef<AbortController | null>(null);
  const logPreRef = useRef<HTMLPreElement>(null);
  const stickBottomRef = useRef(true);

  const load = useCallback(
    async (silent = false) => {
      if (!repository.trim() || (!token.trim() && !bffConnected)) return;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        setRuns(
          await listGitHubWorkflowRuns(repository, token, {
            perPage: 12,
            ...(bffConnected ? { baseUrl: proxyBase } : {}),
          }),
        );
        setHasLoaded(true);
      } catch (reason) {
        setError(t(`github.errors.${reason instanceof Error ? reason.message : "requestFailed"}`));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [repository, token, bffConnected, proxyBase, t],
  );

  const hasActiveRuns = runs.some((run) => run.status !== "completed");
  useEffect(() => {
    if (!hasActiveRuns || !repository.trim() || (!token.trim() && !bffConnected)) return;
    const timer = window.setInterval(() => void load(true), POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasActiveRuns, repository, token, bffConnected, load]);

  useEffect(
    () => () => {
      logAbortRef.current?.abort();
      if (logFlushTimerRef.current !== null) window.clearTimeout(logFlushTimerRef.current);
    },
    [],
  );

  const closeLog = useCallback(() => {
    logAbortRef.current?.abort();
    if (logFlushTimerRef.current !== null) {
      window.clearTimeout(logFlushTimerRef.current);
      logFlushTimerRef.current = null;
    }
    setActiveLog(null);
  }, []);

  const toggleRun = async (run: GitHubWorkflowRun) => {
    if (expandedId === run.id) {
      setExpandedId(null);
      if (activeLog?.runId === run.id) closeLog();
      return;
    }
    setExpandedId(run.id);
    if (jobsByRun[run.id]) return;
    setJobsByRun((previous) => ({ ...previous, [run.id]: { loading: true } }));
    try {
      const jobs = await listWorkflowRunJobs(repository, run.id, token, bffConnected ? { baseUrl: proxyBase } : {});
      setJobsByRun((previous) => ({ ...previous, [run.id]: { loading: false, jobs } }));
    } catch (reason) {
      setJobsByRun((previous) => ({
        ...previous,
        [run.id]: {
          loading: false,
          error: t(`github.errors.${reason instanceof Error ? reason.message : "requestFailed"}`),
        },
      }));
    }
  };

  const openJobLog = (run: GitHubWorkflowRun, job: GitHubWorkflowJob) => {
    if (activeLog?.jobId === job.id) {
      closeLog();
      return;
    }
    logAbortRef.current?.abort();
    if (logFlushTimerRef.current !== null) {
      window.clearTimeout(logFlushTimerRef.current);
      logFlushTimerRef.current = null;
    }
    const controller = new AbortController();
    logAbortRef.current = controller;
    logBufferRef.current = "";
    stickBottomRef.current = true;
    setActiveLog({
      runId: run.id,
      jobId: job.id,
      jobName: job.name,
      text: "",
      loading: true,
      truncated: false,
      failed: failingConclusions.includes(job.conclusion ?? ""),
    });
    void (async () => {
      try {
        await streamJobLog(
          repository,
          job.id,
          token,
          (chunk) => {
            logBufferRef.current += chunk;
            if (logFlushTimerRef.current === null) {
              logFlushTimerRef.current = window.setTimeout(() => {
                logFlushTimerRef.current = null;
                const capped = capLogTail(stripAnsiEscapes(logBufferRef.current), MAX_LOG_CHARS);
                setActiveLog((previous) => (previous ? { ...previous, ...capped } : previous));
              }, LOG_FLUSH_MS);
            }
          },
          { baseUrl: proxyBase || undefined, signal: controller.signal },
        );
        if (logFlushTimerRef.current !== null) {
          window.clearTimeout(logFlushTimerRef.current);
          logFlushTimerRef.current = null;
        }
        const capped = capLogTail(stripAnsiEscapes(logBufferRef.current), MAX_LOG_CHARS);
        setActiveLog((previous) =>
          previous && previous.jobId === job.id ? { ...previous, ...capped, loading: false } : previous,
        );
      } catch (reason) {
        if (reason instanceof Error && reason.name === "AbortError") return;
        const message = reason instanceof Error ? reason.message : "requestFailed";
        setActiveLog((previous) =>
          previous && previous.jobId === job.id
            ? { ...previous, loading: false, error: t(`github.errors.${message}`) }
            : previous,
        );
      }
    })();
  };

  useEffect(() => {
    const pre = logPreRef.current;
    if (pre && stickBottomRef.current) pre.scrollTop = pre.scrollHeight;
  }, [activeLog?.text]);

  const settledFailedJobId = activeLog && !activeLog.loading && activeLog.failed ? activeLog.jobId : null;
  useEffect(() => {
    if (settledFailedJobId === null) return;
    const frame = window.requestAnimationFrame(() => {
      logPreRef.current?.querySelector("[data-log-error]")?.scrollIntoView?.({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [settledFailedJobId]);

  const renderLogText = (text: string) => {
    if (!activeLog?.failed) return text;
    const range = findMarkerLine(text, LOG_ERROR_MARKER);
    if (!range) return text;
    return (
      <>
        {text.slice(0, range.start)}
        <mark data-log-error className="rounded-sm bg-danger/25 px-0.5 text-danger">
          {text.slice(range.start, range.end)}
        </mark>
        {text.slice(range.end)}
      </>
    );
  };

  const renderJob = (run: GitHubWorkflowRun) => (job: GitHubWorkflowJob) => {
    const done = job.steps.filter((step) => step.status === "completed").length;
    const failedStep = job.steps.find((step) => failingConclusions.includes(step.conclusion ?? ""));
    const isLogOpen = activeLog?.jobId === job.id;
    return (
      <li key={job.id} className="mt-1 border-line pl-2">
        <div className="flex items-center gap-1">
          <b className={toneClass(job.status, job.conclusion)}>
            <Circle size={8} weight="fill" />
          </b>{" "}
          <a
            className="min-w-0 flex-1 truncate text-dim underline-offset-2 hover:text-ink hover:underline"
            href={job.url}
            target="_blank"
            rel="noreferrer"
          >
            {job.name}
          </a>
          <span className="ml-auto shrink-0 font-mono text-[9px] text-faint">
            {t("github.stepsProgress", { done, total: job.steps.length })}
          </span>
          <button
            className={`ui-control px-1 py-0 font-mono text-[9px] ${isLogOpen ? "text-accent" : "text-dim"}`}
            aria-label={`${isLogOpen ? t("github.logs.hide") : t("github.logs.view")}: ${job.name}`}
            aria-pressed={isLogOpen}
            onClick={() => openJobLog(run, job)}
          >
            {isLogOpen ? <X size={9} weight="bold" /> : <FileText size={9} />}
          </button>
        </div>
        {failedStep && (
          <p className="mb-0 mt-0.5 truncate font-mono text-[9px] text-danger">
            {t("github.failedStep", { step: failedStep.name })}
          </p>
        )}
      </li>
    );
  };

  return (
    <section className="border-b border-line p-3">
      <div className="flex items-center">
        <h2 className="m-0 font-mono text-[9px] font-normal tracking-[.08em] text-dim">{t("github.actions")}</h2>
        {hasLoaded && (
          <button
            className="ui-control ml-auto px-1 py-0.5 font-mono text-[9px] text-dim"
            disabled={loading}
            onClick={() => void load(true)}
          >
            {t("github.refresh")}
          </button>
        )}
      </div>
      <p className="mb-2 mt-1 text-[10px] leading-4 text-faint">{t("github.sessionOnly")}</p>
      <div className="mb-1">
        <input
          className="ui-input w-full px-2 py-1.5 font-mono text-[10px]"
          value={bffDraft}
          onChange={(event) => setBffDraft(event.target.value)}
          onBlur={commitBffUrl}
          onKeyDown={(event) => {
            if (event.key === "Enter") (event.currentTarget as HTMLInputElement).blur();
          }}
          placeholder={t("github.bff.url")}
          aria-label={t("github.bff.url")}
          autoComplete="off"
          spellCheck={false}
        />
        <p className="mb-0 mt-1 flex items-center gap-1 text-[10px] leading-4 text-faint">
          {bffChecking ? (
            t("github.bff.checking")
          ) : bffLogin !== null ? (
            <>
              <Circle size={7} weight="fill" className="text-success" />
              {t("github.bff.signedInAs", { login: bffLogin })}
            </>
          ) : (
            t("github.bff.notSignedIn")
          )}
          <span className="flex-1" />
          {bffLogin !== null ? (
            <button className="ui-control px-1 py-0 font-mono text-[9px] text-dim" onClick={signOut}>
              {t("github.bff.signOut")}
            </button>
          ) : (
            <button
              className="ui-control px-1 py-0 font-mono text-[9px] text-accent-bright disabled:opacity-40"
              disabled={bffChecking || !bffDraft.trim()}
              onClick={signIn}
            >
              {t("github.bff.signIn")}
            </button>
          )}
        </p>
      </div>
      <input
        className="ui-input mb-1 w-full px-2 py-1.5 font-mono text-[10px]"
        value={repository}
        onChange={(event) => setRepository(event.target.value)}
        placeholder={t("github.repository")}
        aria-label={t("github.repository")}
        autoComplete="off"
        spellCheck={false}
      />
      {!bffConnected && (
        <input
          className="ui-input w-full px-2 py-1.5 font-mono text-[10px]"
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder={t("github.token")}
          aria-label={t("github.token")}
          autoComplete="off"
        />
      )}
      <button
        className="ui-control mt-2 w-full border-line px-2 py-1.5 text-[10px] text-accent-bright"
        disabled={loading}
        onClick={() => void load()}
      >
        {loading ? t("github.loading") : t("github.loadActions")}
      </button>
      {error && (
        <p className="mb-0 mt-2 text-[10px] text-danger" role="alert">
          {error}
        </p>
      )}
      {hasLoaded && !error && runs.length === 0 && (
        <p className="mb-0 mt-2 text-[10px] text-faint">{t("github.emptyRuns")}</p>
      )}
      {hasActiveRuns && <p className="mb-0 mt-2 text-[10px] text-faint">{t("github.autoRefreshHint")}</p>}
      {runs.map((run) => {
        const expanded = expandedId === run.id;
        const jobsState = jobsByRun[run.id];
        return (
          <article key={run.id} className="mt-2 rounded border border-line px-2 py-1.5 text-[10px]">
            <div className="flex items-center gap-1">
              <button
                className="ui-control border-0 bg-transparent px-0.5 py-0 hover:border-0"
                aria-expanded={expanded}
                aria-controls={`gha-jobs-${run.id}`}
                aria-label={`${expanded ? t("github.hideJobs") : t("github.viewJobs")}: ${run.name}`}
                onClick={() => void toggleRun(run)}
              >
                {expanded ? <CaretDown size={9} /> : <CaretRight size={9} />}
              </button>
              <b className={toneClass(run.status, run.conclusion)} aria-label={t(statusKey(run))}>
                <Circle size={9} weight="fill" />
              </b>{" "}
              <a
                className="min-w-0 flex-1 truncate text-dim underline-offset-2 hover:text-ink hover:underline"
                href={run.url}
                target="_blank"
                rel="noreferrer"
              >
                {run.name || `#${run.runNumber}`}
              </a>
              <ArrowSquareOut size={9} className="shrink-0 text-faint" />
            </div>
            <p className="mb-0 mt-1 flex items-center gap-1.5 font-mono text-[9px] text-faint">
              <span className="truncate">{run.branch}</span>
              <span>#{run.runNumber}</span>
              <span>{run.event}</span>
              <span className="ml-auto shrink-0">{formatRelativeTime(run.updatedAt, Date.now(), locale)}</span>
            </p>
            {expanded && (
              <>
                <ul id={`gha-jobs-${run.id}`} className="m-0 mt-1.5 list-none border-t border-line p-0 pl-1">
                  {jobsState?.loading && <li className="mt-1 pl-2 text-faint">{t("github.jobsLoading")}</li>}
                  {jobsState?.error && (
                    <li className="mt-1 pl-2 text-danger" role="alert">
                      {jobsState.error}
                    </li>
                  )}
                  {jobsState?.jobs?.length === 0 && <li className="mt-1 pl-2 text-faint">{t("github.emptyJobs")}</li>}
                  {jobsState?.jobs?.map(renderJob(run))}
                </ul>
                {activeLog?.runId === run.id && (
                  <div className="mt-1.5 overflow-hidden rounded border border-line bg-deep">
                    <div className="flex items-center gap-1 border-b border-line px-2 py-1">
                      <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-dim">
                        {t("github.logs.title")} · {activeLog.jobName}
                      </span>
                      {activeLog.loading && (
                        <span className="shrink-0 font-mono text-[9px] text-accent">{t("github.logs.loading")}</span>
                      )}
                      <button
                        className="ui-control px-1 py-0 text-[9px] text-dim"
                        aria-label={`${t("github.logs.close")}: ${activeLog.jobName}`}
                        onClick={closeLog}
                      >
                        <X size={9} weight="bold" />
                      </button>
                    </div>
                    {activeLog.error ? (
                      <p className="m-0 px-2 py-1.5 text-[9px] text-danger" role="alert">
                        {activeLog.error}
                      </p>
                    ) : (
                      <pre
                        ref={logPreRef}
                        className="m-0 max-h-64 overflow-auto whitespace-pre-wrap break-all p-2 font-mono text-[9px] leading-[1.4] text-dim"
                        onScroll={(event) => {
                          const element = event.currentTarget;
                          stickBottomRef.current =
                            element.scrollHeight - element.scrollTop - element.clientHeight < STICK_BOTTOM_TOLERANCE_PX;
                        }}
                      >
                        {renderLogText(activeLog.text)}
                      </pre>
                    )}
                    {activeLog.truncated && !activeLog.error && (
                      <p className="m-0 border-t border-line px-2 py-1 font-mono text-[9px] text-warn">
                        {t("github.logs.truncated")}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
    </section>
  );
}
