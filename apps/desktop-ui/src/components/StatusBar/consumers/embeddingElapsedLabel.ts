export function embeddingElapsedLabel(startedAt: string | null, now = Date.now()): string {
  if (!startedAt) return '0s';
  const elapsedSeconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  if (!Number.isFinite(elapsedSeconds)) return '0s';
  if (elapsedSeconds < 60) return `${elapsedSeconds}s`;
  const minutes = Math.floor(elapsedSeconds / 60);
  return `${minutes}m ${String(elapsedSeconds % 60).padStart(2, '0')}s`;
}
