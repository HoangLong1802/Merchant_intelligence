import { z } from "zod";

export const platformFields = {
  brand: "Nhận diện thương hiệu",
  activeUsers: "Người dùng hoạt động",
  creators: "Độ phủ creator địa phương",
  merchantCases: "Ca thành công của Merchant",
  commercialPolicy: "Chính sách thương mại",
  commission: "Mức độ hấp dẫn của hoa hồng",
  payments: "Độ tin cậy thanh toán",
  stability: "Độ ổn định sản phẩm",
  advantages: "Lợi thế cạnh tranh",
  limitations: "Hạn chế hiện tại",
} as const;

const key = z.enum(
  Object.keys(platformFields) as (keyof typeof platformFields)[],
);
export const platformFact = z
  .strictObject({
    text: z.string().trim().min(1).max(200),
    source: z.string().trim().min(1).max(240),
    updatedOn: z.iso.date(),
    status: z.enum(["unverified", "verified"]),
    share: z.boolean(),
  })
  .refine((item) => !item.share || item.status === "verified", {
    message: "Chỉ chia sẻ thông tin đã xác minh.",
  });
const percent = z.number().finite().min(0).max(99.9);
export const scenarioSchema = z.strictObject({
  contact: percent,
  interest: percent,
  signing: percent,
});
export const platformSchema = z.strictObject({
  facts: z.partialRecord(key, platformFact).default({}),
  scenario: scenarioSchema.nullable().default(null),
});
export type PlatformContext = z.infer<typeof platformSchema>;
export const forecastDays = 30;

export function scenarioProbability(scenario: PlatformContext["scenario"]) {
  return scenario
    ? Math.round(
        (scenario.contact * scenario.interest * scenario.signing) / 1000,
      ) / 10
    : null;
}
