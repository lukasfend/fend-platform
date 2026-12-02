// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./logo";

describe("Logo", () => {
  it("renders the knot monogram with two accent nodes", () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-label", "Fend");
    const circles = container.querySelectorAll("circle");
    expect(circles).toHaveLength(2);
    circles.forEach((c) => expect(c.getAttribute("fill")).toBe("var(--primary)"));
  });
});
