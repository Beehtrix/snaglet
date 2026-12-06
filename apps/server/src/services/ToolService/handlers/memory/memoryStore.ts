import type { OwnerArg } from '@snaglet/db/ownerRef';
import { resolveMemoryOwner } from '@server/services/ToolService/ToolValidation';
import type { ToolHandler } from '@server/services/ToolService/types';
import { memoryService } from '@server/services/MemoryService';
import {
  MEMORY_KEY_GUIDANCE,
  formatMemoryBranches,
  memoryBranches,
  normalizeMemoryKey,
} from '@server/services/memoryKey';
import { asTrimmedString, normalizeWhitespace } from '@snaglet/shared/utils';

const AUTO_KEY_MAX_WORDS = 8;
const AUTO_KEY_MAX_LENGTH = 64;

function deriveMemoryKey(content: string): string {
  const normalized = normalizeWhitespace(content);
  const slug = normalized
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const limited = slug
    .split('-')
    .filter(Boolean)
    .slice(0, AUTO_KEY_MAX_WORDS)
    .join('-')
    .slice(0, AUTO_KEY_MAX_LENGTH)
    .replace(/-+$/g, '');

  if (limited) return limited;

  const fallbackSuffix = Buffer.from(normalized).toString('hex').slice(0, 12) || 'note';
  return `memory-${fallbackSuffix}`;
}

const NEIGHBOR_LIMIT = 8;

/**
 * The branches that sit beside a just-saved key, so an agent that filed a fact
 * under `user.prefs` sees `user.preferences` already exists. Best-effort.
 */
async function neighborNote(owner: OwnerArg, key: string): Promise<string> {
  try {
    const parent = key.includes('.') ? key.slice(0, key.lastIndexOf('.')) : '';
    const keys = (await memoryService.listKeyed(owner)).map((memory) => memory.key);
    const neighbors = memoryBranches(keys, parent).filter((branch) => branch.path !== key);
    if (neighbors.length === 0) return '';
    const where = parent ? `Also under '${parent}'` : 'Also at the top level';
    return ` ${where}: ${formatMemoryBranches(neighbors, NEIGHBOR_LIMIT)}.`;
  } catch {
    return '';
  }
}

const tool: ToolHandler = async (input, _settings, context) => {
  const content = typeof input.content === 'string' ? input.content : String(input.content ?? '');
  if (!content.trim()) throw new Error('content is required');
  const owner = await resolveMemoryOwner(context, 'memory (create)');

  const givenKey = asTrimmedString(input.key);
  const key = givenKey ? normalizeMemoryKey(givenKey) : deriveMemoryKey(content);
  if (!key) {
    throw new Error(`key '${givenKey}' is not usable. A key is ${MEMORY_KEY_GUIDANCE}.`);
  }

  const result = await memoryService.store({
    ...owner,
    threadId: context?.threadId,
    key,
    content,
  });

  if (result.isDuplicate) {
    return `Memory updated (near-duplicate found): '${key}' (id: ${result.id})`;
  }
  return `Memory stored: '${key}' (id: ${result.id}).${await neighborNote(owner, key)}`;
};

export default tool;
