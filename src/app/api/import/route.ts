import { z } from "zod";
import { NextResponse } from "next/server";
import { fields, guessMapping, type Mapping } from "@/features/import/axio";
import {
  maxColumns,
  maxFile,
  maxRows,
  readSheets,
} from "@/features/import/read-sheet";
import { summarizeDecisions } from "@/features/import/smart-rules";
import { inspectSheet, mappingFor, saveImport } from "@/services/import-pilot";
import { pilotContext, validatesOrigin } from "@/services/local-pilot";

export const runtime = "nodejs";
const optionsSchema = z.object({
  action: z.enum(["read", "review", "save"]),
  sheet: z.string().max(100).optional(),
  source: z.string().trim().min(1).max(80).optional(),
  mapping: z
    .partialRecord(
      z.enum(
        Object.keys(fields) as [
          keyof typeof fields,
          ...(keyof typeof fields)[],
        ],
      ),
      z
        .number()
        .int()
        .min(0)
        .max(maxColumns - 1),
    )
    .optional(),
  keep: z.array(z.number().int().positive()).max(maxRows).default([]),
});
const response = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: Request) {
  if (!validatesOrigin(request))
    return response(
      { error: "Chỉ chấp nhận yêu cầu cùng nguồn đã cấu hình." },
      403,
    );
  const size = Number(request.headers.get("content-length"));
  if (
    !Number.isInteger(size) ||
    size <= 0 ||
    size > maxFile + maxRows * 10 + 32 * 1024
  )
    return response(
      { error: "Yêu cầu vượt giới hạn dung lượng hoặc thiếu độ dài." },
      413,
    );
  let form: FormData;
  let options: z.infer<typeof optionsSchema>;
  try {
    form = await request.formData();
    options = optionsSchema.parse(JSON.parse(String(form.get("options"))));
  } catch {
    return response({ error: "Yêu cầu nhập dữ liệu không hợp lệ." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File))
    return response({ error: "Hãy chọn một file XLSX hoặc CSV." }, 400);
  let sheets;
  try {
    sheets = await readSheets(
      (file as File).name,
      Buffer.from(await (file as File).arrayBuffer()),
    );
  } catch (error) {
    const message =
      error instanceof Error &&
      /^(File|CSV|XLSX|Chỉ|Sheet|Workbook|Thiếu|Không có)/.test(error.message)
        ? error.message
        : "Không thể đọc nội dung file. Kiểm tra XLSX hoặc CSV.";
    return response({ error: message }, 422);
  }
  const sheet = options.sheet
    ? sheets.find((s) => s.name === options.sheet)
    : sheets[0];
  if (!sheet) return response({ error: "Sheet đã chọn không tồn tại." }, 400);
  const guessed = guessMapping(sheet.headers);
  const source =
    options.source ??
    (Object.keys(guessed).length >= 20 ? "Axio" : "Nguồn khác");
  let context;
  try {
    context = await pilotContext();
  } catch {
    return response(
      { error: "Chưa kết nối được workspace trên MongoDB." },
      503,
    );
  }
  let template = guessed;
  if (!options.mapping && options.source) {
    try {
      template = await mappingFor(sheet, source, context.workspaceId);
    } catch {
      /* Metadata preview remains available during database outages. */
    }
  }
  const mapping: Mapping = options.mapping ?? template;
  if (options.action === "read")
    return response({
      sheets: sheets.map((s) => s.name),
      sheet: sheet.name,
      headers: sheet.headers,
      mapping,
      source,
      count: sheet.rows.length,
      preview: sheet.rows.slice(0, 10),
    });
  try {
    if (options.action === "save") {
      return response(
        await saveImport(
          sheet,
          mapping,
          (file as File).name,
          source,
          options.keep,
          context,
        ),
      );
    }
    const rows = (await inspectSheet(sheet, mapping, context)).rows;
    return response({
      stats: summarizeDecisions(
        rows.map((row) => row.decision),
        new Set(),
        rows.map((row) => row.number),
      ),
      rows: rows
        .filter(
          (row) =>
            row.decision.warnings.length ||
            row.decision.kind === "possible" ||
            row.decision.kind === "update" ||
            row.decision.kind === "exact",
        )
        .map(({ number, data, matches, decision }) => ({
          number,
          name: data.name,
          issues: decision.warnings,
          matches,
          kind: decision.kind,
        })),
    });
  } catch (error) {
    const message =
      error instanceof Error &&
      /^(Lượt nhập|Tài khoản|Mỗi trường|Cần ánh xạ)/.test(error.message)
        ? error.message
        : "Không thể hoàn tất thao tác. Kiểm tra kết nối MongoDB và các index.";
    return response({ error: message }, 503);
  }
}
