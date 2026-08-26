import { I18nextProvider } from "react-i18next";
import type { ComponentProps } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { Explorer } from "./Explorer";
import type { WorkspaceFile, WorkspaceFolder } from "../../types/workspace";

const archiveMocks = vi.hoisted(() => ({
  downloadBlob: vi.fn(),
  exportWorkspaceArchive: vi.fn(),
  importWorkspaceArchive: vi.fn(),
}));

vi.mock("../../utils/workspaceArchive", () => archiveMocks);

const files: WorkspaceFile[] = [
  { id: "app", name: "App.tsx", path: "src/App.tsx", type: "tsx", content: "" },
  { id: "style", name: "styles.css", path: "src/styles.css", type: "css", content: "" },
  { id: "root", name: "package.json", path: "package.json", type: "json", content: "" },
];
const folders: WorkspaceFolder[] = [{ id: "components", name: "components", path: "src/components" }];

function renderExplorer(overrides: Partial<ComponentProps<typeof Explorer>> = {}) {
  const props: ComponentProps<typeof Explorer> = {
    files,
    folders,
    activeId: "app",
    isOpen: true,
    status: "saved",
    onClose: vi.fn(),
    onSelect: vi.fn(),
    onCreateFile: vi.fn((): { ok: true } => ({ ok: true })),
    onRenameFile: vi.fn((): { ok: true } => ({ ok: true })),
    onDeleteFiles: vi.fn(),
    onCreateFolder: vi.fn((): { ok: true } => ({ ok: true })),
    onRenameFolder: vi.fn((): { ok: true } => ({ ok: true })),
    onDeleteFolder: vi.fn((): { ok: true } => ({ ok: true })),
    onReplaceWorkspace: vi.fn(async () => {}),
    onResetWorkspace: vi.fn(async () => {}),
    ...overrides,
  };
  return {
    ...render(
      <I18nextProvider i18n={i18n}>
        <Explorer {...props} />
      </I18nextProvider>,
    ),
    props,
  };
}

describe("Explorer integration", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    archiveMocks.downloadBlob.mockReset();
    archiveMocks.exportWorkspaceArchive.mockReset();
    archiveMocks.importWorkspaceArchive.mockReset();
  });

  it("renders nested folders and selects files", async () => {
    const user = userEvent.setup();
    const { props } = renderExplorer();
    expect(screen.getByText("components")).toBeInTheDocument();
    await user.click(screen.getByText("styles.css"));
    expect(props.onSelect).toHaveBeenCalledWith("style");
  });

  it("creates a nested file through the dialog", async () => {
    const user = userEvent.setup();
    const { props } = renderExplorer();
    await user.click(screen.getByLabelText("New file"));
    await user.type(screen.getByPlaceholderText("for example: src/components/Button.tsx"), "src/components/Badge.tsx");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onCreateFile).toHaveBeenCalledWith("src/components/Badge.tsx");
  });

  it("shows localized validation feedback without closing the dialog", async () => {
    const user = userEvent.setup();
    const { props } = renderExplorer({
      onCreateFolder: vi.fn((): { ok: false; error: "pathExists" } => ({ ok: false, error: "pathExists" })),
    });
    await user.click(screen.getByLabelText("Create folder"));
    await user.type(screen.getByPlaceholderText("for example: src/components/Button.tsx"), "src");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onCreateFolder).toHaveBeenCalledWith("src");
    expect(screen.getByText("An item already exists at this path.")).toBeInTheDocument();
  });

  it("opens rename and delete flows for the active file", async () => {
    const user = userEvent.setup();
    const { props } = renderExplorer();
    const appRow = screen.getByText("App.tsx").closest(".group") as HTMLElement;
    await user.click(within(appRow).getByLabelText("Rename item"));
    const input = screen.getByDisplayValue("src/App.tsx");
    await user.clear(input);
    await user.type(input, "src/Main.tsx");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onRenameFile).toHaveBeenCalledWith("app", "src/Main.tsx");

    await user.click(within(appRow).getByLabelText("Delete"));
    expect(screen.getByText("Delete “src/App.tsx”? This change is persisted to your workspace.")).toBeInTheDocument();
    const deleteDialog = screen.getByText("Delete item").closest("form");
    await user.click(within(deleteDialog as HTMLElement).getByRole("button", { name: "Delete" }));
    expect(props.onDeleteFiles).toHaveBeenCalledWith(["app"]);
  });

  it("routes explicit folder actions to folder callbacks", () => {
    const { props } = renderExplorer();
    const buttons = screen.getAllByLabelText("Rename item");
    fireEvent.click(buttons[0]);
    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form") as HTMLFormElement);
    expect(props.onRenameFolder).toHaveBeenCalledWith("components", "src/components");
  });

  it("imports a ZIP workspace and reports the result", async () => {
    const user = userEvent.setup();
    const snapshot = {
      files: [{ id: "imported", name: "index.html", path: "index.html", type: "html" as const, content: "<main />" }],
      folders: [],
    };
    archiveMocks.importWorkspaceArchive.mockResolvedValue(snapshot);
    const { container, props } = renderExplorer();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["zip"], "workspace.zip", { type: "application/zip" }));
    await waitFor(() => expect(props.onReplaceWorkspace).toHaveBeenCalledWith(snapshot));
    expect(screen.getByText("Imported 1 files and 0 folders.")).toBeInTheDocument();
  });

  it("reports archive import failures without replacing the workspace", async () => {
    const user = userEvent.setup();
    archiveMocks.importWorkspaceArchive.mockRejectedValue(new Error("emptyArchive"));
    const { container, props } = renderExplorer();
    await user.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      new File(["zip"], "empty.zip", { type: "application/zip" }),
    );
    expect(await screen.findByText("The archive does not contain any files.")).toBeInTheDocument();
    expect(props.onReplaceWorkspace).not.toHaveBeenCalled();
  });

  it("exports the workspace and downloads the active file", async () => {
    const user = userEvent.setup();
    archiveMocks.exportWorkspaceArchive.mockResolvedValue(new Blob(["archive"]));
    const { props } = renderExplorer();
    await user.click(screen.getByLabelText("Export ZIP"));
    await waitFor(() => expect(archiveMocks.exportWorkspaceArchive).toHaveBeenCalledWith({ files, folders }));
    expect(archiveMocks.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "web-ide-workspace.zip");
    expect(screen.getByText("Workspace archive downloaded.")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Download file"));
    expect(archiveMocks.downloadBlob).toHaveBeenLastCalledWith(expect.any(Blob), "App.tsx");
    expect(props.onReplaceWorkspace).not.toHaveBeenCalled();
  });

  it("confirms and resets the workspace", async () => {
    const user = userEvent.setup();
    const { props } = renderExplorer();
    await user.click(screen.getByLabelText("Reset workspace"));
    expect(
      screen.getByText("Replace every file and folder with the starter workspace? This cannot be undone."),
    ).toBeInTheDocument();
    await user.click(
      within(
        screen
          .getByText("Replace every file and folder with the starter workspace? This cannot be undone.")
          .closest("form") as HTMLFormElement,
      ).getByRole("button", { name: "Reset workspace" }),
    );
    await waitFor(() => expect(props.onResetWorkspace).toHaveBeenCalled());
  });
});
