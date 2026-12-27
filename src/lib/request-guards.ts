export type JsonBodyReadResult =
  | { success: true; data: unknown }
  | { success: false; reason: "invalid-json" | "too-large" };

/** Read JSON with an actual streamed byte cap, including chunked requests. */
export async function readJsonBody(
  request: Request,
  maximumBytes: number,
): Promise<JsonBodyReadResult> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    return { success: false, reason: "too-large" };
  }
  if (!request.body) return { success: false, reason: "invalid-json" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        return { success: false, reason: "too-large" };
      }
      chunks.push(value);
    }
  } catch {
    return { success: false, reason: "invalid-json" };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { success: true, data: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { success: false, reason: "invalid-json" };
  }
}
