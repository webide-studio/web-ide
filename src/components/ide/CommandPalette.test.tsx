import { I18nextProvider } from "react-i18next";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { CommandPalette } from "./CommandPalette";

describe("command palette UX", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("exposes dialog semantics and closes with Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <CommandPalette
          query=""
          files={[]}
          onQueryChange={vi.fn()}
          onClose={onClose}
          onSelectFile={vi.fn()}
          onRun={vi.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByRole("dialog", { name: "COMMANDS" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes when a touch pointer taps the backdrop", () => {
    const onClose = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <CommandPalette
          query=""
          files={[]}
          onQueryChange={vi.fn()}
          onClose={onClose}
          onSelectFile={vi.fn()}
          onRun={vi.fn()}
        />
      </I18nextProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "COMMANDS" });
    fireEvent.pointerDown(dialog.parentElement as HTMLElement, { pointerId: 1, pointerType: "touch", isPrimary: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
