import { z } from "zod";
export const groqModels = [
  "openai/gpt-oss-20b",
  "openai/gpt-oss-120b",
] as const;
export const modelSchema = z.enum(groqModels);
export type GroqModel = z.infer<typeof modelSchema>;
const flag = z.enum(["true", "false"]);
export const aiModes = z.enum(["economy", "deep"]);
export const aiPreferences = z.strictObject({
  mode: aiModes,
  dailyTokenBudget: z.number().int().min(1000).max(200000),
  monthlyTokenBudget: z.number().int().min(1000).max(6200000),
});
export type AiPreferences = z.infer<typeof aiPreferences>;
const configSchema = z.object({
  AI_PROVIDER: z.literal("groq").default("groq"),
  GROQ_BASE_URL: z
    .literal("https://api.groq.com/openai/v1")
    .default("https://api.groq.com/openai/v1"),
  GROQ_FAST_MODEL: modelSchema.default(groqModels[0]),
  GROQ_DEEP_MODEL: modelSchema.default(groqModels[1]),
  GROQ_FALLBACK_MODEL: z.union([modelSchema, z.literal("")]).default(""),
  AI_ENABLED: flag.default("true"),
  GROQ_MAX_COMPLETION_TOKENS: z.coerce
    .number()
    .int()
    .min(400)
    .max(2048)
    .default(1400),
  GROQ_QUICK_COMPLETION_TOKENS: z.coerce
    .number()
    .int()
    .min(400)
    .max(1400)
    .default(650),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(30000),
  AI_HYBRID_RULE_WEIGHT: z.coerce.number().min(0).max(1).default(0.4),
  AI_DAILY_TOKEN_BUDGET: z.coerce
    .number()
    .int()
    .min(1000)
    .max(200000)
    .default(80000),
  AI_MONTHLY_TOKEN_BUDGET: z.coerce
    .number()
    .int()
    .min(1000)
    .max(6200000)
    .default(1200000),
  AI_MONTHLY_BUDGET_USD: z.coerce.number().pipe(z.literal(0)).default(0),
  AI_AUTO_ANALYSIS: z.literal("false").default("false"),
  AI_WEB_SEARCH_ENABLED: z.literal("false").default("false"),
});
export const aiConfig = () => configSchema.parse(process.env);
export type AiConfig = ReturnType<typeof aiConfig>;
export const providerKey = () => process.env.GROQ_API_KEY?.trim();
export function preferencesFor(value: unknown, cfg: AiConfig): AiPreferences {
  const saved = aiPreferences.safeParse(value);
  return saved.success
    ? saved.data
    : {
        mode: "economy",
        dailyTokenBudget: cfg.AI_DAILY_TOKEN_BUDGET,
        monthlyTokenBudget: cfg.AI_MONTHLY_TOKEN_BUDGET,
      };
}
export const aiModel = (
  cfg: AiConfig,
  mode: AiPreferences["mode"] = "economy",
) => (mode === "deep" ? cfg.GROQ_DEEP_MODEL : cfg.GROQ_FAST_MODEL);
export const rateKey = (model: GroqModel) =>
  model === groqModels[0] ? "oss20" : "oss120";
export const completionBudget = (cfg: AiConfig, mode: AiPreferences["mode"]) =>
  mode === "deep"
    ? cfg.GROQ_MAX_COMPLETION_TOKENS
    : cfg.GROQ_QUICK_COMPLETION_TOKENS;
