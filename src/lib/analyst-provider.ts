import OpenAI from "openai";
import { LengthFinishReasonError } from "openai/error";
import { z } from "zod";
import { getEncoding } from "js-tiktoken";
import {
  aiConfig,
  aiModel,
  completionBudget,
  providerKey,
  type AiConfig,
  type AiPreferences,
  type GroqModel,
} from "../config/ai.ts";
import { pii } from "../features/ai-pilot/analyst.ts";
import { conciseBrief, conciseText } from "../features/ai-pilot/brief.ts";

const instructions =
  "BD SOLASO. Trả JSON, tiếng Việt gọn. f là độ phù hợp SOLASO: 0 có bằng chứng bất lợi mạnh, 50 chưa rõ, 70 phù hợp thử nghiệm. a tiếp cận người có quyền, s tiềm năng ký. Chấm độc lập, dùng thang 0–100; chưa rõ thì khoảng rộng. ch chỉ dùng kênh có sẵn; soBo là ba điểm tham khảo. Chuỗi hoặc trụ sở thì hỏi đầu mối duyệt. who nêu vai trò hoặc đầu mối cần hỏi dù chưa rõ; yes/no tối đa hai ý; say tối đa 50 từ; close chốt bước khả thi; ev là hai dữ kiện, ask là câu hỏi ngắn. Mỗi đề xuất bám ít nhất một tín hiệu cụ thể. Có số thì có thể gọi hỏi đầu mối; không tự chọn giờ vắng hay cho rằng chủ có mặt. Với ít review, hỏi thêm thay vì kết luận. Chỉ dùng facts được duyệt. Không suy diễn quyền, nhu cầu, doanh thu, chiết khấu, hiệu quả hoặc xác suất. Khớp từng id.";
const shape = ' Đúng các khóa JSON {"items":[{"id":"ID","f":65,"a":{"p":50,"l":25,"h":80},"s":{"p":55,"l":25,"h":80},"c":"L","ch":"none","who":"<vai trò cần hỏi>","how":"<kênh và lý do>","yes":[],"no":[],"say":"<câu nói với cửa hàng>","close":"<bước hẹn chốt>","next":"<việc cần làm>","ev":[],"ask":[]}]}. Hãy viết nội dung thật vào các trường, không chép phần trong ngoặc nhọn. Có kênh thì phải điền who/how/say/close/next. c=L/M/H; ch=call,visit,zalo,facebook,email,none.';
const point = z.number().int().min(0).max(100);
const range = z.strictObject({ p: point, l: point, h: point }).refine(({p,l,h})=>l<=p&&p<=h);
const row = z.strictObject({
  id: z.string(),
  f: point.describe("SOLASO fit 0–100; 50 if unknown"),
  a: range,
  s: range,
  c: z.enum(["L", "M", "H"]),
  ch: z.enum(["call", "visit", "zalo", "facebook", "email", "none"]),
  who: z.string(),
  how: z.string(),
  yes: z.array(z.string()),
  no: z.array(z.string()),
  say: z.string(),
  close: z.string(),
  next: z.string(),
  ev: z.array(z.string()),
  ask: z.array(z.string()),
});
const contract = z.strictObject({ items: z.array(row) });
const channels = {
  call: "Gọi điện",
  visit: "Gặp trực tiếp",
  zalo: "Zalo",
  facebook: "Facebook",
  email: "Email",
  none: "Chưa đủ dữ liệu",
} as const;
const certainty = { L: "Thấp", M: "Trung bình", H: "Cao" } as const;
const appRange = ({ l, h }: z.infer<typeof range>) => ({ low: l, high: h });

function convert(value: z.infer<typeof row>) {
  const quickBrief = conciseBrief({
    quickSummary: "",
    targetDecisionMaker: value.who,
    approachStrategy: value.how,
    opportunities: value.yes.slice(0, 2),
    barriers: value.no,
    openingScript: value.say,
    discoveryQuestions: value.ask,
    closingStrategy: [value.close],
    nextAction: value.next,
  });
  return {
    quickBrief,
    summary:
      quickBrief.approachStrategy ||
      quickBrief.nextAction ||
      "Chưa đủ dữ kiện để tư vấn.",
    strengths: quickBrief.opportunities,
    barriers: quickBrief.barriers,
    channelReason: conciseText(value.how, 150),
    salesAngle: quickBrief.opportunities[0] ?? "",
    openingScript: conciseText(value.say, 180),
    qualificationQuestions: quickBrief.discoveryQuestions,
    suggestedOfferDirection: quickBrief.closingStrategy[0] ?? "",
    nextAction: quickBrief.nextAction,
    missingInformation: [],
    recommendedChannel: channels[value.ch],
    confidenceLevel: certainty[value.c],
    supportingEvidence: value.ev
      .filter((s) => s.trim())
      .slice(0, 2)
      .map((s) => conciseText(s, 140)),
    assumptions: [],
    contextualScores: {
      businessFitScore: value.f,
      contactabilityScore: value.a.p,
      signingPotentialScore: value.s.p,
      contactabilityRange: appRange(value.a),
      signingPotentialRange: appRange(value.s),
    },
  };
}
let encoding: ReturnType<typeof getEncoding> | undefined;
const tokens = (text: string) =>
  (encoding ??= getEncoding("o200k_base")).encode(text, [], []).length;
