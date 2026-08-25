import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownMessage } from "./MarkdownMessage";

describe("MarkdownMessage", () => {
  it("renders markdown structure instead of raw syntax", () => {
    render(<MarkdownMessage content={"# Title\n\n- item one\n- item two\n\n**bold** text"} />);
    expect(screen.getByRole("heading", { level: 1, name: "Title" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("bold").tagName).toBe("STRONG");
  });

  it("renders GFM tables", () => {
    render(<MarkdownMessage content={"| a | b |\n| - | - |\n| 1 | 2 |"} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("b")).toHaveProperty("tagName", "TH");
  });

  it("opens external links in a new tab without opener access", () => {
    render(<MarkdownMessage content="[docs](https://example.test/guide)" />);
    const link = screen.getByRole("link", { name: "docs" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("href", "https://example.test/guide");
  });

  it("keeps fenced code blocks intact", () => {
    const { container } = render(<MarkdownMessage content={"```ts\nconst x = 1\n```"} />);
    const code = container.querySelector("pre code");
    expect(code).not.toBeNull();
    expect(code?.textContent).toContain("const x = 1");
  });

  it("renders inline markdown inside user bubbles when inverted", () => {
    const { container } = render(<MarkdownMessage content="`npm run dev`" inverted />);
    expect(container.firstElementChild?.className).toContain("md-message-inverted");
    expect(container.querySelector("code")?.textContent).toBe("npm run dev");
  });
});
