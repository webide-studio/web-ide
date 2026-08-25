import { I18nextProvider } from "react-i18next";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { PreviewPanel } from "./PreviewPanel";

const runtime = vi.hoisted(() => ({ build: vi.fn().mockResolvedValue({ diagnostics: [] }) }));

vi.mock("../../services/projectRuntimeClient", () => ({
  ProjectRuntimeClient: class {
    build = runtime.build;
    dispose = vi.fn();
  },
}));

describe("PreviewPanel integration", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("shows workspace diagnostics, supports viewports, and refreshes manually", async () => {
    const user = userEvent.setup();
    const onRun = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <PreviewPanel
          isOpen
          files={[{ id: "app", name: "App.tsx", path: "src/App.tsx", type: "tsx", content: "export default null" }]}
          version={0}
          onClose={vi.fn()}
          onRun={onRun}
        />
      </I18nextProvider>,
    );
    await user.click(screen.getByRole("button", { name: /^Problems/ }));
    expect(screen.getByText(/No HTML entry file was found/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mobile" }));
    expect(screen.getByTitle("LIVE PREVIEW").parentElement?.parentElement).toHaveStyle({ width: "390px" });
    await user.click(screen.getByRole("button", { name: "Network resources" }));
    expect(screen.getByRole("button", { name: "Network resources" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByLabelText("Refresh preview"));
    expect(onRun).toHaveBeenCalledOnce();
  });

  it("offers multiple entries, zoom, and inspect controls", async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <PreviewPanel
          isOpen
          files={[
            { id: "index", name: "index.html", path: "index.html", type: "html", content: "<main>Index</main>" },
            { id: "demo", name: "demo.html", path: "demo.html", type: "html", content: "<main>Demo</main>" },
          ]}
          version={0}
          onClose={vi.fn()}
          onRun={vi.fn()}
        />
      </I18nextProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Entry" }));
    await user.click(screen.getByRole("option", { name: "demo.html" }));
    expect(screen.getByRole("button", { name: "Entry" })).toHaveTextContent("demo.html");
    await user.click(screen.getByRole("button", { name: "Zoom" }));
    await user.click(screen.getByRole("option", { name: "125%" }));
    expect(screen.getByRole("button", { name: "Zoom" })).toHaveTextContent("125%");
    await user.click(screen.getByRole("button", { name: "Inspect" }));
    expect(screen.getByRole("button", { name: "Inspect" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Inspector" }));
    expect(screen.getByText(/Enable inspect mode/)).toBeInTheDocument();
  });
});
