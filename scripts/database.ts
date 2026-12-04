import nextEnv from "@next/env";
import { connectMongo, disconnectMongo } from "../src/lib/mongodb.ts";
import {
  models,
  analystRunModel,
  analystKnowledgeModel,
} from "../src/models/index.ts";
import { databaseConfig, pilotWorkspace } from "../src/config/database.ts";
import { checkAtlasNetwork } from "./atlas-network.ts";

function failure(error: unknown) {
  if (!error || typeof error !== "object") return "Thao tác MongoDB thất bại.";
  const { code, codeName, name, message, cause } = error as Record<
    string,
    unknown
  >;
  if (code === 18 || code === 8000 || codeName === "AuthenticationFailed")
    return "Xác thực Atlas bị từ chối. Kiểm tra database user, mật khẩu đã mã hóa URL và authSource.";
  if (code === 13 || codeName === "Unauthorized")
    return "Database user thiếu quyền trên database đích. Kiểm tra quyền đọc, ghi, tạo collection và index.";
  if (code === 85 || code === 86)
    return "Index hiện có xung đột. Kiểm tra định nghĩa trước khi thực hiện thay đổi thủ công.";
  if (code === 11000)
    return "Có giá trị trùng vi phạm unique index. Dữ liệu hiện có được giữ nguyên.";
  if (name === "MongoServerSelectionError")
    return "Driver không chọn được node MongoDB. Kiểm tra TLS, firewall, IP Access List và trạng thái cluster.";
  if (typeof code === "string" && /^(ENOTFOUND|EAI_AGAIN|ENODATA)$/.test(code))
    return "Driver không phân giải được tên DNS.";
  if (
    typeof code === "string" &&
    /^(ERR_TLS|CERT_|UNABLE_TO_VERIFY|SELF_SIGNED)/.test(code)
  )
    return "TLS không xác thực được chứng chỉ của node.";
  if (cause && cause !== error) return failure(cause);
  if (
    typeof message === "string" &&
    /Authentication failed|bad auth/i.test(message)
  )
    return "Atlas từ chối xác thực database user.";
  return "Thao tác MongoDB thất bại. Kiểm tra cấu hình URI và quyền database.";
}

async function main() {
  nextEnv.loadEnvConfig(process.cwd(), false, {
    info: () => {},
    error: () => {},
  });
  let config;
  try {
    config = databaseConfig();
  } catch (error) {
    console.error(
      error instanceof Error && !(error.name === "ZodError")
        ? error.message
        : "CRM_MODE không hợp lệ.",
    );
    process.exitCode = 1;
    return;
  }
  if (config.atlas && !(await checkAtlasNetwork())) {
    process.exitCode = 1;
    return;
  }
  try {
    const first = connectMongo();
    if (first !== connectMongo())
      throw new Error("Cache connection không tái sử dụng promise.");
    const mongo = await first;
    const db = mongo.connection.db;
    if (!db || db.databaseName !== config.name)
      throw new Error("Database đích không khớp.");
    await db.command({ ping: 1 });
    console.log(
      `MongoDB ping và cache đạt trên ${db.databaseName}. Kết nối đã xác thực với cấu hình hiện tại.`,
    );
    const init = process.argv.includes("--init");
    const before = new Set(
      (await db.listCollections({}, { nameOnly: true }).toArray()).map(
        (info) => info.name,
      ),
    );
    if (!init) {
      console.log(`Đọc danh sách collection thành công (${before.size}).`);
      return;
    }
    const allModels = [
      ...Object.values(models),
      analystRunModel,
      analystKnowledgeModel,
    ];
    for (const model of init ? allModels : []) {
      const name = model.collection.name;
      if (!before.has(name)) {
        try {
          await model.createCollection();
        } catch (error) {
          if ((error as { code?: number }).code !== 48) throw error;
        }
      }
      await model.createIndexes();
      const indexes = await db.collection(name).listIndexes().toArray();
      for (const [key, options] of model.schema.indexes()) {
        const matching = indexes.some(
          (index) =>
            JSON.stringify(index.key) === JSON.stringify(key) &&
            Boolean(index.unique) === Boolean(options.unique) &&
            JSON.stringify(index.partialFilterExpression ?? null) ===
              JSON.stringify(options.partialFilterExpression ?? null),
        );
        if (!matching)
          throw new Error("Không xác minh được một index đã khai báo.");
      }
      console.log(
        `${name} (${before.has(name) ? "đã có" : "đã tạo"}): ${indexes.map((index) => index.name).join(", ")}`,
      );
    }
    const after = new Set(
      (await db.listCollections({}, { nameOnly: true }).toArray()).map(
        (info) => info.name,
      ),
    );
    if (init && allModels.some((model) => !after.has(model.collection.name)))
      throw new Error("Thiếu collection sau khởi tạo.");
    if (init)
      console.log(
        `Đã xác minh ${allModels.length} collection và các index khai báo trên database.`,
      );
    const workspace = await models.Workspace.findOneAndUpdate(
      { slug: pilotWorkspace },
      { $setOnInsert: { name: "Merchant CRM", slug: pilotWorkspace } },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
        timestamps: false,
      },
    );
    if (!workspace) throw new Error("Không thể khởi tạo workspace.");
    console.log("Đã xác minh workspace.");
  } catch (error) {
    console.error(failure(error));
    process.exitCode = 1;
  } finally {
    await disconnectMongo();
  }
}

await main();
