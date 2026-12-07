export type CollectionAction = "delete" | "favorite" | "restore" | "purge";

type BatchRecord = { generation: { id: string }; images: { id: string }[] };

export function selectLoadedGenerations<T extends BatchRecord>(rows: T[], selected: Set<string>): T[] {
  return rows.filter((row) => selected.has(row.generation.id));
}

/** Checkpoints are scoped to one confirmed action and survive partial-failure retries. */
export async function runGenerationBatch(
  rows: BatchRecord[],
  kind: CollectionAction,
  operation: (id: string) => Promise<void>,
  checkpoint: Set<string>,
): Promise<{ succeeded: string[]; failed: Map<string, unknown> }> {
  const succeeded: string[] = [];
  const failed = new Map<string, unknown>();
  for (const row of rows) {
    try {
      const ids = kind === "favorite" ? row.images.map(image => image.id) : [row.generation.id];
      for (const id of ids) {
        if (checkpoint.has(id)) continue;
        await operation(id);
        checkpoint.add(id);
      }
      succeeded.push(row.generation.id);
    } catch (error) {
      failed.set(row.generation.id, error);
    }
  }
  return { succeeded, failed };
}
