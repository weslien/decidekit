export const DATASET_LIMITS = Object.freeze({ maxBytes: 5_000_000, maxRows: 10_000, maxColumns: 64, maxDatasets: 32 });

export function sanitizedURLLabel(value) {
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

export async function fetchCSV(value, maxBytes = DATASET_LIMITS.maxBytes, timeoutMS = 20_000) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Custom CSV URLs must use http or https');
  if (url.username || url.password) throw new Error('Do not put credentials in a CSV URL');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMS);
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      headers: { Accept: 'text/csv, text/plain;q=0.9' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`CSV URL returned HTTP ${response.status}`);
    const declared = Number(response.headers.get('Content-Length') || 0);
    if (declared > maxBytes) throw new Error(`CSV exceeds the ${maxBytes}-byte limit`);
    let bytes;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        total += chunk.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`CSV exceeds the ${maxBytes}-byte limit`);
        }
        chunks.push(chunk);
      }
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    } else {
      bytes = new TextEncoder().encode(await response.text());
      if (bytes.byteLength > maxBytes) throw new Error(`CSV exceeds the ${maxBytes}-byte limit`);
    }
    return { csv: new TextDecoder().decode(bytes), bytes: bytes.byteLength, originLabel: sanitizedURLLabel(response.url || url) };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`CSV URL timed out after ${timeoutMS / 1000}s`);
    if (error instanceof TypeError) throw new Error(`Unable to fetch CSV URL; check CORS, network, and HTTPS mixed-content rules (${error.message})`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
