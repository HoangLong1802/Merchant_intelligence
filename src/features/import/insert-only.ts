/** A repeated import must never update any fields on a document that already exists. */
export function insertOnly<T extends object>(
  filter: object,
  document: T,
  now: Date,
) {
  return {
    updateOne: {
      filter,
      update: { $setOnInsert: { ...document, createdAt: now, updatedAt: now } },
      upsert: true,
      timestamps: false,
    },
  };
}
