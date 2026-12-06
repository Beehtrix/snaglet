import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { nodeToChipMarkdown } from './nodeChip';
import { isTauriEnv } from './tauriEnv';

// Reserved non-absolute file: payload. Neither a filesystem path nor a server node.
const PREFIX = 'selected/';
export function selectedId(path: string) {
  return path.startsWith(PREFIX) ? path.slice(PREFIX.length) : null;
}
type Selection = { id: string; name: string };
export type MessageFileScope = { chipKey: string; expectedPath: string };
/** Chip key for a file chip in an editor, which has no message to be keyed by. */
export const EDITOR_CHIP_KEY = 'editor';
export const approveMessageFile = (scope: MessageFileScope) =>
  invoke<Selection>('approve_one_off_file', scope);
export async function pickFileChip() {
  if (!isTauriEnv()) throw new Error('Open the desktop app to choose a file.');
  const file = await invoke<Selection | null>('pick_one_off_file');
  return file ? nodeToChipMarkdown({ kind: 'file', id: PREFIX + file.id, title: file.name }) : null;
}
/** Input is already decoded by the chip parser. Never treat a grant ID as a path. */
export function fileChipPath(path: string): string | Promise<string> {
  const id = selectedId(path);
  return id === null ? path : invoke<string>('one_off_file_path', { id });
}
export async function selectedPreview(id: string, scope?: MessageFileScope) {
  if (!isTauriEnv()) throw new Error('Open this link in the desktop app where you chose the file.');
  const { path, name, sizeBytes, content, reason } = await invoke<{
    path: string;
    name: string;
    sizeBytes: number;
    content: string | null;
    reason: 'binary' | 'too_large' | null;
  }>('read_one_off_file', { id, ...scope });
  return {
    id: PREFIX + id,
    relativePath: name,
    absolutePath: path,
    sizeBytes,
    content,
    reason: reason ?? undefined,
    previewable: content !== null,
  };
}
export async function selectedRaw(
  id: string,
  signal: AbortSignal,
  mime: string,
  scope?: MessageFileScope
) {
  signal.throwIfAborted();
  try {
    const bytes = await invoke<ArrayBuffer>('read_one_off_raw', { id, ...scope });
    signal.throwIfAborted();
    return new Response(bytes, { headers: { 'Content-Type': mime } });
  } catch (e) {
    if (e === 'too_large') return new Response(null, { status: 413 });
    throw e;
  }
}
/** Where the shell streams a selected audio or video file from, a byte range at a time. */
export function selectedMediaUrl(id: string, mime: string, scope?: MessageFileScope) {
  const query = new URLSearchParams({ type: mime });
  if (scope) {
    query.set('chip', scope.chipKey);
    query.set('path', scope.expectedPath);
  }
  return `${convertFileSrc(id, 'snaglet-media')}?${query.toString()}`;
}
