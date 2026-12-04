import type { readGroqLimits } from "../../lib/analyst-provider.ts";
export type GroqRate = {
  pauseUntil?: number;
  requestsLimit?: number;
  tokensLimit?: number;
  observedAt?: number;
  requests?: number;
  requestsUntil?: number;
  tokens?: number;
  tokensUntil?: number;
};
export function snapshotRate(
  headers: ReturnType<typeof readGroqLimits>,
  now = Date.now(),
): GroqRate {
  return {
    observedAt: now,
    requestsLimit: headers.requestsLimit,
    tokensLimit: headers.tokensLimit,
    requests: headers.requestsRemaining,
    requestsUntil: now + (headers.requestsReset ?? 86400) * 1000,
    tokens: headers.tokensRemaining,
    tokensUntil: now + (headers.tokensReset ?? 60) * 1000,
  };
}
export function groqWait(
  state: GroqRate | undefined,
  tokens: number,
  now = Date.now(),
) {
  const waits = [state?.pauseUntil ?? 0];
  if (state?.requests === 0) waits.push(state.requestsUntil ?? 0);
  if (state?.tokens !== undefined && state.tokens < tokens)
    waits.push(state.tokensUntil ?? 0);
  return Math.max(0, Math.ceil((Math.max(...waits) - now) / 1000));
}
export const groqFreeLimits = { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 };
