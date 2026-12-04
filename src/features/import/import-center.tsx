"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, UploadCloud, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fields, type Mapping, type Field, type ParsedRow } from "./axio";

type Preview = {
  sheets: string[];
  sheet: string;
  headers: string[];
  mapping: Mapping;
  count: number;
  source: string;
  preview: ParsedRow[];
};
type Review = {
  stats: {
    valid: number;
    duplicate: number;
    incomplete: number;
    imported?: number;
    updated?: number;
    failed?: number;
    possible?: number;
    exact?: number;
  };
  rows: {
    number: number;
    name?: string;
    issues: string[];
    matches: ParsedRow["matches"];
    kind: string;
  }[];
};
type Result = { imported: number; updated?: number; existing: boolean };

export function ImportCenter({ maxMb }: { maxMb: number }) {
  const router = useRouter();
  const file = useRef<File | null>(null);
  const [fileName, setFileName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const busyGuard = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [mapping, setMapping] = useState<Mapping>({});
  const [review, setReview] = useState<Review>();
  const [keep, setKeep] = useState<number[]>([]);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [saved, setSaved] = useState(false);
  const [source, setSource] = useState("");
  const [stage, setStage] = useState<"read" | "review" | "save">("read");

  async function request(action: string, options: object) {
    const form = new FormData();
    form.set("options", JSON.stringify({ action, ...options }));
    if (file.current) form.set("file", file.current);
    const response = await fetch("/api/import", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Không thể xử lý yêu cầu.");
    return data;
  }

  async function call(
    action: "read" | "review" | "save",
    options: object = {},
  ) {
    if (busyGuard.current) return;
    busyGuard.current = true;
    setBusy(true);
    setStage(action);
    setNotice(undefined);
    try {
      const data = await request(action, options);
      if (action === "read") {
        const next = data as Preview;
        setPreview(next);
        setMapping(next.mapping);
        setSource(next.source);
        if (next.mapping.name !== undefined) {
          setStage("review");
          setReview(
            await request("review", {
              sheet: next.sheet,
              mapping: next.mapping,
              source: next.source,
            }),
          );
        }
      }
      if (action === "review") setReview(data as Review);
      if (action === "save") {
        const result = data as Result;
        setNotice({
          error: false,
          text: result.existing
            ? "Lượt nhập đã được ghi nhận trước đó."
            : `Đã nhập ${result.imported} cửa hàng.` +
              (result.updated ? ` Đã bổ sung ${result.updated} cửa hàng.` : ""),
        });
        setSaved(true);
        router.refresh();
      }
    } catch (error) {
      setNotice({
        error: true,
        text:
          error instanceof Error ? error.message : "Không thể xử lý yêu cầu.",
      });
    } finally {
      busyGuard.current = false;
      setBusy(false);
    }
  }
  function choose(selected: File | null) {
    if (busyGuard.current) return;
    setSaved(false);
    setPreview(undefined);
    setReview(undefined);
    setKeep([]);
    file.current = selected;
    setFileName(selected?.name ?? "");
    if (
      selected &&
      (!/\.(xlsx|csv)$/i.test(selected.name) ||
        !selected.size ||
        selected.size > maxMb * 1024 * 1024)
    ) {
      file.current = null;
      setFileName("");
      setNotice({
        error: true,
        text: `Chọn file XLSX hoặc CSV có dung lượng tối đa ${maxMb} MB.`,
      });
      return;
    }
    void call("read");
  }
  function changeMapping(field: Field, value: string) {
    const next = { ...mapping };
    if (value === "") delete next[field];
    else next[field] = Number(value);
    setMapping(next);
    setReview(undefined);
    setKeep([]);
  }
  const reviewOptions = {
    sheet: preview?.sheet,
    mapping,
    source: source.trim() || preview?.source,
  };
  const issues =
    review?.rows.filter((row) => row.issues.length || row.matches.length) ?? [];

  return (
    <div className="pilot-stack">
      <section
        className="panel panel-body upload-area"
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (event.dataTransfer.files[0]) choose(event.dataTransfer.files[0]);
        }}
      >
        <span className="tile-icon">
          <UploadCloud size={22} aria-hidden />
        </span>
        <div>
          <h2>Chọn file nguồn</h2>
          <p>XLSX hoặc CSV UTF-8, tối đa {maxMb} MB.</p>
          {fileName && (
            <p>
              <FileSpreadsheet size={16} aria-hidden /> {fileName}
            </p>
          )}
        </div>
        <>
          <input
            className="sr-only"
            ref={input}
            type="file"
            accept=".xlsx,.csv"
            aria-label="File XLSX hoặc CSV"
            onChange={(event) => {
              if (event.target.files?.[0]) choose(event.target.files[0]);
              event.target.value = "";
            }}
          />
          <Button disabled={busy} onClick={() => input.current?.click()}>
            Chọn file
          </Button>
        </>
      </section>
      {(busy || saved) && (
        <section className="panel panel-body">
          <p role="status">
            {saved
              ? "Đã hoàn tất"
              : stage === "read"
                ? "Đang tải và đọc file…"
                : stage === "review"
                  ? "Đang đối chiếu dữ liệu…"
                  : "Đang ghi và xác nhận giao dịch MongoDB…"}
          </p>
          <progress
            aria-label="Tiến độ nhập dữ liệu"
            max={3}
            value={
              saved
                ? 3
                : stage === "read"
                  ? undefined
                  : stage === "review"
                    ? 1
                    : undefined
            }
          />
        </section>
      )}
      {notice && (
        <div
          className="pilot-toast"
          role={notice.error ? "alert" : "status"}
          data-error={notice.error}
        >
          {!notice.error && <CheckCircle2 size={18} aria-hidden />}
          {notice.text}
        </div>
      )}
      {preview && (
        <>
          <section className="panel panel-body">
            <div className="section-heading">
              <div>
                <h2>Xem trước</h2>
                <p>{preview.count} dòng nguồn · Hiển thị tối đa 10 dòng đầu</p>
              </div>
              <label>
                Sheet{" "}
                <select
                  value={preview.sheet}
                  disabled={busy}
                  onChange={(event) => {
                    setReview(undefined);
                    setKeep([]);
                    setSaved(false);
                    void call("read", {
                      sheet: event.target.value,
                      source: source.trim() || undefined,
                    });
                  }}
                >
                  {preview.sheets.map((sheet) => (
                    <option key={sheet}>{sheet}</option>
                  ))}
                </select>
              </label>
            </div>
            <div
              className="table-scroll preview-scroll"
              tabIndex={0}
              aria-label="Dòng nguồn xem trước"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Dòng</th>
                    {preview.headers.map((header, index) => (
                      <th key={index} scope="col">
                        {header || `Cột ${index + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.preview.map((row) => (
                    <tr key={row.number}>
                      <th scope="row">{row.number}</th>
                      {preview.headers.map((_, index) => (
                        <td key={index}>{row.cells[index] || "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel panel-body">
            <h2>Ánh xạ cột</h2>
            <p>
              Đã nhận diện {Object.keys(mapping).length} trường. Chỉ cần sửa khi
              cột nhận diện sai hoặc thiếu tên doanh nghiệp.
            </p>
            {
              <div className="catalog-actions">
                <label>
                  Nguồn dữ liệu
                  <input
                    maxLength={80}
                    value={source}
                    disabled={busy || saved}
                    onChange={(event) => setSource(event.target.value)}
                  />
                </label>
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy || saved || !source.trim()}
                  onClick={() => {
                    setReview(undefined);
                    setKeep([]);
                    void call("read", {
                      sheet: preview.sheet,
                      source: source.trim(),
                    });
                  }}
                >
                  Dùng mẫu nguồn
                </Button>
              </div>
            }
            <details open={mapping.name === undefined}>
              <summary>Điều chỉnh cột</summary>
              <div className="field-grid">
                {Object.entries(fields).map(([field, label]) => (
                  <label key={field}>
                    {label}
                    <select
                      value={mapping[field as Field] ?? ""}
                      disabled={busy || saved}
                      onChange={(event) =>
                        changeMapping(field as Field, event.target.value)
                      }
                    >
                      <option value="">Bỏ qua</option>
                      {preview.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {index + 1}. {header || "Cột không tên"}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
            <Button
              disabled={busy || saved || mapping.name === undefined}
              onClick={() => {
                setReview(undefined);
                setKeep([]);
                void call("review", reviewOptions);
              }}
            >
              Kiểm tra dữ liệu
            </Button>
          </section>
        </>
      )}
      {review && (
        <section className="panel panel-body">
          <h2>Kết quả kiểm tra</h2>
          <div className="import-tallies">
            {
              <>
                <span>
                  <strong>{(review.stats.imported ?? 0) + keep.length}</strong>{" "}
                  Thêm mới
                </span>
                <span>
                  <strong>{review.stats.updated ?? 0}</strong> Bổ sung
                </span>
                <span>
                  <strong>{review.stats.exact ?? 0}</strong> Trùng chắc chắn
                </span>
                <span>
                  <strong>{review.stats.possible ?? 0}</strong> Cần xác nhận
                </span>
                <span>
                  <strong>{review.stats.failed ?? 0}</strong> Không hợp lệ
                </span>
              </>
            }
            <span>
              <strong>{review.stats.incomplete}</strong> Thiếu hoặc sai dữ liệu
            </span>
          </div>
          <p>
            Chọn giữ riêng cho cửa hàng nghi trùng khi đã xác minh đây là một
            chi nhánh khác. Dòng thiếu tên không tạo cửa hàng.
          </p>
          {issues.length ? (
            <div className="review-scroll">
              <ul className="history-list">
                {issues.map((row) => (
                  <li key={row.number}>
                    <div>
                      <strong>
                        Dòng {row.number} · {row.name || "Thiếu tên"}
                      </strong>
                      {row.kind === "update" && (
                        <p>Bổ sung trường trống vào hồ sơ hiện có.</p>
                      )}
                      {row.kind === "exact" && (
                        <p>Dùng hồ sơ hiện có. Không tạo Merchant mới.</p>
                      )}
                      <p>{row.issues.join(" · ")}</p>
                      {row.matches.length > 0 && (
                        <ul className="duplicate-list">
                          {row.matches.map((match) => (
                            <li key={match.id}>
                              {match.id.startsWith("row-")
                                ? `Dòng ${match.id.slice(4)} · `
                                : "Trong cơ sở dữ liệu · "}
                              {match.name} ({match.reasons.join(", ")})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {row.name && row.kind === "possible" && (
                      <label className="keep-label">
                        <input
                          type="checkbox"
                          checked={keep.includes(row.number)}
                          disabled={busy || saved}
                          onChange={(event) => {
                            setKeep((current) =>
                              event.target.checked
                                ? [...current, row.number]
                                : current.filter(
                                    (value) => value !== row.number,
                                  ),
                            );
                          }}
                        />{" "}
                        Giữ bản ghi riêng
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p>Không phát hiện vấn đề.</p>
          )}
          <div className="catalog-actions">
            <Button
              disabled={busy || saved}
              onClick={() => void call("save", { ...reviewOptions, keep })}
            >
              Xác nhận nhập
            </Button>
            {issues.some((row) => row.issues.length > 0) && (
              <Button
                variant="outline"
                onClick={() => {
                  const notes = issues
                    .filter((row) => row.issues.length)
                    .map((row) => [
                      row.number,
                      row.kind,
                      row.issues.join(" | "),
                    ]);
                  const csv = [["Dòng", "Phân loại", "Cảnh báo"], ...notes]
                    .map((values) =>
                      values
                        .map(
                          (value) =>
                            '"' + String(value).replaceAll('"', '""') + '"',
                        )
                        .join(","),
                    )
                    .join("\r\n");
                  const url = URL.createObjectURL(
                    new Blob(["\uFEFF", csv], {
                      type: "text/csv;charset=utf-8",
                    }),
                  );
                  const download = document.createElement("a");
                  download.href = url;
                  download.download = "bao-cao-nhap.csv";
                  download.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                Tải báo cáo lỗi
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
