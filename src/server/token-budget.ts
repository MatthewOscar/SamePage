const PUBLIC_TOKEN_BUDGET = 7_500;
const STRUCTURED_PROMPT_OVERHEAD = 1_650;

export interface TokenBudgetEstimate {
  estimatedTokens: number;
  withinBudget: boolean;
  limit: number;
}

/** Conservative character-based preflight; provider usage remains authoritative. */
export function estimateWorkflowTokens(value: unknown): TokenBudgetEstimate {
  const characters = JSON.stringify(value).length;
  const estimatedTokens = Math.ceil(characters / 3.5) + STRUCTURED_PROMPT_OVERHEAD;
  return {
    estimatedTokens,
    withinBudget: estimatedTokens <= PUBLIC_TOKEN_BUDGET,
    limit: PUBLIC_TOKEN_BUDGET,
  };
}
