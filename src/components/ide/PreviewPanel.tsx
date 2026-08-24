import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WorkspaceFile } from "../../types/workspace";
import {
  ProjectRuntimeClient,
  type RuntimeBuildResult,
} from "../../services/projectRuntimeClient";
import {
  buildWorkspacePreview,
  type PreviewDiagnostic,
} from "../../utils/workspacePreview";
import { SelectMenu } from "./SelectMenu";

type PreviewPanelProps = {
  isOpen: boolean;
  files: WorkspaceFile[];
  version: number;
  onClose: () => void;
  onRun: () => void;
};
type Viewport = "desktop" | "tablet" | "mobile";
type ConsoleEntry = {
  level: "log" | "info" | "warn" | "error";
  message: string;
};
type InspectedElement = {
  selector: string;
  tag: string;
  id: string;
  classes: string;
  text: string;
  width: number;
  height: number;
};

const viewportWidths: Record<Viewport, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

function PreviewProblem({ diagnostic }: { diagnostic: PreviewDiagnostic }) {
  const { t } = useTranslation();
  return (
    <li className="border-b border-[#20283d] px-3 py-2 text-[10px] leading-4 text-[#f1c37e]">
      ⚠{" "}
      {t(`preview.diagnostics.${diagnostic.code}`, { value: diagnostic.value })}
    </li>
  );
}

