"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { categories, knowledgeFields, type Knowledge } from "./analyst";
import type { analystSettings } from "@/services/merchant-analyst";

export function AnalystSettings({
  details,
}: {
  details: NonNullable<Awaited<ReturnType<typeof analystSettings>>>;
}) {
  const router = useRouter();
  const [content, setContent] = useState<Knowledge>(details.knowledge.content);
  const [preferences, setPreferences] = useState(details.preferences);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferencesNotice, setPreferencesNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fields = Object.entries(knowledgeFields) as [
    keyof typeof knowledgeFields,
    string,
  ][];
  const u = details.usage;
  const number = (value: number) =>
    new Intl.NumberFormat("vi-VN").format(Math.round(value));
  const percent = (a: number, b: number) =>
    b ? Math.round((100 * a) / b) + "%" : "—";
  const displayTime = (when?: number | string) =>
    when
      ? new Date(when).toLocaleString("vi-VN", { timeZone: "Asia/Bangkok" })
      : "—";
  const activeRequests = (details.lastRate?.requestsUntil ?? 0) > Date.now();
  const activeTokens = (details.lastRate?.tokensUntil ?? 0) > Date.now();
  const average = u.completed ? u.completedTokens / u.completed : 0;
  const estimatedSaving = u.saved + u.providerCached + u.playbook * average;
  return (
    <section className="panel panel-body">
      <h2>Kiến thức AI</h2>
      <p>
        {details.enabled ? "Đang bật" : "Đang tắt hoặc thiếu cấu hình"} ·{" "}
        {details.provider} · {details.model} · Phiên bản{" "}
        {details.knowledge.version}
      </p>
      <dl className="detail-fields">
        {[
          [
            "Lượt phân tích AI thành công / sử dụng lại cache",
            number(u.completed) + " / " + number(u.cached),
          ],
          [
            "Lượt gọi API hôm nay / tháng",
            number(u.today) + " / " + number(u.calls),
          ],
          ["Lượt lỗi sau khi gửi", number(u.failed)],
          ["Lượt dùng model dự phòng", number(u.modelFallbacks)],
          [
            "Token vào / ra trong tháng",
            number(u.input) + " / " + number(u.output),
          ],
          [
            "Token reasoning trong đầu ra",
            u.reasoningCalls
              ? number(u.reasoning) +
                " · " +
                u.reasoningCalls +
                " phản hồi có số liệu"
              : "Chưa được báo cáo",
          ],
          [
            "Token trung bình mỗi Merchant thành công",
            u.completed ? number(average) : "—",
          ],
          ["Cache hit rate", percent(u.cached, u.completed + u.cached)],
          [
            "Tỷ lệ dùng playbook",
            percent(u.playbook, u.completed + u.cached + u.playbook) +
              " · " +
              number(u.playbook) +
              " lượt",
          ],
          ["Token tiết kiệm ước tính", number(estimatedSaving)],
          ["Token từ cache của Groq", number(u.providerCached)],
          [
            "Requests còn lại theo ngày của model",
            activeRequests
              ? (details.lastRate?.requests ?? "—") +
                " · reset " +
                displayTime(details.lastRate?.requestsUntil)
              : "Chưa có số liệu còn hiệu lực",
          ],
          [
            "Token còn lại theo phút của model",
            activeTokens
              ? (details.lastRate?.tokens ?? "—") +
                " · reset " +
                displayTime(details.lastRate?.tokensUntil)
              : "Chưa có số liệu còn hiệu lực",
          ],
          [
            "Token đã dùng hôm nay tại workspace",
            number(u.todayTokens) + " · reset " + displayTime(details.resetAt),
          ],
          [
            "Ngân sách token hôm nay đã tính cả dự trù",
            number(u.estimatedToday) +
              "/" +
              number(details.preferences.dailyTokenBudget),
          ],
          [
            "Tạm dừng theo Retry-After",
            details.lastRate?.pauseUntil &&
            details.lastRate.pauseUntil > Date.now()
              ? displayTime(details.lastRate.pauseUntil)
              : "—",
          ],
          ["Model dự phòng Groq", details.fallbackModel || "Chưa cấu hình"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        Ước tính tiết kiệm gồm token của kết quả dùng lại, cache của Groq và
        token trung bình nhân số lượt dùng mẫu. Quota phút và quota ngày được
        đọc riêng.
      </p>
      <form
        className="ai-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setSavingPreferences(true);
          setPreferencesNotice("");
          try {
            const response = await fetch("/api/merchant-analyst", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "preferences", preferences }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setPreferencesNotice("Đã lưu chế độ và ngân sách token.");
            router.refresh();
          } catch (error) {
            setPreferencesNotice(
              error instanceof Error ? error.message : "Chưa thể lưu cấu hình.",
            );
          } finally {
            setSavingPreferences(false);
          }
        }}
      >
        <label>
          Chế độ AI
          <select
            value={preferences.mode}
            onChange={(event) =>
              setPreferences({
                ...preferences,
                mode: event.target.value === "deep" ? "deep" : "economy",
              })
            }
          >
            <option value="economy">Tiết kiệm token</option>
            <option value="deep">Phân tích chuyên sâu</option>
          </select>
        </label>
        <label>
          Ngân sách token mỗi ngày
          <input
            type="number"
            min={1000}
            max={200000}
            step={1}
            required
            value={preferences.dailyTokenBudget}
            onChange={(event) =>
              setPreferences({
                ...preferences,
                dailyTokenBudget: Number(event.target.value),
              })
            }
          />
        </label>
        <label>
          Ngân sách token mỗi tháng
          <input
            type="number"
            min={1000}
            max={6200000}
            step={1}
            required
            value={preferences.monthlyTokenBudget}
            onChange={(event) =>
              setPreferences({
                ...preferences,
                monthlyTokenBudget: Number(event.target.value),
              })
            }
          />
        </label>
        <div>
          <Button type="submit" disabled={savingPreferences}>
            Lưu cấu hình token
          </Button>
        </div>
        {preferencesNotice && <p role="status">{preferencesNotice}</p>}
      </form>
      <form
        className="ai-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setNotice("");
          try {
            const res = await fetch("/api/merchant-analyst", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "knowledge",
                version: details.knowledge.version,
                content,
              }),
            });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error);
            setNotice("Đã lưu kiến thức AI.");
            router.refresh();
          } catch (error) {
            setNotice(
              error instanceof Error
                ? error.message
                : "Không lưu được kiến thức.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset>
          <legend>Ngành mục tiêu đã duyệt để dùng với AI</legend>
          <div className="catalog-actions">
            {categories.map((value) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={content.approvedCategories.includes(value)}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      approvedCategories: event.target.checked
                        ? [...current.approvedCategories, value]
                        : current.approvedCategories.filter(
                            (category) => category !== value,
                          ),
                    }))
                  }
                />{" "}
                {value}
              </label>
            ))}
          </div>
        </fieldset>
        <p>
          Chỉ bật chia sẻ cho nội dung đã được phép gửi nhà cung cấp API. Dữ
          liệu chưa được duyệt vẫn lưu nội bộ.
        </p>
        {fields.map(([id, label]) => {
          const item = content.notes[id] ?? { text: "", share: false };
          return (
            <div key={id}>
              <label>
                {label}
                <textarea
                  rows={2}
                  maxLength={500}
                  value={item.text}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      notes: {
                        ...current.notes,
                        [id]: {
                          ...item,
                          text: event.target.value,
                          share: false,
                          verified: false,
                        },
                      },
                    }))
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={item.verified === true}
                  disabled={!item.text.trim()}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      notes: {
                        ...current.notes,
                        [id]: {
                          ...item,
                          verified: event.target.checked,
                          share: event.target.checked && item.share,
                        },
                      },
                    }))
                  }
                />{" "}
                Đã xác minh mục này
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={item.verified === true && item.share}
                  disabled={!item.text.trim() || item.verified !== true}
                  onChange={(event) =>
                    setContent((current) => ({
                      ...current,
                      notes: {
                        ...current.notes,
                        [id]: { ...item, share: event.target.checked },
                      },
                    }))
                  }
                />{" "}
                Cho phép chia sẻ mục này
              </label>
            </div>
          );
        })}
        <div>
          <Button type="submit" disabled={busy}>
            Lưu kiến thức AI
          </Button>
        </div>
        {notice && <p role="status">{notice}</p>}
      </form>
    </section>
  );
}
