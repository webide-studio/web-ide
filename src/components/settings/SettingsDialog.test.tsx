import { I18nextProvider } from "react-i18next";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { defaultEditorSettings } from "../../stores/ide/persistence";
import { useIdeStore } from "../../stores/ide";
import { resetSettingsStore, useSettingsStore } from "../../stores/useSettingsStore";
import { SettingsDialog } from "./SettingsDialog";

describe("settings dialog", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    resetSettingsStore();
    useIdeStore.setState({ editorSettings: { ...defaultEditorSettings } });
  });

  it("opens a section, updates editor preferences, and closes with Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <SettingsDialog onClose={onClose} />
      </I18nextProvider>,
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editor" }));
    await user.click(screen.getByRole("switch", { name: "Format on save" }));
    expect(useIdeStore.getState().editorSettings.formatOnSave).toBe(true);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("filters settings by search query", async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <SettingsDialog onClose={vi.fn()} />
      </I18nextProvider>,
    );
    await user.type(screen.getByPlaceholderText("Search settings"), "format on save");
    expect(screen.getByRole("switch", { name: "Format on save" })).toBeInTheDocument();
    expect(screen.queryByText("Startup view")).not.toBeInTheDocument();
  });

  it("writes language preference from the general section", async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <SettingsDialog onClose={vi.fn()} />
      </I18nextProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Language" }));
    await user.click(screen.getByRole("option", { name: "中文" }));
    expect(useSettingsStore.getState().preferences.language).toBe("zh");
  });

  it("localizes the notifications section in Chinese", async () => {
    await i18n.changeLanguage("zh");
    render(
      <I18nextProvider i18n={i18n}>
        <SettingsDialog onClose={vi.fn()} />
      </I18nextProvider>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "通知" }));
    expect(screen.getByText("浏览器推送提醒与投递服务")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "启用推送通知" })).toBeInTheDocument();
    expect(screen.queryByText("settings.notifications.title")).not.toBeInTheDocument();
  });
});
