import "server-only";
import type { Assessment } from "@/features/merchants/hybrid-scoring";
import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { z } from "zod";
import {
  contactCoverage,
  contactLabels,
  filtersSchema,
} from "@/features/merchants/catalog";
import { pii } from "@/features/ai-pilot/analyst";
import {
  decisionStages,
  type DecisionStage,
} from "@/features/merchants/decision-access";
import type { Axio } from "@/features/import/axio";
import type { Geography } from "@/features/merchants/geography";
import { models } from "@/models";
import { catalogQuery, catalogSort } from "@/services/pilot-catalog";

export const exportInput = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("all") }),
  z.strictObject({
    scope: z.literal("selected"),
    ids: z
      .array(z.string().regex(/^[a-f0-9]{24}$/))
      .min(1)
      .max(70000),
  }),
  z.strictObject({ scope: z.literal("filtered"), filters: filtersSchema }),
]);

type ExportRow = {
  code: string;
  name: string;
  category: string;
  area: string;
  axio?: Axio;
  geography?: Geography;
  displayScores?: Assessment;
  dataCompleteness?: number;
  fitUpperBound?: number;
  scoreRestricted?: boolean;
  contactDataScore?: number;
  decisionEvidenceCompleteness?: number;
  decisionStage?: DecisionStage;
  analysis?: {
    analysisResult?: { recommendedChannel?: string; salesAngle?: string };
  };
};

export async function merchantWorkbook(
  workspaceId: Types.ObjectId,
  input: z.infer<typeof exportInput>,
) {
  const filters =
    input.scope === "filtered" ? input.filters : filtersSchema.parse({});
  const { query, assessment } = await catalogQuery(filters, workspaceId);
  const match =
    input.scope === "selected"
      ? {
          ...query,
          _id: { $in: input.ids.map((id) => new Types.ObjectId(id)) },
        }
      : query;
  const rows = models.Merchant.aggregate<ExportRow>([
    { $match: match },
    { $set: { displayScores: assessment } },
    { $sort: catalogSort(filters) },
    {
      $lookup: {
        from: "merchant_ai_analyses",
        localField: "_id",
        foreignField: "merchantId",
        as: "analysis",
        pipeline: [
          { $match: { workspaceId, status: "completed" } },
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 1 },
          {
            $project: {
              _id: 0,
              "analysisResult.recommendedChannel": 1,
              "analysisResult.salesAngle": 1,
            },
          },
        ],
      },
    },
    { $set: { analysis: { $first: "$analysis" } } },
    {
      $project: {
        code: 1,
        name: 1,
        category: 1,
        area: 1,
        displayScores: 1,
        contactDataScore: 1,
        decisionEvidenceCompleteness: 1,
        decisionStage: 1,
        dataCompleteness: 1,
        fitUpperBound: 1,
        scoreRestricted: 1,
        analysis: 1,
        "axio.rating": 1,
        "axio.reviews": 1,
        "axio.phone": 1,
        "axio.hotline": 1,
        "axio.email": 1,
        "axio.zalo": 1,
        "axio.facebook": 1,
        "axio.website": 1,
        "axio.tiktok": 1,
        "axio.instagram": 1,
        "axio.linkedin": 1,
        "axio.youtube": 1,
        "axio.twitter": 1,
        "geography.province": 1,
        "geography.district": 1,
        "geography.ward": 1,
        "geography.street": 1,
      },
    },
  ]).cursor();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Merchant");
  sheet.columns = [
    ["Mã Merchant", 30],
    ["Tên cửa hàng", 36],
    ["Ngành hàng", 24],
    ["Khu vực", 24],
    ["Độ phù hợp SOLASO (0–100)", 30],
    ["Tiếp cận người quyết định (0–100)", 34],
    ["Độ ưu tiên", 15],
    ["Rating", 12],
    ["Lượt review", 14],
    ["Kênh hiện có", 28],
    ["Phương thức tiếp cận", 30],
    ["Hướng tư vấn", 60],
    ["Tỉnh / Thành phố", 23],
    ["Quận / Khu vực", 23],
    ["Phường / Xã", 23],
    ["Tên đường", 26],
    ["Điểm ưu tiên (0–100)", 24],
    ["Độ đầy đủ dữ liệu (%)", 24],
    ["Cận trên độ phù hợp theo bằng chứng", 39],
    ["Tiềm năng ký kết (0–100)", 32],
    ["Dữ liệu liên hệ (0–100)", 25],
    ["Đầy đủ bằng chứng người quyết định (%)", 37],
    ["Trạng thái người quyết định", 34],
    ["Loại điểm", 20],
    ["Độ tin cậy đánh giá", 26],
  ].map(([header, width]) => ({
    header: String(header),
    width: Number(width),
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const shareable = (value?: string) =>
    value && !pii.test(value) ? value : undefined;
  for await (const document of rows) {
    const row = document as ExportRow;
    const ai = row.analysis?.analysisResult;
    sheet.addRow([
      row.code,
      shareable(row.name),
      shareable(row.category),
      shareable(row.area),
      row.displayScores?.businessFitScore,
      row.displayScores?.contactabilityScore,
      row.displayScores?.priorityLevel,
      row.axio?.rating,
      row.axio?.reviews,
      contactCoverage(row.axio)
        .map((key) => contactLabels[key])
        .join(", "),
      row.scoreRestricted
        ? "Hạn chế tiếp cận"
        : shareable(ai?.recommendedChannel),
      row.scoreRestricted ? undefined : shareable(ai?.salesAngle),
      shareable(row.geography?.province),
      shareable(row.geography?.district),
      shareable(row.geography?.ward),
      shareable(row.geography?.street),
      row.displayScores?.priorityScore,
      row.dataCompleteness,
      row.fitUpperBound,
      row.displayScores?.signingPotentialScore,
      row.contactDataScore,
      row.decisionEvidenceCompleteness,
      decisionStages[row.decisionStage ?? "unverified"],
      row.displayScores?.source === "hybrid" ? "Hybrid AI" : "Sơ bộ",
      row.displayScores?.confidenceLevel,
    ]);
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
