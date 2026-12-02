// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LegalMarkdown } from "./legal-markdown";

describe("LegalMarkdown", () => {
  it("renders headings, lists and inline code", () => {
    const { container } = render(<LegalMarkdown source={"# Titel\n\n## Abschnitt\n\n- eins\n- `zwei`\n"} />);
    expect(container.querySelector("h1")).toHaveTextContent("Titel");
    expect(container.querySelector("h2")).toHaveTextContent("Abschnitt");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("code")).toHaveTextContent("zwei");
  });

  it("never passes raw HTML or javascript: links through", () => {
    const { container } = render(
      <LegalMarkdown
        source={'Text <script>alert(1)</script> <img src=x onerror="alert(2)">\n\n[Link](javascript:alert(3))\n'}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
    expect(container.querySelector("a")?.getAttribute("href") ?? "").not.toContain("javascript:");
  });
});
