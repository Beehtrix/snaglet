import { resolveMemoryOwner } from '@server/services/ToolService/ToolValidation';
import type { ToolHandler } from '@server/services/ToolService/types';
import { memoryService } from '@server/services/MemoryService';
import { memoryBranches, normalizeMemoryKey } from '@server/services/memoryKey';
import { asTrimmedString } from '@snaglet/shared/utils';

const MAX_LINES = 40;
const CONTENT_PREVIEW_CHARS = 200;

function preview(content: string): string {
  const line = content.replace(/\s+/g, ' ').trim();
  return line.length > CONTENT_PREVIEW_CHARS ? `${line.slice(0, CONTENT_PREVIEW_CHARS)}…` : line;
}

/** memory(op: browse): walk the owner's key tree one level at a time. */
const tool: ToolHandler = async (input, _settings, context) => {
  const givenPath = asTrimmedString(input.path);
  const path = givenPath ? normalizeMemoryKey(givenPath) : '';
  if (path === null) throw new Error(`path '${givenPath}' is not a memory key path.`);
  const owner = await resolveMemoryOwner(context, 'memory (browse)');

  const memories = await memoryService.listKeyed(owner);
  const keys = memories.map((memory) => memory.key);
  const byKey = new Map(memories.map((memory) => [memory.key, memory]));
  const here = path ? byKey.get(path) : undefined;
  const children = memoryBranches(keys, path);

  if (!here && children.length === 0) {
    if (!path) return 'No keyed memories yet.';
    const top = memoryBranches(keys).map((branch) => branch.path);
    return `Nothing under '${path}'.${top.length ? ` Top level: ${top.join(', ')}.` : ''}`;
  }

  const lines: string[] = [];
  if (here) lines.push(`[${here.key}] ${preview(here.content)}`);
  for (const child of children) {
    // A child holding exactly its own memory is shown as that memory; anything
    // with more under it is a branch to browse into.
    const only = child.count === 1 ? byKey.get(child.path) : undefined;
    lines.push(
      only ? `[${only.key}] ${preview(only.content)}` : `${child.path}  (${child.count} memories)`
    );
  }
  const shown = lines.slice(0, MAX_LINES);
  const rest = lines.length - shown.length;
  const title = path ? `Under '${path}':` : 'Top level:';
  return [title, ...shown, ...(rest > 0 ? [`…and ${rest} more.`] : [])].join('\n');
};

export default tool;
