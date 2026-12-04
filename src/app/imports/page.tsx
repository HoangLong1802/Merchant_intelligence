import { pilotContext } from "@/services/local-pilot";
import type { Metadata } from "next";
import { ImportCenter } from "@/features/import/import-center";
import { batchesFor } from "@/services/pilot-catalog";
import type { BatchSummary } from "@/features/merchants/catalog";
import { maxFile } from "@/features/import/read-sheet";
export const metadata: Metadata = { title: "Nhập dữ liệu" };
export default async function ImportsPage() {
  let batches: BatchSummary[] | undefined;
  try {
    batches = await batchesFor((await pilotContext()).workspaceId);
  } catch {
    batches = undefined;
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Nhập dữ liệu</h1>
          <p>Xem trước, rà soát trùng lặp và xác nhận dữ liệu Axio.</p>
        </div>
      </div>
      {!batches && (
        <p className="pilot-notice" role="status">
          Chưa kết nối MongoDB. Bạn vẫn có thể xem trước file.
        </p>
      )}
      <ImportCenter maxMb={maxFile / 1024 / 1024} />
      <section className="panel panel-body">
        <h2>Lịch sử nhập</h2>
        {batches?.length ? (
          <ul className="history-list">
            {batches.map((b) => (
              <li key={b.id}>
                <strong>{b.label}</strong>
                <span>
                  {new Date(b.date).toLocaleString("vi-VN")} · {b.source ?? "—"}{" "}
                  · {b.contributor ?? "—"} · {b.rowCount} dòng · {b.imported}{" "}
                  mới · {b.duplicate} trùng · {b.updated ?? 0} bổ sung ·{" "}
                  {b.warnings ?? b.incomplete} cảnh báo · {b.failed ?? 0} lỗi ·{" "}
                  {b.status === "completed"
                    ? "Hoàn tất"
                    : b.status === "failed"
                      ? "Lỗi"
                      : "Đang xử lý"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa có lượt nhập.</p>
        )}
      </section>
    </>
  );
}
