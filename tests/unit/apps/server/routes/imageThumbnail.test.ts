/**
 * GET /api/images/:id/thumbnail: downscales raster images lazily via sharp to
 * chat-sized WebP thumbnails with immutable cache headers, caches bounded
 * results, serves SVG and unresizable inputs safely as-is, and keeps
 * GET /api/images/:id/content unchanged for full-resolution previews.
 */

import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const findImageById = jest.fn<(id: string) => Promise<unknown>>();
const loggerWarn = jest.fn();

const mockSharp = { calls: 0, shouldFail: false };
jest.mock('sharp', () => {
  const real = jest.requireActual<(input?: unknown, options?: unknown) => unknown>('sharp');
  return (input?: unknown, options?: unknown) => {
    mockSharp.calls += 1;
    if (mockSharp.shouldFail) {
      throw new Error('decode failed');
    }
    return real(input, options);
  };
});

jest.mock('@snaglet/db/tables/images', () => ({
  Images: {
    findImageById: (id: string) => findImageById(id),
    listImages: jest.fn(),
    findMetaById: jest.fn(),
    createImage: jest.fn(),
    rename: jest.fn(),
    moveTo: jest.fn(),
    updateMetadata: jest.fn(),
  },
}));
jest.mock('@snaglet/db/tables/threads', () => ({ Threads: { findById: jest.fn() } }));
jest.mock('@server/realtime/surfaces/tree', () => ({
  emitTreeNodeCreated: jest.fn(),
  emitTreeNodeUpdated: jest.fn(),
  snapshotFromImage: jest.fn(),
}));
jest.mock('@server/realtime/actorContext', () => ({ getCurrentActor: () => null }));
jest.mock('@server/config/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: (...args: unknown[]) => loggerWarn(...args),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

import sharp from 'sharp';
import imagesRouter from '@server/domains/images/images.routes';
import { errorHandler } from '@server/middleware';

function app() {
  const instance = express();
  instance.use('/api/images', imagesRouter);
  instance.use(errorHandler);
  return instance;
}

function makeRow(over: Record<string, unknown> = {}) {
  return {
    id: 'image-1111111111111-aaaaaaaaa',
    containerId: null,
    name: 'sample.png',
    description: null,
    tags: [],
    mimeType: 'image/png',
    data: Buffer.alloc(0),
    storageKey: null,
    sizeBytes: 0,
    sortOrder: 0,
    createdAt: '2026-08-04T00:00:00.000Z',
    updatedAt: '2026-08-04T00:00:00.000Z',
    ...over,
  };
}

describe('GET /api/images/:id/thumbnail', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSharp.calls = 0;
    mockSharp.shouldFail = false;
  });

  it('returns 404 when the image does not exist', async () => {
    findImageById.mockResolvedValue(null);

    const res = await request(app()).get('/api/images/image-missing/thumbnail');

    expect(res.status).toBe(404);
    expect(mockSharp.calls).toBe(0);
  });

  it('resizes large raster images down to max 800px WebP with immutable cache headers', async () => {
    const largePng = await sharp({
      create: {
        width: 2400,
        height: 1200,
        channels: 4,
        background: { r: 30, g: 90, b: 150, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();

    findImageById.mockResolvedValue(
      makeRow({
        id: 'image-1111111111111-largepng1',
        mimeType: 'image/png',
        data: largePng,
        sizeBytes: largePng.length,
      })
    );

    const res = await request(app()).get('/api/images/image-1111111111111-largepng1/thumbnail');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');

    const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body);
    const meta = await sharp(body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(400);
    expect(meta.hasAlpha).toBe(true);
  });

  it('does not enlarge small raster images', async () => {
    const smallJpeg = await sharp({
      create: { width: 240, height: 120, channels: 3, background: '#336699' },
    })
      .jpeg()
      .toBuffer();

    findImageById.mockResolvedValue(
      makeRow({
        id: 'image-1111111111111-smalljpg1',
        mimeType: 'image/jpeg',
        data: smallJpeg,
        sizeBytes: smallJpeg.length,
      })
    );

    const res = await request(app()).get('/api/images/image-1111111111111-smalljpg1/thumbnail');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body);
    const meta = await sharp(body).metadata();
    expect(meta.width).toBe(240);
    expect(meta.height).toBe(120);
  });

  it('caches generated thumbnails by image id, updatedAt, and byte length', async () => {
    const wide = await sharp({
      create: { width: 1600, height: 800, channels: 3, background: '#224466' },
    })
      .png()
      .toBuffer();
    mockSharp.calls = 0;

    const row = makeRow({
      id: 'image-1111111111111-cached001',
      mimeType: 'image/png',
      data: wide,
      sizeBytes: wide.length,
    });
    findImageById.mockResolvedValue(row);

    const first = await request(app()).get('/api/images/image-1111111111111-cached001/thumbnail');
    expect(first.status).toBe(200);
    expect(mockSharp.calls).toBe(1);

    mockSharp.calls = 0;
    const second = await request(app()).get('/api/images/image-1111111111111-cached001/thumbnail');
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(mockSharp.calls).toBe(0);

    // Updating updatedAt invalidates the cached thumbnail.
    findImageById.mockResolvedValue({
      ...row,
      updatedAt: '2026-08-05T00:00:00.000Z',
    });
    const refreshed = await request(app()).get(
      '/api/images/image-1111111111111-cached001/thumbnail'
    );
    expect(refreshed.status).toBe(200);
    expect(mockSharp.calls).toBe(1);
  });

  it('serves image/svg+xml safely as-is without invoking sharp', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'
    );
    findImageById.mockResolvedValue(
      makeRow({
        id: 'image-1111111111111-svgfile01',
        mimeType: 'image/svg+xml',
        data: svg,
        sizeBytes: svg.length,
      })
    );

    const res = await request(app()).get('/api/images/image-1111111111111-svgfile01/thumbnail');

    expect(res.status).toBe(200);
    expect(mockSharp.calls).toBe(0);
    expect(res.headers['content-type']).toContain('image/svg+xml');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain('sandbox');
    const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.text ?? '', 'utf8');
    expect(body).toEqual(svg);
  });

  it('falls back safely to the original payload when sharp fails to resize', async () => {
    const raw = Buffer.from('not-a-valid-png');
    mockSharp.shouldFail = true;
    findImageById.mockResolvedValue(
      makeRow({
        id: 'image-1111111111111-corrupt01',
        mimeType: 'image/png',
        data: raw,
        sizeBytes: raw.length,
      })
    );

    const res = await request(app()).get('/api/images/image-1111111111111-corrupt01/thumbnail');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.body).toEqual(raw);
    expect(loggerWarn).toHaveBeenCalled();
  });

  it('keeps GET /api/images/:id/content returning full-resolution bytes unchanged', async () => {
    const fullRes = await sharp({
      create: { width: 1600, height: 1000, channels: 3, background: '#aa5500' },
    })
      .png()
      .toBuffer();
    mockSharp.calls = 0;

    findImageById.mockResolvedValue(
      makeRow({
        id: 'image-1111111111111-fullres01',
        mimeType: 'image/png',
        data: fullRes,
        sizeBytes: fullRes.length,
      })
    );

    const res = await request(app()).get('/api/images/image-1111111111111-fullres01/content');

    expect(res.status).toBe(200);
    expect(mockSharp.calls).toBe(0);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.body).toEqual(fullRes);
  });
});