export function PreviewPanel({
  isOpen,
  files,
  version,
  onClose,
  onRun,
}: PreviewPanelProps) {
  const { t } = useTranslation();
  const iframe = useRef<HTMLIFrameElement>(null);
  const runtimeClient = useRef<ProjectRuntimeClient | null>(null);
  const refreshedVersion = useRef(`${version}:0`);
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [activeTab, setActiveTab] = useState<
    "console" | "problems" | "inspector"
  >("console");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [allowNetwork, setAllowNetwork] = useState(false);
  const [requestedEntryPath, setRequestedEntryPath] = useState<string | null>(
    null,
  );
  const [zoom, setZoom] = useState(100);
  const [inspectMode, setInspectMode] = useState(false);
  const [inspectedElement, setInspectedElement] =
    useState<InspectedElement | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [messages, setMessages] = useState<ConsoleEntry[]>([]);
  const [runtime, setRuntime] = useState<RuntimeBuildResult>({
    diagnostics: [],
  });
  const [isBuilding, setIsBuilding] = useState(false);
  const htmlEntries = useMemo(
    () => files.filter((file) => file.type === "html"),
    [files],
  );
  const htmlEntryPath =
    requestedEntryPath &&
    htmlEntries.some((file) => file.path === requestedEntryPath)
      ? requestedEntryPath
      : (htmlEntries.find((file) => file.path.toLowerCase() === "index.html")
          ?.path ?? htmlEntries[0]?.path);
  const source = useMemo(
    () =>
      buildWorkspacePreview(files, { allowNetwork, runtime, htmlEntryPath }),
    [allowNetwork, files, htmlEntryPath, runtime],
  );
  const [preview, setPreview] = useState(source);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    let errorTimer: number | undefined;
    try {
      runtimeClient.current = new ProjectRuntimeClient();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Runtime worker is unavailable";
      errorTimer = window.setTimeout(
        () => setRuntime({ diagnostics: [message] }),
        0,
      );
    }
    return () => {
      if (errorTimer !== undefined) window.clearTimeout(errorTimer);
      runtimeClient.current?.dispose();
    };
  }, []);

  useEffect(() => {
    const client = runtimeClient.current;
    if (!client) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setIsBuilding(true);
      setRuntime({ diagnostics: [] });
      void client
        .build(files, htmlEntryPath)
        .then((result) => {
          if (active) setRuntime(result);
        })
        .catch((error: unknown) => {
          if (active)
            setRuntime({
              diagnostics: [
                error instanceof Error ? error.message : "Runtime build failed",
              ],
            });
        })
        .finally(() => {
          if (active) setIsBuilding(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [files, htmlEntryPath, version]);

  useEffect(() => {
    if (!autoRefresh) return;
    const waitingTimer = window.setTimeout(() => setIsUpdating(true), 0);
    const timer = window.setTimeout(() => {
      setPreview(source);
      setMessages([]);
      setIsUpdating(false);
    }, 350);
    return () => {
      window.clearTimeout(waitingTimer);
      window.clearTimeout(timer);
    };
  }, [autoRefresh, source]);

  useEffect(() => {
    const token = `${version}:${refreshKey}`;
    if (refreshedVersion.current === token) return;
    refreshedVersion.current = token;
    setPreview(source);
    setMessages([]);
    setIsUpdating(false);
  }, [refreshKey, source, version]);

  useEffect(() => {
    const onMessage = (
      event: MessageEvent<{
        source?: string;
        type?: string;
        payload?: {
          level?: ConsoleEntry["level"];
          message?: string;
        } & Partial<InspectedElement>;
      }>,
    ) => {
      if (
        event.source !== iframe.current?.contentWindow ||
        event.data?.source !== "orbit-preview"
      )
        return;
      if (
        event.data.type === "console" &&
        event.data.payload?.level &&
        event.data.payload.message !== undefined
      ) {
        setMessages((current) =>
          [
            ...current,
            {
              level: event.data.payload!.level!,
              message: event.data.payload!.message!,
            },
          ].slice(-100),
        );
      }
      if (event.data.type === "runtime-error") {
        setMessages((current) =>
          [
            ...current,
            {
              level: "error" as const,
              message: event.data.payload?.message ?? "",
            },
          ].slice(-100),
        );
      }
      if (
        event.data.type === "inspect" &&
        event.data.payload?.selector &&
        event.data.payload.tag
      ) {
        setInspectedElement({
          selector: event.data.payload.selector,
          tag: event.data.payload.tag,
          id: event.data.payload.id ?? "",
          classes: event.data.payload.classes ?? "",
          text: event.data.payload.text ?? "",
          width: event.data.payload.width ?? 0,
          height: event.data.payload.height ?? 0,
        });
        setActiveTab("inspector");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    iframe.current?.contentWindow?.postMessage(
      {
        source: "orbit-preview-control",
        type: "inspect",
        enabled: inspectMode,
      },
      "*",
    );
  }, [inspectMode, preview.document]);

  const refresh = () => {
    setPreview(source);
    setMessages([]);
    setIsUpdating(false);
    onRun();
  };
  const toggleNetwork = () => {
    setAllowNetwork((value) => !value);
    setRefreshKey((current) => current + 1);
  };
  const diagnostics = preview.diagnostics;
  const problems = [
    ...diagnostics,
    ...messages
      .filter((message) => message.level === "error")
      .map((message) => ({
        level: "error" as const,
        code: "runtimeError" as const,
        value: message.message,
      })),
  ];
  const sendInspectMode = () =>
    iframe.current?.contentWindow?.postMessage(
      {
        source: "orbit-preview-control",
        type: "inspect",
        enabled: inspectMode,
      },
      "*",
    );

  return (
    <aside
      className={`preview-pane row-start-2 grid min-w-0 grid-rows-[42px_36px_minmax(180px,1fr)_190px] border-l animate-[ui-slide-right_280ms_ease-out] max-[1080px]:fixed max-[1080px]:bottom-6 max-[1080px]:right-0 max-[1080px]:top-[54px] max-[1080px]:z-10 max-[1080px]:w-[min(500px,100vw)] max-[1080px]:transition-transform max-[1080px]:duration-300 max-[760px]:top-[52px] ${isOpen ? "max-[1080px]:translate-x-0" : "max-[1080px]:translate-x-[105%]"}`}
    >
      <div className="flex items-center justify-between border-b border-[#242c43] px-3 font-mono text-[10px] text-[#aab3cb]">
        <span className="flex items-center">
          <b className="mr-1.5 inline-block size-[5px] animate-[soft-pulse_1.8s_ease-in-out_infinite] rounded-full bg-[#50dfa9] shadow-[0_0_8px_#52e0ac]" />{" "}
          {t("livePreview")}
        </span>
        <button
          className="ui-control hidden p-1 text-lg text-[#cbd2e8] max-[1080px]:inline"
          onClick={onClose}
          aria-label={t("closePreview")}
        >
          ×
        </button>
      </div>
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#222a42] bg-[#0d1220]/88 px-2 font-mono text-[9px] text-[#7e89a6] [scrollbar-width:none]">
        <span className="mr-1 whitespace-nowrap text-[#aeb9d2]">
          ◉ {t("preview.sandbox")}
        </span>
        {htmlEntries.length > 1 && (
          <SelectMenu
            className="w-28 shrink-0"
            value={htmlEntryPath ?? ""}
            onValueChange={setRequestedEntryPath}
            ariaLabel={t("preview.entry")}
            options={[
              { value: "", label: t("preview.entry") },
              ...htmlEntries.map((file) => ({
                value: file.path,
                label: file.path,
              })),
            ]}
          />
        )}
        {(["desktop", "tablet", "mobile"] as Viewport[]).map((item) => (
          <button
            key={item}
            onClick={() => setViewport(item)}
            className={`ui-control whitespace-nowrap px-1.5 py-1 ${viewport === item ? "border-[#8f79ed66] bg-[#7058d833] text-[#dfd5ff]" : "text-[#7e89a6]"}`}
          >
            {t(`preview.${item}`)}
          </button>
        ))}
        <SelectMenu
          className="w-[4.5rem] shrink-0"
          value={String(zoom)}
          onValueChange={(value) => setZoom(Number(value))}
          ariaLabel={t("preview.zoom")}
          options={[75, 100, 125].map((value) => ({
            value: String(value),
            label: `${value}%`,
          }))}
        />
        <button
          className={`ui-control whitespace-nowrap px-1.5 py-1 ${inspectMode ? "border-[#8f79ed66] bg-[#8062fa33] text-[#dfd5ff]" : "text-[#7e89a6]"}`}
          onClick={() => setInspectMode((value) => !value)}
          aria-pressed={inspectMode}
        >
          {t("preview.inspect")}
        </button>
        <button
          className={`ui-control ml-auto whitespace-nowrap px-1.5 py-1 ${autoRefresh ? "border-[#55dbaa33] text-[#85eac0]" : "text-[#7e89a6]"}`}
          onClick={() => setAutoRefresh((value) => !value)}
          aria-pressed={autoRefresh}
        >
          {t("preview.autoRefresh")}
        </button>
        <button
          className={`ui-control whitespace-nowrap px-1.5 py-1 ${allowNetwork ? "border-[#55dbaa33] text-[#85eac0]" : "text-[#7e89a6]"}`}
          onClick={toggleNetwork}
          aria-pressed={allowNetwork}
          title={t(
            allowNetwork ? "preview.networkAllowed" : "preview.networkBlocked",
          )}
        >
          {t("preview.networkResources")}
        </button>
        <button
          className="ui-control p-1 text-base text-[#95a1ba] hover:rotate-180 hover:text-[#dce4fb]"
          onClick={refresh}
          aria-label={t("refreshPreview")}
        >
          ↻
        </button>
      </div>
      <div className="relative grid min-h-[180px] place-items-center overflow-auto bg-[#080c18] p-3">
        <div
          className="relative h-full min-h-[180px] w-full overflow-hidden rounded-[10px] border border-[#3a425f] bg-white shadow-[0_15px_30px_#0005] transition-[width] duration-300"
          style={{ width: viewportWidths[viewport], maxWidth: "100%" }}
        >
          <div
            className="h-full w-full"
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: "top left",
              width: `${10000 / zoom}%`,
              height: `${10000 / zoom}%`,
            }}
          >
            <iframe
              ref={iframe}
              key={`${version}-${preview.document.length}-${viewport}-${htmlEntryPath}`}
              className="h-full min-h-[180px] w-full border-0"
              title={t("livePreview")}
              sandbox="allow-scripts"
              srcDoc={preview.document}
              onLoad={sendInspectMode}
            />
          </div>
        </div>
        {(isUpdating || isBuilding) && (
          <span className="absolute right-3 top-3 rounded bg-[#171e31e8] px-2 py-1 font-mono text-[9px] text-[#c6b8ff] shadow">
            {isBuilding ? t("preview.building") : t("preview.waiting")}
          </span>
        )}
      </div>
      <div className="grid min-h-0 grid-rows-[34px_minmax(0,1fr)] border-t border-[#2a324a] bg-[#0d1220] font-mono text-[9px]">
        <div className="flex items-center gap-4 border-b border-[#222a42] px-3 text-[#737f9b]">
          <button
            className={`h-[34px] border-b ${activeTab === "console" ? "border-[#ae93ff] text-[#c9b8ff]" : "border-transparent hover:text-[#c6cee5]"}`}
            onClick={() => setActiveTab("console")}
          >
            {t("preview.console")}{" "}
            {messages.length ? `(${messages.length})` : ""}
          </button>
          <button
            className={`h-[34px] border-b ${activeTab === "problems" ? "border-[#ae93ff] text-[#c9b8ff]" : "border-transparent hover:text-[#c6cee5]"}`}
            onClick={() => setActiveTab("problems")}
          >
            {t("preview.problems")}{" "}
            {problems.length ? `(${problems.length})` : ""}
          </button>
          <button
            className={`h-[34px] border-b ${activeTab === "inspector" ? "border-[#ae93ff] text-[#c9b8ff]" : "border-transparent hover:text-[#c6cee5]"}`}
            onClick={() => setActiveTab("inspector")}
          >
            {t("preview.inspector")}
          </button>
          {activeTab === "console" && (
            <button
              className="ml-auto rounded px-1.5 py-1 text-[#8e99b3] hover:bg-white/10 hover:text-[#d5ddef]"
              onClick={() => setMessages([])}
            >
              {t("preview.clearConsole")}
            </button>
          )}
        </div>
        <div className="min-h-0 overflow-auto">
          {activeTab === "console" ? (
            messages.length ? (
              messages.map((message, index) => (
                <p
                  key={`${index}-${message.message}`}
                  className={`m-0 border-b border-[#1d2438] px-3 py-1.5 leading-4 ${message.level === "error" ? "text-[#ff9bad]" : message.level === "warn" ? "text-[#f1c37e]" : "text-[#aeb8d1]"}`}
                >
                  <b className="mr-1 font-normal opacity-70">{message.level}</b>
                  {message.message}
                </p>
              ))
            ) : (
              <p className="px-3 py-3 text-[#69748e]">
                {t("preview.emptyConsole")}
              </p>
            )
          ) : activeTab === "problems" ? (
            problems.length ? (
              <ul className="m-0 list-none p-0">
                {problems.map((problem, index) =>
                  problem.code === "runtimeError" ? (
                    <li
                      key={`${problem.code}-${index}`}
                      className="border-b border-[#20283d] px-3 py-2 text-[10px] leading-4 text-[#ff9bad]"
                    >
                      × {problem.value}
                    </li>
                  ) : (
                    <PreviewProblem
                      key={`${problem.code}-${index}`}
                      diagnostic={problem}
                    />
                  ),
                )}
              </ul>
            ) : (
              <p className="px-3 py-3 text-[#69748e]">
                {t("preview.emptyProblems")}
              </p>
            )
          ) : inspectedElement ? (
            <dl className="m-0 grid grid-cols-[72px_1fr] gap-x-2 gap-y-1.5 p-3 text-[10px] leading-4">
              <dt className="text-[#71809d]">{t("preview.selector")}</dt>
              <dd className="m-0 break-all text-[#cbbdff]">
                {inspectedElement.selector}
              </dd>
              <dt className="text-[#71809d]">{t("preview.dimensions")}</dt>
              <dd className="m-0 text-[#d2daef]">
                {inspectedElement.width} × {inspectedElement.height}
              </dd>
              {inspectedElement.id && (
                <>
                  <dt className="text-[#71809d]">{t("preview.id")}</dt>
                  <dd className="m-0 break-all text-[#d2daef]">
                    {inspectedElement.id}
                  </dd>
                </>
              )}
              {inspectedElement.classes && (
                <>
                  <dt className="text-[#71809d]">{t("preview.classes")}</dt>
                  <dd className="m-0 break-all text-[#d2daef]">
                    {inspectedElement.classes}
                  </dd>
                </>
              )}
              {inspectedElement.text && (
                <>
                  <dt className="text-[#71809d]">{t("preview.text")}</dt>
                  <dd className="m-0 break-words text-[#aeb8d1]">
                    {inspectedElement.text}
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p className="px-3 py-3 text-[#69748e]">
              {t("preview.inspectorEmpty")}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
