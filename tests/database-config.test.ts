import { test } from "node:test";
import assert from "node:assert/strict";
import {
  atlasHost,
  databaseConfig,
  demoDatabase,
  pilotDatabase,
} from "../src/config/database.ts";

test("Atlas chi cho phep database pilot va TLS xac thuc", () => {
  const previousUri = process.env.MONGODB_URI;
  const previousDatabase = process.env.MONGODB_DATABASE;
  try {
    delete process.env.MONGODB_DATABASE;
    const uri = "mongodb+srv://fixture:fixture@" + atlasHost + "/";
    process.env.MONGODB_URI = uri + pilotDatabase;
    assert.equal(databaseConfig().name, pilotDatabase);
    for (const invalid of [
      uri + "merchant_crm_pilot_test",
      uri,
      uri + pilotDatabase + "?tls=false",
      "mongodb://127.0.0.1:27017/" + pilotDatabase,
    ]) {
      process.env.MONGODB_URI = invalid;
      assert.throws(databaseConfig);
    }

    process.env.MONGODB_DATABASE = demoDatabase;
    process.env.MONGODB_URI = uri + demoDatabase;
    assert.equal(databaseConfig().name, demoDatabase);

    process.env.MONGODB_DATABASE = "merchant_crm_production";
    assert.throws(databaseConfig);
  } finally {
    if (previousUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousUri;
    if (previousDatabase === undefined) delete process.env.MONGODB_DATABASE;
    else process.env.MONGODB_DATABASE = previousDatabase;
  }
});
