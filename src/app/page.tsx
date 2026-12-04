import Link from "next/link";
import { Store, Phone, MessageCircle, CopyCheck, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDashboard } from "@/services/pilot-catalog";
import type { Bucket } from "@/features/merchants/catalog";

function Distribution({
  title,
  data,
  total,
}: {
  title: string;
  data: Bucket[];
  total: number;
}) {
  return (
    <section className="panel panel-body">
      <h2>{title}</h2>
      {total && data.length ? (
        <div className="distribution">
          {data.map((item) => (
            <div key={item.label}>
              <div className="distribution-label">
                <span>{item.label}</span>
                <strong>{item.count}</strong>
              </div>
              <progress
                value={item.count}
                max={total}
                aria-label={item.label}
              />
            </div>
          ))}
        </div>
      ) : (
        <p>Chưa có dữ liệu.</p>
      )}
    </section>
  );
}

export default async function DashboardPage() {
  let data;
  try {
    data = await getDashboard();
  } catch {
    data = undefined;
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Tổng quan</h1>
          <p>Theo dõi chất lượng và khả năng liên hệ của dữ liệu cửa hàng.</p>
        </div>
        <div className="catalog-actions">
          <Button variant="outline" asChild>
            <Link href="/merchants">
              <Store size={17} aria-hidden /> Mở Database
            </Link>
          </Button>
          <Button asChild>
            <Link href="/imports">
              <FileUp size={17} aria-hidden /> Nhập dữ liệu
            </Link>
          </Button>
        </div>
      </div>
      {data ? (
        <>
          <div className="metrics pilot-metrics">
            {[
              { label: "Tổng cửa hàng", value: data.total, Icon: Store },
              { label: "Có số điện thoại", value: data.phone, Icon: Phone },
              { label: "Có Zalo", value: data.zalo, Icon: MessageCircle },
              {
                label: "Cần xác minh trùng",
                value: data.duplicate,
                Icon: CopyCheck,
              },
            ].map(({ label, value, Icon }) => (
              <section key={label} className="panel metric">
                <div className="metric-heading">
                  <h2>{label}</h2>
                  <span className="tile-icon">
                    <Icon size={19} aria-hidden />
                  </span>
                </div>
                <strong>{value.toLocaleString("vi-VN")}</strong>
              </section>
            ))}
          </div>
          <div className="dashboard-grid pilot-dashboard">
            <section className="panel panel-body">
              <h2>Độ đầy đủ dữ liệu</h2>
              {data.total ? (
                <>
                  <strong className="coverage">{data.completeness}%</strong>
                  <progress
                    value={data.completeness}
                    max={100}
                    aria-label="Tỷ lệ trường có dữ liệu"
                  />
                  <p>
                    Tỷ lệ ô có dữ liệu trong 6 trường gồm tên, ngành, địa chỉ,
                    điện thoại, rating và lượt review.
                  </p>
                </>
              ) : (
                <p>Nhập dữ liệu để đo độ đầy đủ.</p>
              )}
            </section>
            <Distribution
              title="Kênh liên hệ khả dụng"
              data={data.contact}
              total={data.total}
            />
            <Distribution
              title="Phân bổ ngành hàng"
              data={data.categories}
              total={data.total}
            />
            <Distribution
              title="Phân bổ rating"
              data={data.ratings}
              total={data.total}
            />
            <Distribution
              title="Loại số điện thoại"
              data={data.phoneTypes}
              total={data.total}
            />
            <section className="panel panel-body">
              <h2>Lịch sử nhập</h2>
              {data.batches.length ? (
                <>
                  <div className="import-tallies">
                    <span>
                      <strong>{data.valid}</strong> Lead hợp lệ
                    </span>
                    <span>
                      <strong>{data.duplicateLeads}</strong> Lead nghi trùng
                    </span>
                    <span>
                      <strong>{data.incomplete}</strong> Lead thiếu hoặc sai dữ
                      liệu
                    </span>
                  </div>
                  <ul className="history-list">
                    {data.batches.slice(0, 5).map((b) => (
                      <li key={b.id}>
                        <strong>{b.label}</strong>
                        <span>
                          {b.imported}/{b.rowCount} cửa hàng ·{" "}
                          {b.status === "completed"
                            ? "Hoàn tất"
                            : b.status === "failed"
                              ? "Lỗi"
                              : "Đang xử lý"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link className="merchant-link" href="/imports">
                    Xem toàn bộ lịch sử
                  </Link>
                </>
              ) : (
                <p>Chưa có lượt nhập.</p>
              )}
            </section>
          </div>
        </>
      ) : (
        <section className="panel panel-body" role="alert">
          <h2>Chưa thể tải dữ liệu</h2>
          <p>Kiểm tra kết nối MongoDB và cấu hình môi trường.</p>
        </section>
      )}
    </>
  );
}
