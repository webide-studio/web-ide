import { useEffect } from "react";
import { ArrowElbowDownLeft, MagnifyingGlass, Play } from "@phosphor-icons/react";
import { FileIcon } from "./FileIcon";
import type { WorkspaceFile } from "../../types/workspace";
import { useTranslation } from "react-i18next";

type CommandPaletteProps = {
  query: string;
  files: WorkspaceFile[];
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onSelectFile: (id: string) => void;
  onRun: () => void;
};

const paletteRow =
  "mx-1.5 flex w-[calc(100%_-_12px)] items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-dim transition-all duration-150 hover:translate-x-0.5 hover:bg-accent/10 hover:text-ink";
const paletteKbd = "ml-auto rounded-md border border-line bg-deep px-1.5 py-0.5 font-mono text-[9px] text-faint";

export function CommandPalette({ query, files, onQueryChange, onClose, onSelectFile, onRun }: CommandPaletteProps) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-20 grid place-items-start justify-center bg-deep/65 px-4 pt-[13vh] backdrop-blur-[5px] max-[760px]:pt-[74px]"
      onPointerDown={onClose}
    >
      <div
        className="ui-dialog w-full max-w-[590px] animate-[ui-enter_220ms_ease-out] overflow-hidden rounded-xl"
        role="dialog"
        aria-modal="true"
        aria-label={t("commands")}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <label className="flex h-[58px] items-center gap-3 border-b border-line px-4 text-dim">
          <MagnifyingGlass size={15} className="text-accent" />
          <input
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
            autoFocus
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t("search")}
          />
          <kbd className="rounded-md border border-line bg-deep px-1.5 py-0.5 font-mono text-[9px] text-faint">ESC</kbd>
        </label>
        <small className="block px-3.5 pb-1.5 pt-2.5 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
          {t("files")}
        </small>
        {files.map((file) => (
          <button className={paletteRow} key={file.id} onClick={() => onSelectFile(file.id)}>
            <FileIcon type={file.type} />
            {file.name}
            <kbd className={paletteKbd}>
              <ArrowElbowDownLeft size={9} className="mb-px inline align-middle" aria-hidden="true" />
            </kbd>
          </button>
        ))}
        {!files.length && <p className="px-3.5 pb-2 pt-1 text-xs text-faint">{t("noResults")}</p>}
        <small className="block px-3.5 pb-1.5 pt-2.5 font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
          {t("commands")}
        </small>
        <button className={`${paletteRow} mb-3`} onClick={onRun}>
          <Play size={12} weight="fill" className="text-accent" />
          {t("runProject")}
          <kbd className={paletteKbd}>
            <ArrowElbowDownLeft size={9} className="mb-px inline align-middle" aria-hidden="true" />
          </kbd>
        </button>
      </div>
    </div>
  );
}
