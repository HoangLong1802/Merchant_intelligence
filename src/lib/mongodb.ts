import mongoose from "mongoose";
import { databaseConfig } from "../config/database.ts";

const globalCache = globalThis as typeof globalThis & {
  crmMongo?: Promise<typeof mongoose>;
};

export function connectMongo() {
  const { uri, atlas } = databaseConfig();
  globalCache.crmMongo ??= mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: false,
      autoCreate: false,
      ...(atlas ? { tls: true, maxPoolSize: 10 } : {}),
    })
    .catch((error: unknown) => {
      globalCache.crmMongo = undefined;
      throw error;
    });
  return globalCache.crmMongo;
}

export async function disconnectMongo() {
  await mongoose.disconnect();
  globalCache.crmMongo = undefined;
}
