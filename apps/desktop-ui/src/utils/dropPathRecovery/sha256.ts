// Hash a dropped `File` so the Tauri shell can match it against a candidate
// found on disk (see `resolveDroppedFilePath.ts` for why: the browser's File
// API never carries a real filesystem path, by design).

/** Bytes hashed from each end of a file. Must match `SAMPLE_BYTES` in `drop_path_recovery.rs`. */
const SAMPLE_BYTES = 1024 * 1024;

/**
 * Lowercase hex sha256 of the whole file when it is at most two samples long,
 * else of its first and last `SAMPLE_BYTES`, so a large video is never read in full.
 */
export async function computeSha256Hex(file: File | Blob): Promise<string> {
  const sample =
    file.size <= SAMPLE_BYTES * 2
      ? file
      : new Blob([file.slice(0, SAMPLE_BYTES), file.slice(file.size - SAMPLE_BYTES)]);
  const digest = await crypto.subtle.digest('SHA-256', await sample.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