const system = (mode: AiPreferences["mode"]) =>
  instructions +
  shape +
  (mode === "deep"
    ? " Xét khả năng phải qua trụ sở, độ tin cậy của kênh và rào cản thực thi trước khi đề xuất bước chốt."
    : "");
export type CompactRequest = {
  facts: string[];
  items: ({ id: string } & Record<string, unknown>)[];
};
export function tokenEstimate(
  data: CompactRequest,
  completion: number,
  mode: AiPreferences["mode"],
) {
  const parts = {
    system: tokens(system(mode)),
    context: tokens(JSON.stringify(data.facts)),
    merchants: tokens(JSON.stringify(data.items)),
  };
  return {
    ...parts,
    reserved: parts.system + parts.context + parts.merchants + 64 + completion,
  };
}
type HeaderSource = { get(name: string): string | null };
export function readGroqLimits(headers: HeaderSource | null | undefined) {
  const integer = (name: string) => {
    const raw = headers?.get(name);
    return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
  };
  const retry = headers?.get("retry-after");
  const retryAfter =
    retry && /^\d+(?:\.\d+)?$/.test(retry)
      ? Math.ceil(Number(retry))
      : undefined;
  const seconds = (name: string) => {
    const raw = headers?.get(name);
    if (!raw) return undefined;
    const parts = [...raw.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)];
    if (!parts.length) return undefined;
    const scales = { ms: 0.001, s: 1, m: 60, h: 3600 };
    return Math.ceil(
      parts.reduce(
        (sum, part) =>
          sum + Number(part[1]) * scales[part[2] as keyof typeof scales],
        0,
      ),
    );
  };
  return {
    retryAfter,
    requestsLimit: integer("x-ratelimit-limit-requests"),
    requestsRemaining: integer("x-ratelimit-remaining-requests"),
    tokensLimit: integer("x-ratelimit-limit-tokens"),
    tokensRemaining: integer("x-ratelimit-remaining-tokens"),
    requestsReset: seconds("x-ratelimit-reset-requests"),
    tokensReset: seconds("x-ratelimit-reset-tokens"),
  };
}
export function providerError(error: unknown) {
  const e = error as
    | { status?: number; code?: string; name?: string; headers?: HeaderSource }
    | undefined;
  const label = "Groq";
  const status = e?.status;
  const limits = readGroqLimits(e?.headers);
  if (
    error instanceof LengthFinishReasonError ||
    (error instanceof InvalidProviderResult && error.truncated) ||
    e?.code === "context_length_exceeded" ||
    status === 413
  )
    return {
      status: 422,
      error: "Yêu cầu hoặc kết quả vượt giới hạn token của " + label + ".",
    };
  if (status === 401)
    return { status: 502, error: label + " API Key không hợp lệ." };
  if (status === 403)
    return {
      status: 502,
      error: label + " từ chối API Key hoặc quyền truy cập.",
    };
  if (
    status === 404 ||
    e?.code === "model_not_found" ||
    e?.code === "model_decommissioned"
  )
    return { status: 502, error: "Model " + label + " không khả dụng." };
  if (status === 429 || e?.code === "credit_balance_exhausted") {
    const quota =
      limits.requestsRemaining === 0 ||
      e?.code === "credit_balance_exhausted" ||
      e?.code === "insufficient_quota" ||
      (limits.retryAfter ?? 0) >= 3600;
    return {
      status: 429,
      retryAfter: limits.retryAfter,
      error: quota
        ? "Groq đã hết hạn mức miễn phí."
        : limits.tokensRemaining === 0 || e?.code === "tokens"
          ? "Đã chạm giới hạn token của Groq. Vui lòng thử lại sau."
          : label + " đang giới hạn yêu cầu (rate limit).",
    };
  }
  if (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    e?.name === "APIConnectionTimeoutError" ||
    e?.name === "AbortError"
  )
    return { status: 504, error: "Yêu cầu " + label + " quá thời gian." };
  if (error instanceof OpenAI.APIConnectionError || (status && status >= 500))
    return { status: 502, error: "Không thể kết nối dịch vụ " + label + "." };
  if (status === 400 && e?.code !== "json_validate_failed")
    return {
      status: 502,
      error: label + " từ chối tham số yêu cầu (HTTP 400).",
    };
  return {
    status: 502,
    error: label + " trả về dữ liệu phân tích không đúng cấu trúc.",
  };
}
export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  providerCachedTokens?: number;
};

