import type { Metadata } from "next";
import { CatalogFilters } from "@/features/merchants/catalog-filters";
import { CatalogView } from "@/features/merchants/catalog-view";
import { filtersSchema } from "@/features/merchants/catalog";
import { getCatalog } from "@/services/pilot-catalog";
import { aiConfig } from "@/config/ai";
export const metadata: Metadata = { title: "Database" };

export default async function MerchantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = filtersSchema.parse(await searchParams);
  const selectionScope = JSON.stringify({
    ...filters,
    page: 1,
    pageSize: 10,
    view: "table",
  });
  let catalog;
  let aiEnabled = true;
  try {
    catalog = await getCatalog(filters);
  } catch {
    catalog = undefined;
  }
  try {
    aiEnabled = aiConfig().AI_ENABLED === "true";
  } catch {}
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Database</h1>
          <p>Tra cứu cửa hàng, kênh liên hệ và thông tin nguồn.</p>
        </div>
      </div>
      {catalog ? (
        <div className="pilot-stack">
          <CatalogFilters filters={filters} options={catalog} />
          <CatalogView
            key={selectionScope}
            aiAccess
            aiEnabled={aiEnabled}
            items={catalog.items}
            total={catalog.total}
            page={catalog.page}
            filters={filters}
          />
        </div>
      ) : (
        <section className="panel panel-body" role="alert">
          <h2>Chưa thể tải danh sách</h2>
          <p>Kiểm tra kết nối MongoDB và kết quả khởi tạo index.</p>
        </section>
      )}
    </>
  );
}
