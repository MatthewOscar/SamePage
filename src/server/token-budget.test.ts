import { describe, expect, it } from "vitest";
import { estimateWorkflowTokens } from "./token-budget";

describe("estimateWorkflowTokens", () => {
  it("accepts a normal classroom worksheet", () => {
    expect(estimateWorkflowTokens({ text: "Food chains ".repeat(200) }).withinBudget).toBe(true);
  });

  it("rejects an oversized workflow before provider spend", () => {
    expect(estimateWorkflowTokens({ text: "x".repeat(40_000) }).withinBudget).toBe(false);
  });
});
