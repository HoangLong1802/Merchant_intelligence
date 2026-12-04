import assert from "node:assert/strict";
import { test } from "node:test";
import { models } from "../src/models/index.ts";
test("11 collection có index và validation bắt buộc", async () => {
  const names = [
    "users",
    "workspaces",
    "merchants",
    "activities",
    "import_batches",
    "raw_leads",
    "assignments",
    "follow_ups",
    "kpi_targets",
    "data_costs",
    "audit_logs",
  ];
  assert.deepEqual(
    Object.values(models).map((model) => model.collection.name),
    names,
  );
  for (const model of Object.values(models)) {
    assert.ok(model.schema.indexes().length);
    await assert.rejects(new model().validate(), { name: "ValidationError" });
  }
  await assert.rejects(
    new models.DataCost({
      amountVnd: -1,
      workspaceId: "000000000000000000000001",
      batchId: "000000000000000000000002",
      recordedAt: new Date(),
      source: "demo",
    }).validate(),
    /amountVnd/,
  );
});
