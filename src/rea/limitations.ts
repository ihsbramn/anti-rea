/** Count Evidence `limitations` entries REA declared on one tool result. */
export function limitationsOf(result: unknown): number {
  const record = result as
    | { normalized_result?: { limitations?: unknown }; limitations?: unknown }
    | null;
  const list = record?.normalized_result?.limitations ?? record?.limitations;
  return Array.isArray(list) ? list.length : 0;
}
