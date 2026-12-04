import { pilotPlaybooks, selectPlaybook } from "../src/features/ai-pilot/playbook.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import OpenAI from "openai";
import { aiConfig, aiModel, preferencesFor } from "../src/config/ai.ts";
import {
  signalsFor,
  validateResult,
  output,
  briefFor,
} from "../src/features/ai-pilot/analyst.ts";
import { briefSchema } from "../src/features/ai-pilot/brief.ts";
import {
  providerError,
  requestBriefs,
  tokenEstimate,
  InvalidProviderResult,
} from "../src/lib/analyst-provider.ts";
import { approvedContext } from "../src/features/ai-pilot/compact-context.ts";
import { groqWait, snapshotRate } from "../src/features/ai-pilot/groq-rate.ts";

const merchant = {
  id: "fixture",
  name: "Tên riêng giả lập",
  code: "fixture",
  category: "Cafe",
  area: "Khu 0912345678",
  status: "archived",
  axio: {
    email: "private@example.invalid",
    phone: "0912345678",
    address: "Địa chỉ riêng",
    website: "https://example.invalid",
    technology: "WordPress",
  },
};
const mock = {
  confidenceLevel: "Cao",
  summary: "Dữ liệu đang thiếu.",
  strengths: [],
  barriers: [],
  recommendedChannel: "Gọi điện",
  channelReason: "Có tín hiệu.",
  salesAngle: "Khảo sát nhu cầu.",
  openingScript: "Xin chào.",
  qualificationQuestions: [],
  suggestedOfferDirection: "Khảo sát voucher.",
  nextAction: "Xác minh dữ liệu.",
  missingInformation: [],
  contextualScores: {
    businessFitScore: 60,
    contactabilityScore: 55,
    signingPotentialScore: 50,
    contactabilityRange: { low: 40, high: 70 },
    signingPotentialRange: { low: 30, high: 70 },
  },
  supportingEvidence: ["Có hotline cửa hàng"],
  assumptions: ["Cần xác minh chủ cửa hàng"],
  alternativeChannel: "Gặp trực tiếp" as const,
  decisionAnalysis: {
    hypotheses: ["unknown"],
    channelOwner: "Có thể là đầu mối của cửa hàng, chưa xác minh vai trò.",
    verify: "Hỏi ai có quyền quyết định hợp tác.",
    route: "Dùng kênh cửa hàng để xin chuyển tiếp.",
    headquarters: "Chưa xác định quy trình tại trụ sở.",
    presentation: "Xin lịch ngắn để giới thiệu dự án.",
  },
} as const;

test("payload loại PII, giữ kết quả định tính và chặn đề xuất tiếp cận", () => {
  const s = signalsFor(merchant);
  const json = JSON.stringify(s);
  for (const hidden of [
    merchant.name,
    merchant.axio.address,
    merchant.axio.phone,
    merchant.axio.email,
    merchant.axio.website,
  ])
    assert.ok(!json.includes(hidden));
  assert.deepEqual(s.available, []);
  const result = validateResult({ ...mock, opportunityScore: 99 }, s);
  assert.equal(
    output.parse({ ...result, alternativeChannel: null }).alternativeChannel,
    null,
  );
  assert.equal("opportunityScore" in result, false);
  assert.equal(result.recommendedChannel, "Không tiếp tục liên hệ");
  assert.equal(result.openingScript, "");
  assert.throws(() =>
    validateResult({ ...mock, summary: "Email private@example.invalid" }, s),
  );
});
test("phân loại lỗi xác thực, quota và timeout", () => {
  assert.equal(providerError({ status: 401 }).status, 502);
  assert.equal(
    providerError({ status: 429, code: "credit_balance_exhausted" }).status,
    429,
  );
  assert.equal(
    providerError({ name: "APIConnectionTimeoutError" }).status,
    504,
  );
});

