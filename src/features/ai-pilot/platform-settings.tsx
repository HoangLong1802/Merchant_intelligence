"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  forecastDays,
  platformFields,
  platformSchema,
  scenarioProbability,
  type PlatformContext,
} from "./platform-context";

type Topic = keyof typeof platformFields;
const topics = Object.keys(platformFields) as Topic[];
const empty = {
  text: "",
  source: "",
  updatedOn: "",
  status: "unverified" as const,
  share: false,
};
const rates = {
  contact: "Liên hệ được",
  interest: "Quan tâm sau khi liên hệ",
  signing: "Ký sau khi quan tâm",
} as const;

export function PlatformSettings({
  initial,
}: {
  initial: { version: number; content: PlatformContext };
}) {
  const [version, setVersion] = useState(initial.version);
  const [facts, setFacts] = useState(initial.content.facts);
  const [scenario, setScenario] = useState(initial.content.scenario);
  const [enabled, setEnabled] = useState(Boolean(initial.content.scenario));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function update(
    topic: Topic,
    patch: Partial<NonNullable<PlatformContext["facts"][Topic]>>,
  ) {
    setFacts((current) => ({
      ...current,
      [topic]: { ...(current[topic] ?? empty), ...patch },
    }));
  }
  const estimate = scenarioProbability(scenario);
  return (
    <section className="panel panel-body">
      <h2>Bối cảnh SOLASO và kịch bản dự báo</h2>
      <p>Chỉ chia sẻ mục đã xác minh và được phép gửi Groq.</p>
      <form
        className="ai-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const content = platformSchema.safeParse({
            facts: Object.fromEntries(
              Object.entries(facts).filter(
                ([, fact]) =>
                  fact.text.trim() || fact.source.trim() || fact.updatedOn,
              ),
            ),
            scenario: enabled
              ? Object.fromEntries(
                  Object.keys(rates).map((key) => {
                    const raw = String(form.get(key) ?? "").trim();
                    return [key, raw ? Number(raw) : null];
                  }),
                )
              : null,
          });
          if (!content.success) {
            setMessage(
              "Điền nội dung, nguồn và ngày cập nhật cho mỗi mục. Kịch bản cần đủ ba tỷ lệ từ 0 đến 99,9%.",
            );
            return;
          }
          setBusy(true);
          setMessage("");
          try {
            const response = await fetch("/api/platform-context", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ version, content: content.data }),
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error);
            setVersion(version + 1);
            setScenario(content.data.scenario);
            setMessage("Đã lưu cấu hình.");
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Không lưu được cấu hình.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {topics.map((topic) => {
          const fact = facts[topic] ?? empty;
          return (
            <details key={topic}>
              <summary>
                {platformFields[topic]} ·{" "}
                {fact.text
                  ? fact.status === "verified"
                    ? "Đã xác minh"
                    : "Chưa xác minh"
                  : "Chưa có dữ liệu"}
              </summary>
              <div className="field-grid">
                <label>
                  Nội dung{" "}
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={fact.text}
                    onChange={(e) =>
                      update(topic, {
                        text: e.target.value,
                        status: "unverified",
                        share: false,
                      })
                    }
                  />
                </label>
                <label>
                  Nguồn{" "}
                  <input
                    maxLength={240}
                    value={fact.source}
                    onChange={(e) =>
                      update(topic, {
                        source: e.target.value,
                        status: "unverified",
                        share: false,
                      })
                    }
                  />
                </label>
                <label>
                  Ngày cập nhật{" "}
                  <input
                    type="date"
                    value={fact.updatedOn}
                    onChange={(e) =>
                      update(topic, {
                        updatedOn: e.target.value,
                        status: "unverified",
                        share: false,
                      })
                    }
                  />
                </label>
                <label>
                  Trạng thái xác minh{" "}
                  <select
                    value={fact.status}
                    onChange={(e) =>
                      update(topic, {
                        status:
                          e.target.value === "verified"
                            ? "verified"
                            : "unverified",
                        share: false,
                      })
                    }
                  >
                    <option value="unverified">Chưa xác minh</option>
                    <option value="verified">Đã xác minh</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={fact.share}
                    disabled={fact.status !== "verified"}
                    onChange={(e) => update(topic, { share: e.target.checked })}
                  />{" "}
                  Cho phép gửi Groq
                </label>
              </div>
            </details>
          );
        })}
        <fieldset>
          <legend>Kịch bản ký kết trong {forecastDays} ngày</legend>
          <p>Chưa đủ dữ liệu dự báo cho từng Merchant.</p>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />{" "}
            Dùng giả định cho kịch bản chung
          </label>
          {enabled && (
            <div className="field-grid">
              {Object.entries(rates).map(([key, label]) => (
                <label key={key}>
                  {label} (%){" "}
                  <input
                    name={key}
                    type="number"
                    min={0}
                    max={99.9}
                    step={0.1}
                    required
                    defaultValue={scenario?.[key as keyof typeof rates]}
                  />
                </label>
              ))}
            </div>
          )}
          {enabled && estimate !== null && (
            <p>
              Ước tính kịch bản đã lưu, chưa hiệu chỉnh:{" "}
              {estimate.toLocaleString("vi-VN")}%.
            </p>
          )}
        </fieldset>
        <Button disabled={busy}>Lưu bối cảnh và kịch bản</Button>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}
