"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  geoFields,
  geoLabels,
  geographyInput,
  type Geography,
} from "./geography";

export function GeoEditor({
  id,
  geography,
  address,
}: {
  id: string;
  geography?: Geography;
  address?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <section className="panel panel-body">
      <h2>Địa chỉ và địa giới</h2>
      <dl className="detail-fields">
        <div>
          <dt>Địa chỉ gốc</dt>
          <dd>{geography?.fullAddress ?? address ?? "Chưa xác định"}</dd>
        </div>
        {geography?.normalizedAddress && (
          <div>
            <dt>Địa chỉ chuẩn hóa</dt>
            <dd>{geography.normalizedAddress}</dd>
          </div>
        )}
        {geography?.legacyWard && (
          <div>
            <dt>Phường cũ</dt>
            <dd>{geography.legacyWard}</dd>
          </div>
        )}
        {geography?.geoMappingVersion && (
          <div>
            <dt>Căn cứ địa lý</dt>
            <dd>
              {geography.geoMappingSource === "1685/NQ-UBTVQH15"
                ? "Nghị quyết 1685/NQ-UBTVQH15"
                : geography.geoMappingSource === "manual"
                  ? "Chỉnh sửa thủ công"
                  : geography.geoMappingSource === "conflict"
                    ? "Địa giới mâu thuẫn, cần xác minh"
                    : "Địa chỉ nguồn"}
            </dd>
          </div>
        )}
        {geoFields.map((field) => (
          <div key={field}>
            <dt>{geoLabels[field]}</dt>
            <dd>{geography?.[field] || "Chưa xác định"}</dd>
          </div>
        ))}
        <div>
          <dt>Số nhà</dt>
          <dd>{geography?.houseNumber || "Chưa xác định"}</dd>
        </div>
        <div>
          <dt>Tọa độ</dt>
          <dd>
            {geography?.latitude !== undefined &&
            geography.longitude !== undefined
              ? [geography.latitude, geography.longitude].join(", ")
              : "Chưa xác định"}
          </dd>
        </div>
      </dl>
      <details>
        <summary>Chỉnh địa chỉ chuẩn hóa</summary>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const coord = (key: string) =>
              String(form.get(key) ?? "").trim() ? Number(form.get(key)) : null;
            const parsed = geographyInput.safeParse({
              ...Object.fromEntries(form),
              latitude: coord("latitude"),
              longitude: coord("longitude"),
            });
            if (!parsed.success) {
              setMessage(
                "Kiểm tra định dạng địa chỉ. Nhập cả hai tọa độ hoặc để trống cả hai.",
              );
              return;
            }
            setBusy(true);
            setMessage("");
            try {
              const response = await fetch("/api/merchant-geography", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "update",
                  id,
                  geography: parsed.data,
                }),
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              setMessage("Đã lưu địa chỉ chuẩn hóa.");
              router.refresh();
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : "Chưa lưu được địa chỉ.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="field-grid">
            {geoFields.map((field) => (
              <label key={field}>
                {geoLabels[field]}{" "}
                <input
                  name={field}
                  maxLength={160}
                  defaultValue={geography?.[field]}
                  placeholder="Chưa xác định"
                />
              </label>
            ))}
            <label>
              Số nhà{" "}
              <input
                name="houseNumber"
                maxLength={60}
                defaultValue={geography?.houseNumber}
                placeholder="Chưa xác định"
              />
            </label>
            <label>
              Vĩ độ{" "}
              <input
                name="latitude"
                type="number"
                step="any"
                min={-90}
                max={90}
                defaultValue={geography?.latitude}
              />
            </label>
            <label>
              Kinh độ{" "}
              <input
                name="longitude"
                type="number"
                step="any"
                min={-180}
                max={180}
                defaultValue={geography?.longitude}
              />
            </label>
          </div>
          <Button disabled={busy}>Lưu địa chỉ chuẩn hóa</Button>
          {message && <p role="status">{message}</p>}
        </form>
      </details>
    </section>
  );
}
