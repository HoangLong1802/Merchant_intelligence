"use client";

import { useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { fold } from "../import/axio";
import type { GeoField } from "./geography";

export type FilterOption = { key: string; label: string; count?: number };
export type LocationOptions = Record<GeoField, FilterOption[]>;

export function FilterDropdown({
  label,
  options,
  displayLabel = label,
  selected,
  multiple = false,
  onChange,
}: {
  label: string;
  displayLabel?: string;
  options: FilterOption[];
  selected: string[];
  multiple?: boolean;
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const picked =
    options.find(({ key }) => key === selected[0])?.label ?? selected[0];
  const matches = options.filter(({ key, label }) =>
    fold(label + " " + key).includes(fold(search)),
  );
  return (
    <details
      className="filter-dropdown"
      name="database-filters"
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={label}>
        <span>
          {displayLabel}
          <small>
            {selected.length > 1
              ? selected.length + " đã chọn"
              : picked || "Tất cả"}
          </small>
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <div className="filter-popover">
        <label className="search">
          <Search size={15} aria-hidden />
          <input
            type="search"
            aria-label={"Tìm " + label.toLowerCase()}
            placeholder="Tìm kiếm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="filter-options" aria-label={label}>
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])}>
              Bỏ chọn
            </button>
          )}
          {matches.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              aria-pressed={selected.includes(key)}
              onClick={(event) => {
                onChange(
                  selected.includes(key)
                    ? selected.filter((value) => value !== key)
                    : multiple
                      ? [...selected, key]
                      : [key],
                );
                if (!multiple)
                  event.currentTarget
                    .closest("details")
                    ?.removeAttribute("open");
              }}
            >
              <span>{label}</span>
              {count !== undefined && <small>{count}</small>}
              {selected.includes(key) && <Check size={14} aria-hidden />}
            </button>
          ))}
          {!matches.length && <p>Không có lựa chọn phù hợp.</p>}
        </div>
      </div>
    </details>
  );
}
