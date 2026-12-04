import ExcelJS from "exceljs";
import Papa from "papaparse";
import yauzl from "yauzl";
import type { Sheet } from "./axio.ts";
import { guessMapping } from "./axio.ts";

function limit(value: string | undefined, fallback: number, ceiling: number) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= ceiling
    ? number
    : fallback;
}
export const maxFile =
  limit(process.env.CRM_IMPORT_MAX_MB, 10, 25) * 1024 * 1024;
export const maxRows = limit(process.env.CRM_IMPORT_MAX_ROWS, 5000, 20000);
export const maxColumns = limit(process.env.CRM_IMPORT_MAX_COLUMNS, 160, 300);
const maxCell = 4000;
const maxExpanded = 32 * 1024 * 1024;

async function validateArchive(bytes: Buffer) {
  await new Promise<void>((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip)
        return reject(new Error("XLSX không phải file ZIP hợp lệ."));
      let size = 0;
      let entries = 0;
      let contentTypes = false;
      let workbook = false;
      zip.on("error", () => reject(new Error("File XLSX bị lỗi.")));
      zip.on("end", () =>
        contentTypes && workbook
          ? resolve()
          : reject(new Error("Thiếu cấu trúc workbook XLSX.")),
      );
      zip.on("entry", (entry) => {
        size += entry.uncompressedSize;
        entries++;
        if (
          size > maxExpanded ||
          entries > 1000 ||
          entry.generalPurposeBitFlag & 1
        ) {
          zip.close();
          return reject(
            new Error("XLSX vượt giới hạn giải nén hoặc được mã hóa."),
          );
        }
        contentTypes ||= entry.fileName === "[Content_Types].xml";
        workbook ||= entry.fileName === "xl/workbook.xml";
        if (entry.fileName.endsWith("/")) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) {
            zip.close();
            reject(new Error("File XLSX bị lỗi."));
            return;
          }
          stream.on("error", () => {
            zip.close();
            reject(new Error("File XLSX bị lỗi hoặc vượt giới hạn giải nén."));
          });
          stream.on("end", () => zip.readEntry());
          stream.resume();
        });
      });
      zip.readEntry();
    });
  });
}

function makeSheet(name: string, records: Sheet["rows"]): Sheet {
  const nonempty = records.filter((row) =>
    row.cells.some((cell) => cell.trim()),
  );
  let bestIndex = 0;
  let best = 0;
  for (const [index, row] of nonempty.slice(0, 20).entries()) {
    const mapped = guessMapping(row.cells);
    const count = Object.keys(mapped).length;
    if (mapped.name !== undefined && count > best) {
      best = count;
      bestIndex = index;
    }
  }
  const [header] = nonempty.splice(0, bestIndex + 1).slice(-1);
  if (!header || !nonempty.length)
    throw new Error("Sheet cần có tiêu đề và ít nhất một bản ghi.");
  if (
    nonempty.length > maxRows ||
    [header, ...nonempty].some(
      (row) =>
        row.cells.length > maxColumns ||
        row.cells.some((cell) => cell.length > maxCell),
    )
  ) {
    throw new Error(
      `File vượt giới hạn ${maxRows} dòng, ${maxColumns} cột hoặc 4.000 ký tự mỗi ô.`,
    );
  }
  const width = Math.max(
    header.cells.length,
    ...nonempty.map((row) => row.cells.length),
  );
  return {
    name,
    headers: Array.from({ length: width }, (_, i) => header.cells[i] ?? ""),
    rows: nonempty,
  };
}

export async function readSheets(filename: string, bytes: Buffer) {
  if (bytes.length === 0 || bytes.length > maxFile)
    throw new Error(
      `File phải có dung lượng từ 1 byte đến ${maxFile / 1024 / 1024} MB.`,
    );
  if (/\.csv$/i.test(filename)) {
    let csv: string;
    try {
      csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error("CSV cần dùng mã hóa UTF-8.");
    }
    if (csv.includes("\0")) throw new Error("Nội dung CSV không hợp lệ.");
    const result = Papa.parse<string[]>(csv);
    if (result.errors.some((error) => error.code !== "UndetectableDelimiter"))
      throw new Error("CSV có dòng hoặc dấu ngoặc kép không hợp lệ.");
    return [
      makeSheet(
        "CSV",
        result.data.map((cells, index) => ({ number: index + 1, cells })),
      ),
    ];
  }
  if (!/\.xlsx$/i.test(filename)) throw new Error("Chỉ hỗ trợ XLSX và CSV.");
  await validateArchive(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  if (!workbook.worksheets.length || workbook.worksheets.length > 20)
    throw new Error("Workbook cần có từ 1 đến 20 sheet.");
  const sheets: Sheet[] = [];
  for (const worksheet of workbook.worksheets) {
    if (worksheet.actualRowCount < 2) continue;
    const rows: Sheet["rows"] = [];
    worksheet.eachRow((row, number) => {
      if (row.cellCount > maxColumns)
        throw new Error(`Sheet có quá ${maxColumns} cột.`);
      const cells = Array.from({ length: row.cellCount }, (_, index) => {
        const cell = row.getCell(index + 1);
        const value = cell.value;
        if (value && typeof value === "object" && "hyperlink" in value) {
          return /^(https?:\/\/|www\.)/i.test(value.text)
            ? value.text
            : value.hyperlink;
        }
        return cell.text;
      });
      rows.push({ number, cells });
    });
    sheets.push(makeSheet(worksheet.name, rows));
  }
  if (!sheets.length) throw new Error("Không có sheet chứa dữ liệu.");
  return sheets.sort(
    (a, b) =>
      Number(b.name.toLowerCase() === "leads") -
      Number(a.name.toLowerCase() === "leads"),
  );
}
