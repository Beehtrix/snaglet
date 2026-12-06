export const MEMORY_KEY_MAX_CHARS = 80;

/** Agent-facing wording, shared by the memory tool and the extraction prompt. */
export const MEMORY_KEY_GUIDANCE =
  'a dot-separated path from general to specific, lowercase, kebab-case inside a segment ' +
  '(e.g. "user.preferences", "user.preferences.reply-tone", "tools.shell.timeout-errors"). ' +
  'Use as many levels as the fact needs and reuse the leading segments of related memories; ' +
  'a single kebab-case key is fine for a one-off fact';

/** Kebab-case segments joined by dots; null when nothing usable survives. */
export function normalizeMemoryKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const segments = raw
    .toLowerCase()
    .split('.')
    .map((segment) =>
      segment
        .replace(/[\s_]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '')
    )
    .filter(Boolean);
  const key = segments
    .join('.')
    .slice(0, MEMORY_KEY_MAX_CHARS)
    .replace(/[.-]+$/, '');
  return key.length > 0 ? key : null;
}

export interface MemoryBranch {
  path: string;
  /** Memories stored at this path or anywhere under it. */
  count: number;
}

export function busiestFirst(a: MemoryBranch, b: MemoryBranch): number {
  return b.count - a.count || a.path.localeCompare(b.path);
}

/** The branches one level under `parent` (the top level when it is empty), busiest first. */
export function memoryBranches(keys: readonly string[], parent = ''): MemoryBranch[] {
  const prefix = parent ? `${parent}.` : '';
  const counts = new Map<string, number>();
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const segment = key.slice(prefix.length).split('.')[0];
    if (!segment) continue;
    const path = prefix + segment;
    counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return [...counts.entries()].map(([path, count]) => ({ path, count })).sort(busiestFirst);
}

/** `user.preferences (5), user.interests (2)`, capped at `limit` branches. */
export function formatMemoryBranches(branches: readonly MemoryBranch[], limit: number): string {
  const shown = branches.slice(0, limit).map((branch) => `${branch.path} (${branch.count})`);
  const more = branches.length - shown.length;
  return more > 0 ? `${shown.join(', ')}, and ${more} more` : shown.join(', ');
}
