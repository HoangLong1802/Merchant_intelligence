"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  businessModels,
  decisionRoles,
  emptyDecision,
  type DecisionProfile,
} from "./decision-access";

const labels = {
  authority: "Có quyền quyết định hợp tác",
  direct: "Có kênh liên hệ trực tiếp",
  response: "Đã phản hồi",
  meeting: "Có thể hẹn trình bày",
  simple: "Cơ cấu quyết định đơn giản",
} as const;
const directFields = ["direct", "response", "meeting"] as const;

export function DecisionEditor({
  id,
  initial,
  revision = 0,
}: {
  id: string;
  initial?: DecisionProfile;
  revision?: number;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState({ ...emptyDecision, ...initial });
  const [currentRevision, setRevision] = useState(revision);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  function update(fields: Partial<DecisionProfile>) {
    setProfile((previous) => {
      const next = { ...previous, ...fields };
      if (fields.role && fields.role !== previous.role)
        next.authority = "unknown";
      if (next.authority !== "yes") {
        next.direct = next.response = next.meeting = "unknown";
        next.booked = false;
      }
      if (fields.meeting === "no") next.booked = false;
      if (fields.booked) next.meeting = "yes";
      return next;
    });
  }
  return (
    <details className="decision-editor">
      <summary>Cập nhật bằng chứng người quyết định</summary>
      <form
        className="ai-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setNotice("");
          try {
            const response = await fetch("/api/decision-access", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, revision: currentRevision, profile }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            setRevision(data.revision);
            setNotice("Đã lưu bằng chứng tiếp cận.");
            router.refresh();
          } catch (error) {
            setNotice(
              error instanceof Error
                ? error.message
                : "Chưa lưu được cập nhật.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          Chỉ chọn dữ kiện đã kiểm tra với cửa hàng hoặc người có thẩm quyền.
        </p>
        <div className="field-grid">
          <label>
            Vai trò đầu mối
            <select
              value={profile.role}
              onChange={(e) =>
                update({ role: e.target.value as DecisionProfile["role"] })
              }
            >
              {Object.entries(decisionRoles).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(["authority", ...directFields, "simple"] as const).map((field) => (
            <label key={field}>
              {labels[field]}
              <select
                value={profile[field]}
                disabled={
                  field !== "authority" &&
                  field !== "simple" &&
                  profile.authority !== "yes"
                }
                onChange={(e) =>
                  update({
                    [field]: e.target.value as DecisionProfile[typeof field],
                  })
                }
              >
                <option value="unknown">Chưa xác minh</option>
                <option
                  value="yes"
                  disabled={
                    field === "authority" &&
                    (profile.role === "unknown" || profile.role === "staff")
                  }
                >
                  Đã xác minh có
                </option>
                <option value="no">Đã xác minh không</option>
              </select>
            </label>
          ))}
          <label>
            Đầu mối quyết định đã xác minh
            <select
              value={profile.scope}
              onChange={(e) =>
                update({ scope: e.target.value as DecisionProfile["scope"] })
              }
            >
              <option value="unknown">Chưa xác định</option>
              <option value="local">Tại cửa hàng</option>
              <option value="head-office">Qua trụ sở</option>
            </select>
          </label>
          <label>
            Loại hình đã xác minh
            <select
              value={profile.businessModel}
              onChange={(e) =>
                update({
                  businessModel: e.target
                    .value as DecisionProfile["businessModel"],
                })
              }
            >
              {Object.entries(businessModels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>Số điểm bán đã xác minh
            <input type="number" min={1} max={10000} step={1} value={profile.verifiedLocations ?? ""} onChange={(event)=>update({verifiedLocations:event.target.value?Number(event.target.value):undefined})} />
          </label>
        </div>
        <div className="catalog-actions">
          <label>
            <input
              type="checkbox"
              checked={profile.booked}
              disabled={profile.authority !== "yes"}
              onChange={(e) => update({ booked: e.target.checked })}
            />{" "}
            Đã chốt hẹn với người quyết định
          </label>
          <label>
            <input
              type="checkbox"
              checked={profile.samePhoneZalo}
              onChange={(e) => update({ samePhoneZalo: e.target.checked })}
            />{" "}
            Điện thoại và Zalo cùng đầu mối
          </label>
          <label>
            <input
              type="checkbox"
              checked={profile.declined}
              onChange={(e) => update({ declined: e.target.checked })}
            />{" "}
            Đã từ chối liên hệ
          </label>
        </div>
        <Button disabled={busy}>Lưu bằng chứng tiếp cận</Button>
        {notice && <p role="status">{notice}</p>}
      </form>
    </details>
  );
}
