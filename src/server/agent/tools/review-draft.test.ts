import { describe, expect, it } from "vitest";
import { reviewDraft } from "./review-draft";

describe("draft advice", () => {
  it("does not gate or rewrite a short chat", () => {
    expect(reviewDraft("Great question! Yes.").notes).toEqual([]);
  });
  it("flags observable draft habits, not quoted code or Markdown", () => {
    const words =
      "The report explains how the customer can review the result and decide what to do, using the material we have today. We can remove unnecessary parts without changing any of the evidence or data in the report. Make the conclusion clear for the person who will use it tomorrow. ";
    expect(
      reviewDraft(
        "Great question! " +
          words +
          "\n```\nin conclusion\n```\n> game-changing",
      ).notes,
    ).toHaveLength(1);
  });
  it("warns about dropped numbers, URLs, and negations without rewriting", () => {
    const original =
      "Do not change 12 GB. Read https://example.com/docs and run `test --safe`.";
    const report = reviewDraft("Change the amount to 13 GB.", original);
    expect(report.missingAnchors).toEqual([
      "not",
      "12 GB",
      "https://example.com/docs",
      "`test --safe`",
    ]);
    expect(report.disclaimer).toContain("Advisory only");
  });
});