test("Groq JSON, reasoning thấp và quota theo headers", async () => {
  const sdk = new OpenAI({
    apiKey: "fixture",
    baseURL: "https://api.groq.com/openai/v1",
    fetch: async (url, init) => {
      assert.match(String(url), /groq\.com\/openai\/v1\/chat\/completions$/);
      const body = JSON.parse(String(init?.body));
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.response_format.type, "json_object");
      assert.equal(body.messages[1].role, "user");
      assert.equal(body.max_completion_tokens, 650);
      assert.equal(body.model, "openai/gpt-oss-20b");
      assert.equal("store" in body, false);
      return Response.json(
        {
          choices: [
            {
              finish_reason: "stop",
              message: {
                role: "assistant",
                content: JSON.stringify({
                  items: [
                    {
                      id: "m1",
                      f: 60,
                      a: { p: 55, l: 40, h: 70 },
                      s: { p: 50, l: 30, h: 70 },
                      c: "M",
                      ch: "call",
                      who: "Hỏi quản lý phụ trách.",
                      how: "Gọi trước để xin khung giờ vắng.",
                      yes: Array(3).fill(
                        "Trao đổi về voucher " + "tín hiệu ".repeat(16),
                      ),
                      no: ["Chưa biết ai có quyền quyết định."],
                      say: "xin ".repeat(65),
                      ask: [
                        "Khung giờ nào cần thêm khách?",
                        "Ai duyệt?",
                        "Câu dư?",
                      ],
                      close: "Xin lịch gặp.",
                      next: "Xác nhận lịch.",
                      ev: ["Có số cửa hàng", "Có ngành hàng"],
                    },
                  ],
                }),
              },
            },
          ],
          usage: {
            prompt_tokens: 710,
            completion_tokens: 352,
            total_tokens: 1062,
            completion_tokens_details: { reasoning_tokens: 123 },
            prompt_tokens_details: { cached_tokens: 70 },
          },
        },
        {
          headers: {
            "x-ratelimit-remaining-requests": "998",
            "x-ratelimit-remaining-tokens": "910",
            "x-ratelimit-reset-tokens": "12s",
          },
        },
      );
    },
  });
  const cfg = {
    ...aiConfig(),
    AI_PROVIDER: "groq" as const,
    GROQ_MAX_COMPLETION_TOKENS: 1400,
    AI_MONTHLY_BUDGET_USD: 0 as const,
  };
  const request = { facts: [], items: [{ id: "m1" }] };
  const result = await requestBriefs(request, { cfg, client: sdk });
  const first = result.items[0].parsed;
  assert.equal(result.reasoningTokens, 123);
  assert.equal(result.providerCachedTokens, 70);
  assert.ok(tokenEstimate(request, 650, "economy").reserved > 650);
  assert.equal(result.inputTokens, 710);
  const brief = briefSchema.parse(first.quickBrief);
  assert.equal(brief.openingScript.split(/\s+/).length, 50);
  assert.equal(brief.discoveryQuestions.length, 2);
  assert.equal(brief.opportunities.length, 1);
  assert.ok(brief.opportunities[0].length <= 100);
  assert.equal(briefFor(output.parse(mock))?.nextAction, mock.nextAction);
  assert.equal("opportunityScore" in first, false);
  assert.equal(result.limits?.requestsRemaining, 998);
  assert.equal(preferencesFor(undefined, cfg).mode, "economy");
  assert.equal(aiModel(cfg, "deep"), "openai/gpt-oss-120b");
  assert.equal(groqWait(snapshotRate(result.limits, 1000), 1000, 1000), 12);
});

test("Compact context chỉ dùng dữ kiện đã xác minh, liên quan và không lặp", () => {
  const fact = {
    text: "Điều kiện voucher cần xác minh.",
    source: "nội bộ",
    updatedOn: "2026-01-01",
    status: "verified",
    share: true,
  } as const;
  const result = approvedContext(
    {
      approvedCategories: ["Cafe"],
      notes: {
        benefits: { text: fact.text, verified: true, share: true },
        model: {
          text: "Cần xác định lịch phù hợp.",
          verified: true,
          share: true,
        },
        criteria: {
          text: "Spa nhận khách theo lịch.",
          verified: true,
          share: true,
        },
        policy: { text: "Nội dung chưa xác minh", share: true },
        cases: { text: "private@example.invalid", verified: true, share: true },
      },
    },
    { facts: { commercialPolicy: fact }, scenario: null },
    "Cafe",
  );
  assert.deepEqual(result, [fact.text, "Cần xác định lịch phù hợp."]);
});
test("Batch từ chối ID sai và vẫn giữ thông tin token phản hồi", async () => {
  const row = {
    id: "m1",
    f: 55,
    a: { p: 50, l: 0, h: 100 },
    s: { p: 50, l: 0, h: 100 },
    c: "L",
    ch: "none",
    who: "",
    how: "",
    yes: [],
    no: [],
    say: "",
    close: "",
    next: "",
    ev: [],
    ask: [],
  };
  const create = (items: (typeof row)[]) =>
    new OpenAI({
      apiKey: "fixture",
      baseURL: "https://api.groq.com/openai/v1",
      fetch: async () =>
        Response.json({
          choices: [
            {
              finish_reason: "stop",
              message: { content: JSON.stringify({ items }) },
            },
          ],
          usage: { prompt_tokens: 200, completion_tokens: 100 },
        }),
    });
  const request = {
    facts: [],
    items: [{ id: "m1" }, { id: "m2" }, { id: "m3" }],
  };
  await assert.rejects(
    requestBriefs(request, {
      client: create([row, row, { ...row, id: "foreign" }]),
    }),
    (error) =>
      error instanceof InvalidProviderResult && error.usage.inputTokens === 200,
  );
  const valid = await requestBriefs(request, {
    client: create([{ ...row, id: "m3" }, row, { ...row, id: "m2" }]),
  });
  assert.deepEqual(
    valid.items.map((item) => item.id),
    ["m1", "m2", "m3"],
  );
});

test("Playbook chỉ dùng mẫu quy mô sau xác minh số điểm bán",()=>{
  assert.equal(selectPlaybook(pilotPlaybooks,"Cafe",{businessModel:"unknown"})?.slug,"food");
  assert.equal(selectPlaybook(pilotPlaybooks,"Cafe",{businessModel:"unknown",verifiedLocations:3})?.slug,"food-small-network");
  assert.equal(selectPlaybook(pilotPlaybooks,"Cafe",{businessModel:"chain",verifiedLocations:3})?.slug,"chain");
});
