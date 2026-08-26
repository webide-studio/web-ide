import { I18nextProvider } from "react-i18next";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import type { GitHubWorkflowJob, GitHubWorkflowRun } from "../../types/github";
import { listGitHubWorkflowRuns, listWorkflowRunJobs, streamJobLog } from "../../services/githubActionsClient";
import { useGitHubStore } from "../../stores/useGitHubStore";
import { GitHubActions } from "./GitHubActions";

vi.mock("../../services/githubActionsClient", () => ({
  listGitHubWorkflowRuns: vi.fn(),
  listWorkflowRunJobs: vi.fn(),
  streamJobLog: vi.fn(),
}));

const listRuns = vi.mocked(listGitHubWorkflowRuns);
const listJobs = vi.mocked(listWorkflowRunJobs);
const streamLog = vi.mocked(streamJobLog);

function renderPanel() {
  return render(
    <I18nextProvider i18n={i18n}>
      <GitHubActions />
    </I18nextProvider>,
  );
}

async function chooseRepository(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("owner/repository"), "a/b");
  await user.click(screen.getByRole("button", { name: "Load workflow runs" }));
}

const run: GitHubWorkflowRun = {
  id: 7,
  name: "Quality",
  runNumber: 42,
  event: "push",
  branch: "main",
  headSha: "abc123",
  status: "completed",
  conclusion: "success",
  url: "https://github.com/a/b/actions/runs/7",
  startedAt: "2026-08-24T00:00:00Z",
  updatedAt: "2026-08-24T00:05:00Z",
};

const job: GitHubWorkflowJob = {
  id: 99,
  name: "build",
  status: "completed",
  conclusion: "success",
  startedAt: "2026-08-24T00:00:00Z",
  completedAt: "2026-08-24T00:03:00Z",
  url: "https://github.com/a/b/actions/runs/7/job/99",
  steps: [
    { number: 1, name: "Set up job", status: "completed", conclusion: "success" },
    { number: 2, name: "Build", status: "completed", conclusion: "success" },
  ],
};

describe("GitHub Actions panel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.clearAllMocks();
    useGitHubStore.setState({ repository: "", bffBaseUrl: "", bffLogin: "octo", bffChecking: false });
    listRuns.mockResolvedValue([run]);
    listJobs.mockResolvedValue([job]);
    streamLog.mockResolvedValue("");
  });

  it("loads runs and expands a run to reveal its jobs", async () => {
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await screen.findByRole("link", { name: /Quality/ });
    expect(listRuns).toHaveBeenCalledWith("a/b", "", { perPage: 12, baseUrl: "/api/github" });
    await user.click(screen.getByRole("button", { name: /View jobs: Quality/ }));
    expect(await screen.findByText("build")).toBeInTheDocument();
    expect(listJobs).toHaveBeenCalledWith("a/b", 7, "", { baseUrl: "/api/github" });
    expect(screen.getByText("2/2 steps")).toBeInTheDocument();
  });

  it("collapses an expanded run without refetching jobs", async () => {
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    const toggle = await screen.findByRole("button", { name: /View jobs: Quality/ });
    await user.click(toggle);
    await screen.findByText("build");
    await user.click(screen.getByRole("button", { name: /Hide jobs: Quality/ }));
    expect(screen.queryByText("build")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /View jobs: Quality/ }));
    expect(await screen.findByText("build")).toBeInTheDocument();
    expect(listJobs).toHaveBeenCalledTimes(1);
  });

  it("reports authorization failures", async () => {
    listRuns.mockRejectedValue(new Error("authorizationFailed"));
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("GitHub denied access to this repository.");
  });

  it("shows the empty state when no runs exist", async () => {
    listRuns.mockResolvedValue([]);
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    expect(await screen.findByText("No workflow runs found.")).toBeInTheDocument();
  });

  it("shows a failed step hint inside expanded jobs", async () => {
    listJobs.mockResolvedValue([
      {
        ...job,
        conclusion: "failure",
        steps: [
          { number: 1, name: "Set up job", status: "completed", conclusion: "success" },
          { number: 2, name: "Lint", status: "completed", conclusion: "failure" },
        ],
      },
    ]);
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await user.click(await screen.findByRole("button", { name: /View jobs: Quality/ }));
    expect(await screen.findByText("Failed at Lint")).toBeInTheDocument();
  });

  it("streams a failing job log and highlights the error line", async () => {
    const failedJob = { ...job, conclusion: "failure" as const };
    listJobs.mockResolvedValue([failedJob]);
    streamLog.mockImplementation(async (_repository, _jobId, _token, onChunk) => {
      onChunk("building project…\n");
      onChunk("\n##[error]Process completed with exit code 1.\n");
      return "";
    });
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await user.click(await screen.findByRole("button", { name: /View jobs: Quality/ }));
    await user.click(await screen.findByRole("button", { name: /View log: build/ }));
    expect(streamLog).toHaveBeenCalledWith("a/b", 99, "", expect.any(Function), {
      baseUrl: "/api/github",
      signal: expect.any(AbortSignal),
    });
    expect(await screen.findByText(/##\[error\]Process completed with exit code 1\./)).toBeInTheDocument();
    expect(screen.getByText(/##\[error\]/).closest("mark")).toHaveAttribute("data-log-error");
  });

  it("hides the log viewer when toggled closed", async () => {
    streamLog.mockImplementation(async (_repository, _jobId, _token, onChunk) => {
      onChunk("all good\n");
      return "";
    });
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await user.click(await screen.findByRole("button", { name: /View jobs: Quality/ }));
    const toggle = await screen.findByRole("button", { name: /View log: build/ });
    await user.click(toggle);
    expect(await screen.findByText("all good")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Hide log: build/ }));
    expect(screen.queryByText("all good")).not.toBeInTheDocument();
  });

  it("surfaces log failures as alerts", async () => {
    streamLog.mockRejectedValue(new Error("logNotFound"));
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await user.click(await screen.findByRole("button", { name: /View jobs: Quality/ }));
    await user.click(await screen.findByRole("button", { name: /View log: build/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Log is unavailable or has expired.");
  });

  it("shares the OAuth session connection through the GitHub store for agent tools", async () => {
    const user = userEvent.setup();
    renderPanel();
    await chooseRepository(user);
    await waitFor(() => {
      const { repository, bffLogin } = useGitHubStore.getState();
      expect(repository).toBe("a/b");
      expect(bffLogin).toBe("octo");
    });
  });

  it("offers OAuth sign-in without exposing a BFF address field", () => {
    useGitHubStore.setState({ repository: "", bffBaseUrl: "", bffLogin: null, bffChecking: false });
    renderPanel();
    expect(screen.getByRole("button", { name: "Sign in with GitHub" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/BFF base URL/i)).not.toBeInTheDocument();
  });
});
