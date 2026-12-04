"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterDropdown, type LocationOptions } from "./filter-dropdown";
import { decisionStages } from "./decision-access";
import { geoFields, geoLabels, type GeoField } from "./geography";
import type { AreaSummary } from "@/services/pilot-catalog";
import {
  contactFilters,
  contactLabels,
  statuses,
  filtersSchema,
  catalogUrl,
  type BatchSummary,
  type Filters,
} from "./catalog";

type Options = {
  categories: string[];
  areas: string[];
  phoneTypes: string[];
  sources: string[];
  batches: BatchSummary[];
  geography: LocationOptions;
  areaSummary: AreaSummary;
};
function SelectField({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: [string, string][];
}) {
  return (
    <label>
      {label}
      <select name={name} aria-label={label} defaultValue={value}>
        <option value="">Tất cả</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
const pairs = (values: string[]): [string, string][] =>
  values.map((value) => [value, value]);
export function CatalogFilters({
  filters: f,
  options: o,
}: {
  filters: Filters;
  options: Options;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [primary, setPrimary] = useState({
    province: f.province,
    district: f.district,
    ward: f.ward,
    street: f.street,
    category: f.category,
    aiPriority: f.aiPriority,
  });
  const [resetVersion, setResetVersion] = useState(0);
  const sheet = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function apply(next = primary) {
    clearTimeout(timer.current);
    if (!form.current) return;
    const values = Object.fromEntries(new FormData(form.current));
    const filters = filtersSchema.parse({
      ...values,
      pageSize: f.pageSize,
      ...next,
    });
    startTransition(() =>
      router.replace(catalogUrl(filters), { scroll: false }),
    );
  }
  function choose(field: GeoField, values: string[]) {
    const descendants = geoFields.slice(geoFields.indexOf(field) + 1);
    const next = {
      ...primary,
      ...Object.fromEntries(descendants.map((child) => [child, []])),
      [field]: values,
    };
    setPrimary(next);
    apply(next);
  }
  function reset() {
    clearTimeout(timer.current);
    setPrimary({
      province: [],
      district: [],
      ward: [],
      street: [],
      category: "",
      aiPriority: "",
    });
    setResetVersion((value) => value + 1);
    startTransition(() =>
      router.replace(
        catalogUrl(filtersSchema.parse({ view: f.view, pageSize: f.pageSize })),
        {
          scroll: false,
        },
      ),
    );
  }
  const priorities = [
    ["high", "P1"],
    ["potential", "P2"],
    ["verify", "P3"],
    ["low", "P4"],
    ["veryLow", "P5"],
    ["none", "Cần xác minh"],
  ] as const;
  return (
    <form
      ref={form}
      className="panel panel-body filter-panel filter-v2"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
      onChange={(event) => {
        const input = event.target;
        if (!(
          input instanceof HTMLInputElement ||
          input instanceof HTMLSelectElement
        ))
          return;
        if (!input.name) return;
        clearTimeout(timer.current);
        if (input.tagName === "SELECT") apply();
        else timer.current = setTimeout(() => apply(), 250);
      }}
    >
      <input type="hidden" name="view" value={f.view} />
      <div className="filter-toolbar" key={"toolbar-" + resetVersion}>
        <label className="search">
          <Search size={17} aria-hidden />
          <input
            name="q"
            type="search"
            aria-label="Tìm cửa hàng"
            defaultValue={resetVersion ? "" : f.q}
            maxLength={160}
            placeholder="Tên cửa hàng, mã hoặc địa chỉ"
          />
        </label>
        <Button
          type="button"
          variant="outline"
          className="mobile-filter-trigger"
          onClick={() => sheet.current?.showModal()}
        >
          <SlidersHorizontal size={17} aria-hidden /> Lọc
        </Button>
        {pending && <span role="status">Đang lọc…</span>}
      </div>
      <dialog
        ref={sheet}
        className="catalog-filter-sheet"
        aria-label="Bộ lọc cửa hàng"
        onClick={(event) => {
          if (event.target === event.currentTarget) sheet.current?.close();
        }}
      >
        <div className="filter-sheet-body">
          <div className="filter-sheet-heading">
            <h2>Bộ lọc cửa hàng</h2>
            <Button
              type="button"
              variant="outline"
              aria-label="Đóng bộ lọc"
              onClick={() => sheet.current?.close()}
            >
              <X size={20} aria-hidden />
            </Button>
          </div>
          <div className="filter-sheet-controls" key={"sort-" + resetVersion}>
            <select
              name="sort"
              aria-label="Sắp xếp"
              defaultValue={resetVersion ? "" : f.sort}
            >
              <option value="">Điểm ưu tiên ↓</option>
              <option value="aiScore">Tiềm năng ký kết ↓</option>
              <option value="contactabilityScore">
                Tiếp cận người quyết định ↓
              </option>
              <option value="district">Quận / Khu vực A–Z</option>
              <option value="rating">Rating ↓</option>
              <option value="street">Tên đường A–Z</option>
            </select>
            <Button type="button" variant="outline" onClick={reset}>
              Đặt lại
            </Button>
          </div>
          <div className="filter-primary" key={"primary-" + resetVersion}>
            {geoFields.map((field) => (
              <FilterDropdown
                key={field}
                label={geoLabels[field]}
                displayLabel={
                  field === "district" ? "Quận / Khu vực" : geoLabels[field]
                }
                selected={primary[field]}
                options={o.geography[field]}
                multiple
                onChange={(values) => choose(field, values)}
              />
            ))}
            <FilterDropdown
              label="Ngành hàng"
              options={o.categories.map((name) => ({ key: name, label: name }))}
              selected={primary.category ? [primary.category] : []}
              onChange={([category = ""]) => {
                const next = { ...primary, category };
                setPrimary(next);
                apply(next);
              }}
            />
            <FilterDropdown
              label="Độ ưu tiên"
              options={priorities.map(([key, label]) => ({ key, label }))}
              selected={primary.aiPriority ? [primary.aiPriority] : []}
              onChange={([value = ""]) => {
                const next = {
                  ...primary,
                  aiPriority: filtersSchema.parse({ aiPriority: value })
                    .aiPriority,
                };
                setPrimary(next);
                apply(next);
              }}
            />
          </div>
          <details key={"advanced-" + resetVersion}>
            <summary>
              <SlidersHorizontal size={17} aria-hidden /> Bộ lọc nâng cao
            </summary>
            <div className="field-grid">
              <SelectField
                name="decisionStage"
                label="Xác minh người quyết định"
                value={resetVersion ? "" : f.decisionStage}
                options={Object.entries(decisionStages)}
              />
              <SelectField
                name="aiStatus"
                label="Trạng thái phân tích AI"
                value={resetVersion ? "" : f.aiStatus}
                options={[
                  ["analyzed", "Đã phân tích"],
                  ["unanalysed", "Chưa phân tích"],
                ]}
              />
              <label>
                Tiềm năng ký kết tối thiểu{" "}
                <input
                  type="number"
                  name="signingMin"
                  min={0}
                  max={100}
                  defaultValue={resetVersion ? "" : f.signingMin || ""}
                />
              </label>
              <label>
                Điểm tiếp cận người quyết định tối thiểu{" "}
                <input
                  type="number"
                  name="contactMin"
                  min={0}
                  max={100}
                  defaultValue={resetVersion ? "" : f.contactMin || ""}
                />
              </label>
              <SelectField
                name="area"
                label="Khu vực"
                value={resetVersion ? "" : f.area}
                options={pairs(o.areas)}
              />
              <label>
                Rating tối thiểu
                <input
                  name="rating"
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  defaultValue={resetVersion ? "" : f.rating || ""}
                />
              </label>
              <label>
                Lượt review tối thiểu
                <input
                  name="reviews"
                  type="number"
                  min="0"
                  max="100000000"
                  defaultValue={resetVersion ? "" : f.reviews || ""}
                />
              </label>
              <SelectField
                name="phoneType"
                label="Loại số điện thoại"
                value={resetVersion ? "" : f.phoneType}
                options={pairs(o.phoneTypes)}
              />
              <SelectField
                name="status"
                label="Trạng thái"
                value={resetVersion ? "" : f.status}
                options={Object.entries(statuses)}
              />
              <SelectField
                name="source"
                label="Nguồn dữ liệu"
                value={resetVersion ? "" : f.source}
                options={pairs(o.sources)}
              />
              <SelectField
                name="batch"
                label="Lượt nhập"
                value={resetVersion ? "" : f.batch}
                options={o.batches.map((batch) => [batch.id, batch.label])}
              />
              <label>
                Ngày nhập từ{" "}
                <input
                  type="date"
                  name="importedFrom"
                  defaultValue={resetVersion ? "" : f.importedFrom}
                />
              </label>
              <label>
                Ngày nhập đến{" "}
                <input
                  type="date"
                  name="importedTo"
                  defaultValue={resetVersion ? "" : f.importedTo}
                />
              </label>
              {contactFilters.map((key) => (
                <SelectField
                  key={key}
                  name={key}
                  label={contactLabels[key]}
                  value={resetVersion ? "" : f[key]}
                  options={[
                    ["yes", "Có"],
                    ["no", "Không có"],
                  ]}
                />
              ))}
            </div>
            <Button type="submit" variant="outline">
              Lọc cửa hàng
            </Button>
          </details>
          <Button
            type="button"
            className="mobile-filter-done"
            onClick={() => sheet.current?.close()}
          >
            Xem kết quả
          </Button>
        </div>
      </dialog>
      <details className="area-summary">
        <summary>
          Thống kê khu vực{" "}
          <span>
            P1 {o.areaSummary.p1} · P2 {o.areaSummary.p2} · Chưa xác định quận{" "}
            {o.areaSummary.unknownDistrict}
          </span>
        </summary>
        <div className="field-grid">
          {(["district", "ward", "street"] as const).map((field) => (
            <section key={field}>
              <strong>{geoLabels[field]}</strong>
              <ul>
                {o.areaSummary[field].map(({ key, label, count }) => (
                  <li key={key}>
                    <button
                      type="button"
                      className="merchant-link"
                      onClick={() => choose(field, [key])}
                    >
                      {label} ({count})
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>
    </form>
  );
}