export class InvalidProviderResult extends Error {
  readonly usage: TokenUsage;
  readonly limits: ReturnType<typeof readGroqLimits>;
  readonly truncated: boolean;
  readonly reason: string;
  constructor(
    usage: TokenUsage,
    limits: ReturnType<typeof readGroqLimits>,
    truncated: boolean,
    reason = "invalid-json",
  ) {
    super(
      truncated ? "Groq completion truncated" : "Unusable structured response",
    );
    this.usage = usage;
    this.limits = limits;
    this.truncated = truncated;
    this.reason = reason;
  }
}
export async function requestBriefs(
  data: CompactRequest,
  options: {
    cfg?: AiConfig;
    mode?: AiPreferences["mode"];
    model?: GroqModel;
    client?: OpenAI;
  } = {},
) {
  const {
    cfg = aiConfig(),
    mode = "economy",
    model = aiModel(cfg, mode),
    client,
  } = options;
  const ids = data.items.map(({ id }) => id);
  if (!ids.length || ids.length > 5 || new Set(ids).size !== ids.length)
    throw new Error("Invalid merchant selection");
  const key = providerKey();
  if (!key && !client) throw new Error("Missing API key");
  const sdk =
    client ??
    new OpenAI({
      apiKey: key,
      baseURL: cfg.GROQ_BASE_URL,
      maxRetries: 0,
      timeout: cfg.AI_TIMEOUT_MS,
    });
  const maxTokens = Math.min(4096, completionBudget(cfg, mode) * ids.length);
  const { data: result, response } = await sdk.chat.completions
    .create({
      model,
      reasoning_effort: "low",
      max_completion_tokens: maxTokens,
      messages: [
        { role: "system", content: system(mode) },
        { role: "user", content: JSON.stringify(data) },
      ],
      response_format: { type: "json_object" },
    })
    .withResponse();
  const choice = result.choices[0];
  const limits = readGroqLimits(response.headers);
  const usage = {
    inputTokens: result.usage?.prompt_tokens ?? 0,
    outputTokens: result.usage?.completion_tokens ?? 0,
    reasoningTokens: result.usage?.completion_tokens_details?.reasoning_tokens,
    providerCachedTokens: result.usage?.prompt_tokens_details?.cached_tokens,
  };
  let value: unknown;
  try {
    value = JSON.parse(choice?.message.content ?? "");
  } catch {
    /* Response may have reached the token budget. */
  }
  const parsed = contract.safeParse(value);
  const received = parsed.success
    ? new Map(parsed.data.items.map((item) => [item.id, item]))
    : new Map<string, z.infer<typeof row>>();
  const inadequate = data.items.some((merchant) => {
    const item=received.get(merchant.id);
    if(!item||!Array.isArray(merchant.kenh)||!merchant.kenh.length) return false;
    return [item.who,item.how,item.say,item.close,item.next].some(text=>!text.trim() || /<[^>]+>/u.test(text));
  });
  if (
    inadequate ||
    !result.usage ||
    choice?.finish_reason !== "stop" ||
    !parsed.success ||
    parsed.data.items.length !== ids.length ||
    received.size !== ids.length ||
    ids.some((id) => !received.has(id)) ||
    pii.test(JSON.stringify(value))
  ) {
    throw new InvalidProviderResult(
      usage,
      limits,
      choice?.finish_reason === "length",
      inadequate ? "blank-brief" : !parsed.success ? parsed.error.issues.map(issue=>issue.path.join(".")+":"+issue.code).slice(0,4).join(",") || "schema" : parsed.data.items.length!==ids.length ? "wrong-count:"+parsed.data.items.length : received.size!==ids.length || ids.some(id=>!received.has(id)) ? "mismatched-ids" : choice?.finish_reason!=="stop" ? "finish-"+choice?.finish_reason : !result.usage ? "missing-usage" : "pii",
    );
  }
  return {
    ...usage,
    limits,
    items: ids.map((id) => ({ id, parsed: convert(received.get(id)!) })),
  };
}
