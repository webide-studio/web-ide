import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { File } from "@phosphor-icons/react";
import type { WorkspaceFile } from "../../types/workspace";
import { assetDataUrl, assetSize } from "../../utils/workspaceAsset";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AssetViewer({ file }: { file: WorkspaceFile }) {
  const { t } = useTranslation();
  const url = useMemo(() => assetDataUrl(file), [file]);
  const mimeType = file.mimeType ?? "application/octet-stream";
  const kind = mimeType.startsWith("image/")
    ? "image"
    : mimeType.startsWith("audio/")
      ? "audio"
      : mimeType.startsWith("video/")
        ? "video"
        : mimeType === "application/pdf"
          ? "pdf"
          : "other";
  return (
    <div className="grid h-full min-h-0 grid-rows-[1fr_auto] bg-canvas-deep p-5">
      <div className="grid min-h-0 place-items-center overflow-auto rounded-lg border border-line bg-canvas p-4 shadow-inner">
        {kind === "image" ? (
          <img
            src={url}
            alt={file.name}
            className="max-h-full max-w-full rounded object-contain shadow-[0_16px_35px_rgba(5,9,16,.32)]"
          />
        ) : kind === "audio" ? (
          <audio src={url} controls className="max-w-full" />
        ) : kind === "video" ? (
          <video src={url} controls className="max-h-full max-w-full rounded shadow-[0_16px_35px_rgba(5,9,16,.32)]" />
        ) : kind === "pdf" ? (
          <iframe src={url} title={file.name} className="h-full min-h-[360px] w-full rounded border-0 bg-white" />
        ) : (
          <div className="text-center font-mono">
            <p className="mb-0 mt-0 text-accent">
              <File size={34} weight="light" aria-hidden="true" />
            </p>
            <p className="mt-3 text-xs text-ink">{t("asset.binaryAsset")}</p>
            <p className="mt-1 text-[10px] text-faint">{mimeType}</p>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between rounded-md border border-line bg-panel px-3 py-2 font-mono text-[10px] text-dim">
        <span className="truncate pr-4">
          {mimeType} · {formatBytes(assetSize(file))}
        </span>
        <a href={url} download={file.name} className="ui-button-primary px-2 py-1">
          {t("asset.download")}
        </a>
      </div>
    </div>
  );
}
