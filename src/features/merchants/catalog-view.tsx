"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  Columns3,
  MapPin,
  PanelRightOpen,
  Sparkles,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AnalysisView } from "@/features/ai-pilot/analyst-panel";
import {
  catalogUrl,
  contactCoverage,
  contactLabels,
  catalogPageSizes,
  type Filters,
  type Merchant,
} from "./catalog";
import { mapsHref } from "./geography";
import { decisionStages } from "./decision-access";
import {
  MerchantLocation,
  MerchantPriority,
  MerchantRating,
  MerchantScore,
  MerchantScoreGrid,
} from "./merchant-summary";
import { MerchantDrawer } from "./merchant-drawer";

const columns = {
  name: "Tên cửa hàng",
  location: "Khu vực / Đường",
  signing: "Độ phù hợp SOLASO",
  contact: "Tiềm năng gặp chủ/QL",
  forecast: "Tiềm năng ký kết",
  priority: "Độ ưu tiên",
  rating: "Rating / Review",
  actions: "Thao tác",
  decisionStage: "Xác minh người quyết định",
  confidence: "Độ tin cậy",
  district: "Quận / Khu vực",
  street: "Tên đường",
  reviews: "Lượt review",
  contactData: "Dữ liệu liên hệ",
  channels: "Kênh liên hệ",
  ward: "Phường / Xã",
  category: "Ngành hàng",
  phone: "Điện thoại",
  address: "Địa chỉ",
  code: "Mã Merchant",
} as const;
type Column = keyof typeof columns;
const all = Object.keys(columns) as Column[];
const defaults = all.slice(0, 8).join(",");
const preference = "merchant-data-columns-mobile-first";
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(preference, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(preference, listener);
  };
}
const snapshot = () => {
  try {
    return localStorage.getItem(preference) ?? defaults;
  } catch {
    return defaults;
  }
};
function updateColumns(columns: Column[]) {
  try {
    localStorage.setItem(preference, columns.join(","));
    window.dispatchEvent(new Event(preference));
  } catch {}
}
function valueFor(m: Merchant, column: Column) {
  const geo = m.geography;
  const a = m.axio;
  const score = m.assessment;
  const ranked = score?.source === "hybrid" && score.confidenceLevel !== "Thấp";
  switch (column) {
    case "location":
      return <MerchantLocation merchant={m} />;
    case "district":
      return geo?.legacyDistrict ?? geo?.district ?? "Chưa xác định";
    case "street":
      return geo?.street ?? "—";
    case "ward":
      return geo?.currentWard ?? geo?.ward ?? "—";
    case "signing":
      return <MerchantScore value={score?.businessFitScore} ranked={ranked} />;
    case "forecast":
      return (
        <MerchantScore value={score?.signingPotentialScore} ranked={ranked} />
      );
    case "confidence":
      return (
        <>
          {score?.confidenceLevel ?? "—"}
          <small className="score-interval">
            {score?.source === "hybrid" ? "Hybrid AI" : "Sơ bộ"}
          </small>
        </>
      );
    case "contact":
      return (
        <MerchantScore value={score?.contactabilityScore} ranked={ranked} />
      );
    case "decisionStage":
      return (
        <span className="decision-stage">
          {decisionStages[m.decisionStage ?? "unverified"]}
        </span>
      );
    case "contactData":
      return <MerchantScore value={m.contactDataScore} ranked={false} />;
    case "priority":
      return <MerchantPriority merchant={m} />;
    case "rating":
      return <MerchantRating merchant={m} />;
    case "reviews":
      return a?.reviews?.toLocaleString("vi-VN") ?? "—";
    case "channels":
      return (
        contactCoverage(a)
          .map((key) => contactLabels[key])
          .join(" · ") || "—"
      );
    case "phone":
      return a?.phone ?? a?.hotline ?? "—";
    case "address":
      return geo?.originalAddress ?? a?.address ?? "—";
    case "category":
      return m.category;
    case "code":
      return m.code;
  }
}
export function CatalogView({
  items,
  total,
  page,
  filters: f,
  aiAccess,
  aiEnabled,
}: {
  items: Merchant[];
  total: number;
  page: number;
  filters: Filters;
  aiAccess: boolean;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const preferences = useSyncExternalStore(
    subscribe,
    snapshot,
    () => defaults,
  ).split(",");
  const visible = all.filter(
    (column) =>
      column === "name" || column === "actions" || preferences.includes(column),
  );
  const [checked, setChecked] = useState<string[]>([]);
  const [processed, setProcessed] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const processedIds = new Set(processed);
  const checkedIds = new Set(checked);
  const pending = checked.filter((id) => !processedIds.has(id));
  const [results, setResults] = useState<
    Record<string, { result: AnalysisView; cached: boolean }>
  >({});
  const [open, setOpen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [quota, setQuota] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const busyLock = useRef(false);
  const tableScroll = useRef<HTMLDivElement>(null);
  const drawerScroll = useRef({ left: 0, top: 0 });
  async function selectFiltered() {
    setSelecting(true);
    setNotice("");
    try {
      const response = await fetch("/api/merchant-geography", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "select", filters: f }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setChecked(data.ids);
      setProcessed([]);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Không chọn được danh sách.",
      );
    } finally {
      setSelecting(false);
    }
  }
  async function exportExcel(scope: "all" | "filtered" | "selected") {
    setExporting(true);
    setNotice("");
    try {
      const body =
        scope === "all"
          ? { scope }
          : scope === "filtered"
            ? { scope, filters: f }
            : { scope, ids: checked };
      const response = await fetch("/api/merchant-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "merchant-database.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Không thể xuất Excel.",
      );
    } finally {
      setExporting(false);
    }
  }
  async function run(
    ids: string[],
    action: "analyze" | "latest",
    force = false,
  ) {
    if (busyLock.current || !ids.length || ids.length > 10) return;
    busyLock.current = true;
    setBusy(true);
    setNotice("");
    setQuota(false);
    let completed = 0;
    if (action === "analyze") setProgress({ done: 0, total: ids.length });
    try {
      for (const id of ids) {
        const response = await fetch("/api/merchant-analyst", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, id, ...(force && { force: true }) }),
        });
        const data = await response.json();
        const retry = Number(
          response.headers.get("retry-after") ?? data.retryAfter,
        );
        if (response.status === 429) setQuota(true);
        if (!response.ok)
          throw new Error(
            (data.error ?? "Chưa thể xử lý yêu cầu.") +
              (retry > 0 ? ` Thử lại sau ${retry} giây.` : ""),
          );
        if (!data.result) throw new Error("Merchant chưa có phân tích đã lưu.");
        setResults((current) => ({ ...current, [id]: data }));
        completed++;
        if (action === "analyze") {
          setProcessed((current) =>
            current.includes(id) ? current : [...current, id],
          );
          setProgress({ done: completed, total: ids.length });
        }
      }
      if (action === "analyze") setNotice(`Đã xử lý ${ids.length} Merchant.`);
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : "Chưa thể hoàn tất phân tích.";
      setNotice(
        completed
          ? `Đã xử lý ${completed}/${ids.length} Merchant. ${detail}`
          : detail,
      );
    } finally {
      busyLock.current = false;
      setBusy(false);
      setProgress(undefined);
      if (action === "analyze" && completed) router.refresh();
    }
  }

  const { pageSize } = f;
  const customColumns = visible.length > 8;
  function selectOne(id: string, isChecked: boolean) {
    setChecked((current) =>
      isChecked ? [...current, id] : current.filter((value) => value !== id),
    );
  }
  const last = Math.max(1, Math.ceil(total / pageSize));
  const active = items.find((merchant) => merchant.id === open);
  function openDrawer(id: string) {
    setNotice("");
    setQuota(false);
    drawerScroll.current = {
      left: tableScroll.current?.scrollLeft ?? 0,
      top: tableScroll.current?.scrollTop ?? 0,
    };
    setOpen(id);
  }
  function closeDrawer() {
    setOpen(undefined);
    requestAnimationFrame(() =>
      tableScroll.current?.scrollTo(drawerScroll.current),
    );
  }
  return (
    <section className="panel database-table">
      <div className="table-tools catalog-bar">
        <strong>{total.toLocaleString("vi-VN")} cửa hàng</strong>
        <div className="catalog-actions">
          <details className="columns-menu">
            <summary>Xuất Excel</summary>
            <div>
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => void exportExcel("all")}
              >
                Xuất toàn bộ
              </Button>
              <Button
                variant="outline"
                disabled={exporting}
                onClick={() => void exportExcel("filtered")}
              >
                Xuất theo bộ lọc
              </Button>
              <Button
                variant="outline"
                disabled={exporting || !checked.length}
                onClick={() => void exportExcel("selected")}
              >
                Xuất các dòng đã chọn
              </Button>
            </div>
          </details>
          <Button
            variant="outline"
            disabled={busy || selecting || !total}
            onClick={() => void selectFiltered()}
          >
            {selecting ? "Đang chọn…" : "Chọn tất cả theo bộ lọc"}
          </Button>
          {checked.length > 0 && (
            <>
              <Button
                variant="outline"
                disabled={busy || selecting}
                onClick={() => {
                  setChecked([]);
                  setProcessed([]);
                }}
              >
                Bỏ chọn ({checked.length})
              </Button>
              {aiAccess && pending.length > 0 && (
                <Button
                  disabled={busy || selecting || !aiEnabled}
                  onClick={() => void run(pending.slice(0, 10), "analyze")}
                >
                  Phân tích {Math.min(10, pending.length)} tiếp theo (
                  {pending.length} còn lại)
                </Button>
              )}
            </>
          )}
          <details className="columns-menu desktop-column-settings">
            <summary>
              <Columns3 size={16} aria-hidden /> Cột hiển thị
            </summary>
            <div>
              {all
                .filter((column) => column !== "name" && column !== "actions")
                .map((column) => (
                  <label key={column}>
                    <input
                      type="checkbox"
                      checked={visible.includes(column)}
                      onChange={(event) =>
                        updateColumns(
                          event.target.checked
                            ? [...visible, column]
                            : visible.filter((value) => value !== column),
                        )
                      }
                    />{" "}
                    {columns[column]}
                  </label>
                ))}
            </div>
          </details>
        </div>
      </div>
      {progress && (
        <div className="panel-body">
          <progress
            value={progress.done}
            max={progress.total}
            aria-label="Tiến độ phân tích"
          />{" "}
          {progress.done}/{progress.total}
        </div>
      )}
      {notice && !active && (
        <p className="panel-body" role="status">
          {notice}
        </p>
      )}
      {items.length ? (
        <div
          className={
            "table-scroll database-scroll" +
            (customColumns ? " database-custom" : "")
          }
          ref={tableScroll}
          role="region"
          aria-label="Bảng cửa hàng"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">Danh sách cửa hàng</caption>
            <thead>
              <tr>
                <th scope="col">Chọn</th>
                {visible.map((column) => (
                  <th scope="col" key={column}>
                    {columns[column]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((merchant) => {
                const maps = mapsHref(merchant.geography, merchant.axio);
                return (
                  <tr key={merchant.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Chọn " + merchant.name}
                        checked={checkedIds.has(merchant.id)}
                        disabled={busy || selecting}
                        onChange={(event) =>
                          selectOne(merchant.id, event.target.checked)
                        }
                      />
                    </td>
                    {visible.map((column) => {
                      if (column === "name")
                        return (
                          <th scope="row" key={column}>
                            <button
                              type="button"
                              className="merchant-link"
                              onClick={() => openDrawer(merchant.id)}
                            >
                              {merchant.name}
                            </button>
                          </th>
                        );
                      if (column === "actions")
                        return (
                          <td key={column}>
                            <div className="table-row-actions">
                              {aiAccess && (
                                <Button
                                  className="table-action-button"
                                  variant="outline"
                                  disabled={
                                    busy ||
                                    !aiEnabled ||
                                    merchant.scoreRestricted
                                  }
                                  onClick={() => {
                                    openDrawer(merchant.id);
                                    void run([merchant.id], "analyze");
                                  }}
                                >
                                  <Sparkles size={16} aria-hidden />
                                  <span className="desktop-action-label">
                                    Phân tích AI
                                  </span>
                                </Button>
                              )}
                              {(merchant.aiAt || results[merchant.id]) && (
                                <Button
                                  className="table-action-button"
                                  variant="outline"
                                  onClick={() => openDrawer(merchant.id)}
                                >
                                  <PanelRightOpen size={16} aria-hidden />
                                  <span className="desktop-action-label">
                                    Xem kết quả
                                  </span>
                                </Button>
                              )}
                              {maps && (
                                <a
                                  href={maps}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label="Mở Google Maps"
                                >
                                  <MapPin size={16} aria-hidden />
                                </a>
                              )}
                            </div>
                          </td>
                        );
                      return (
                        <td
                          className={column === "phone" ? "nowrap" : undefined}
                          key={column}
                        >
                          {valueFor(merchant, column)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <Store size={26} aria-hidden />
          <h2>Không tìm thấy cửa hàng</h2>
        </div>
      )}
      {!!items.length && (
        <div className="merchant-cards" aria-label="Danh sách thẻ cửa hàng">
          {items.map((merchant) => {
            const map = mapsHref(merchant.geography, merchant.axio);
            return (
              <article className="merchant-card" key={merchant.id}>
                <div className="merchant-card-heading">
                  <div>
                    <button
                      type="button"
                      className="merchant-link"
                      onClick={() => openDrawer(merchant.id)}
                    >
                      {merchant.name}
                    </button>
                    <MerchantLocation merchant={merchant} />
                  </div>
                  <label className="merchant-card-select">
                    <input
                      type="checkbox"
                      aria-label={"Chọn " + merchant.name}
                      checked={checkedIds.has(merchant.id)}
                      disabled={busy || selecting}
                      onChange={(event) =>
                        selectOne(merchant.id, event.target.checked)
                      }
                    />
                  </label>
                </div>
                <div className="merchant-card-meta">
                  <MerchantRating merchant={merchant} />
                  <MerchantPriority merchant={merchant} />
                </div>
                <MerchantScoreGrid merchant={merchant} />
                <div className="merchant-card-actions">
                  <small>
                    {merchant.aiAt || results[merchant.id]
                      ? "Đã phân tích AI"
                      : "Chưa phân tích AI"}
                  </small>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openDrawer(merchant.id)}
                  >
                    Xem nhanh
                  </Button>
                  {map && (
                    <Button variant="outline" asChild>
                      <a
                        href={map}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Chỉ đường"
                      >
                        <MapPin size={18} aria-hidden />
                      </a>
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="table-footer">
        <span>
          {total
            ? (page - 1) * pageSize +
              1 +
              "–" +
              Math.min(page * pageSize, total) +
              " / " +
              total +
              " cửa hàng"
            : "0 cửa hàng"}
        </span>
        <label className="page-size">
          Mỗi trang{" "}
          <select
            aria-label="Merchant mỗi trang"
            value={pageSize}
            onChange={(event) =>
              router.replace(
                catalogUrl({
                  ...f,
                  page: 1,
                  pageSize: Number(event.target.value) as Filters["pageSize"],
                }),
                { scroll: false },
              )
            }
          >
            {catalogPageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="pagination">
          {page > 1 && (
            <Button variant="outline" asChild>
              <Link
                href={catalogUrl({ ...f, page: page - 1 })}
                scroll={false}
                aria-label="Trang trước"
              >
                ‹
              </Link>
            </Button>
          )}
          <span>
            Trang {page}/{last}
          </span>
          {page < last && (
            <Button variant="outline" asChild>
              <Link
                href={catalogUrl({ ...f, page: page + 1 })}
                scroll={false}
                aria-label="Trang sau"
              >
                ›
              </Link>
            </Button>
          )}
        </div>
      </div>
      {active && (
        <MerchantDrawer
          key={active.id}
          merchant={active}
          result={results[active.id]?.result}
          busy={busy}
          aiEnabled={aiEnabled && aiAccess}
          onAnalyze={(force) => void run([active.id], "analyze", force)}
          quota={quota}
          onClose={closeDrawer}
          notice={notice}
        />
      )}
    </section>
  );
}
