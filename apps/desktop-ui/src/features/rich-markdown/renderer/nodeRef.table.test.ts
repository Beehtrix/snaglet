import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

import { chipHrefForNode } from '@desktop/utils/nodeChip';
import { NODE_HREF_SOURCE, PREFIXED_KINDS, idOnlyChipValue, parseNodeRef } from './nodeRef';

const CUSTOM_ID = 'table-1111111111111-aaaaaaaaa';
const BUILTIN_ID = 'table-builtin-docs';

describe('table chip hrefs', () => {
  it('parse a bare catalog id, custom or built-in, as a table chip', () => {
    expect(parseNodeRef(CUSTOM_ID)).toEqual({ kind: 'table', id: CUSTOM_ID });
    expect(parseNodeRef(BUILTIN_ID)).toEqual({ kind: 'table', id: BUILTIN_ID });
    const href = chipHrefForNode({ id: CUSTOM_ID, kind: 'table', title: 'Reading list' });
    expect(href).toBe(CUSTOM_ID);
    expect(parseNodeRef(href)).toEqual({ kind: 'table', id: CUSTOM_ID });
  });

  it('parse the `table:` scheme form too', () => {
    expect(parseNodeRef(`table:${CUSTOM_ID}`)).toEqual({ kind: 'table', id: CUSTOM_ID });
    expect(parseNodeRef(`table:${BUILTIN_ID}`)).toEqual({ kind: 'table', id: BUILTIN_ID });
  });

  it('reject a `table:` body that is not a catalog id', () => {
    expect(parseNodeRef('table:')).toBeNull();
    expect(parseNodeRef('table:reading-list')).toBeNull();
    expect(parseNodeRef('table:doc-1111111111111-aaaaaaaaa')).toBeNull();
    expect(parseNodeRef('table:table-builtin-')).toBeNull();
  });

  it('reject a `table-…` value that is not a catalog id', () => {
    // A catalog id is not a node id, so `table` is not a node kind prefix.
    expect(PREFIXED_KINDS as readonly string[]).not.toContain('table');
    expect(parseNodeRef('table-reading-list')).toBeNull();
    expect(parseNodeRef('table-builtin-')).toBeNull();
    expect(parseNodeRef('table-123-abc')).toBeNull();
  });

  it('are matched by the node-href grammar in both forms, never inside a longer token', () => {
    const re = new RegExp(`^${NODE_HREF_SOURCE}$`);
    expect(re.test(CUSTOM_ID)).toBe(true);
    expect(re.test(BUILTIN_ID)).toBe(true);
    expect(re.test(`table:${CUSTOM_ID}`)).toBe(true);
    expect(re.test(`table:${BUILTIN_ID}`)).toBe(true);
    const anywhere = new RegExp(NODE_HREF_SOURCE);
    expect(anywhere.test(`x${CUSTOM_ID}`)).toBe(false);
    expect(anywhere.test(`dir/${CUSTOM_ID}`)).toBe(false);
    expect(anywhere.test(`${CUSTOM_ID}aaaaaaaaaaaa`)).toBe(false);
  });
});

describe('id-only table chip values', () => {
  it('store the bare catalog id for either chip form', () => {
    expect(idOnlyChipValue(CUSTOM_ID)).toBe(CUSTOM_ID);
    expect(idOnlyChipValue(`table:${CUSTOM_ID}`)).toBe(CUSTOM_ID);
    expect(idOnlyChipValue(`table:${BUILTIN_ID}`)).toBe(BUILTIN_ID);
  });

  it('leave every other chip href as is', () => {
    const docId = 'doc-1111111111111-aaaaaaaaa';
    expect(idOnlyChipValue(docId)).toBe(docId);
    expect(idOnlyChipValue('model:provider/model')).toBe('model:provider/model');
    expect(idOnlyChipValue('table:not-a-table')).toBe('table:not-a-table');
  });
});
