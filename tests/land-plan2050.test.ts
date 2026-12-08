import { describe, expect, it } from 'vitest';
import {
  classifyWindow,
  hasPlan2050Tile,
  inPlan2050Bounds,
  loadPlan2050Tile,
  plan2050HasTileAt,
  lngLatToTilePixel,
  nearestClass,
  type Plan2050Layer,
  PLAN2050_LAYERS,
  plan2050ProtocolTiles,
  samplePlan2050,
} from '../src/land/plan2050';
import { PLAN2050_TILE_INDEX } from '../src/land/plan2050Index';
import type { Plan2050Class } from '../src/land/plan2050Legend';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Tiles on disk under public/plan2050/<layer>/ as sorted "z/x/y" keys (same order as tile_index.mjs). */
function tilesOnDisk(dir: string): string[] {
  const keys: number[][] = [];
  for (const z of readdirSync(dir)) {
    if (!/^\d+$/.test(z)) continue;
    for (const x of readdirSync(join(dir, z))) {
      for (const f of readdirSync(join(dir, z, x))) {
        const m = /^(\d+)\.webp$/.exec(f);
        if (m) keys.push([Number(z), Number(x), Number(m[1])]);
      }
    }
  }
  return keys.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map((k) => k.join('/'));
}

// Own small legend: the real LANDUSE/BUILDABILITY lists are filled separately (#64).
const URBAN: Plan2050Class = { id: 'urban', label: 'Đất đô thị', rgb: [230, 120, 60], group: 'urban' };
const GREEN: Plan2050Class = { id: 'green', label: 'Cây xanh', rgb: [80, 170, 70], alt: [[150, 210, 120]], group: 'green' };
const WATER: Plan2050Class = { id: 'water', label: 'Mặt nước', rgb: [90, 160, 220], group: 'water' };
const CLASSES = [URBAN, GREEN, WATER];

/** w×h RGBA image filled by a per-pixel function returning [r, g, b, a]. */
function image(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { data, width: w, height: h };
}

const layer: Plan2050Layer = { ...PLAN2050_LAYERS.landuse, bounds: [106.3, 10.3, 107.7, 11.6], errorM: 250, classes: CLASSES };

describe('tile maths (#64)', () => {
  it('finds the z12 tile and pixel of a point in District 1', () => {
    expect(lngLatToTilePixel(106.7, 10.78, 12)).toEqual({ x: 3262, y: 1924, px: 2, py: 158 });
  });

  it('works at low zoom and keeps the pixel inside the tile', () => {
    expect(lngLatToTilePixel(0.0001, 0.0001, 1)).toEqual({ x: 1, y: 0, px: 0, py: 255 });
    expect(lngLatToTilePixel(-180, 0, 0)).toMatchObject({ x: 0, px: 0 });
    const t = lngLatToTilePixel(179.99999, -85, 3, 512);
    expect(t.px).toBeLessThan(512);
    expect(t.x).toBe(7);
  });

  it('bounds check', () => {
    expect(inPlan2050Bounds(layer, 106.7, 10.78)).toBe(true);
    expect(inPlan2050Bounds(layer, 105.85, 21.03)).toBe(false); // Hà Nội
  });

  it('layers share the contract (paths, zooms)', () => {
    expect(PLAN2050_LAYERS.landuse.tiles).toBe('plan2050/landuse/{z}/{x}/{y}.webp');
    expect(PLAN2050_LAYERS.buildability.tiles).toBe('plan2050/buildability/{z}/{x}/{y}.webp');
    for (const l of Object.values(PLAN2050_LAYERS)) expect([l.minzoom, l.maxzoom]).toEqual([8, 12]);
  });
});

describe('nearestClass', () => {
  it('matches the closest colour within the threshold, including alternative colours', () => {
    expect(nearestClass([232, 118, 62], CLASSES, 28)?.cls.id).toBe('urban');
    const alt = nearestClass([148, 212, 118], CLASSES, 28);
    expect(alt?.cls.id).toBe('green');
    expect(alt!.dist).toBeCloseTo(Math.hypot(2, 2, 2), 6);
  });

  it('returns null beyond the threshold', () => {
    expect(nearestClass([255, 255, 255], CLASSES, 28)).toBeNull();
    expect(nearestClass([0, 0, 0], [], 28)).toBeNull();
  });
});

describe('classifyWindow', () => {
  it('takes the majority class in a 7×7 window', () => {
    // Left 4 columns of the window urban, right 3 green.
    const img = image(16, 16, (x) => (x <= 8 ? [230, 120, 60, 255] : [80, 170, 70, 255]));
    const r = classifyWindow(img.data, 16, 16, 8, 8, CLASSES);
    expect(r?.cls.id).toBe('urban');
    expect(r!.share).toBeCloseTo(28 / 49, 6);
  });

  it('ignores transparent pixels', () => {
    // Only 9 opaque green pixels, the rest transparent urban colour: green wins with share 1.
    const img = image(16, 16, (x, y) => (Math.abs(x - 8) <= 1 && Math.abs(y - 8) <= 1 ? [80, 170, 70, 255] : [230, 120, 60, 0]));
    expect(classifyWindow(img.data, 16, 16, 8, 8, CLASSES)).toEqual({ cls: GREEN, share: 1 });
    const empty = image(16, 16, () => [230, 120, 60, 0]);
    expect(classifyWindow(empty.data, 16, 16, 8, 8, CLASSES)).toBeNull();
  });

  it('needs enough legend-coloured pixels, so a point on text or a road gives null', () => {
    // 5 water pixels, the rest white (no class): 5/49 < 0.15.
    let k = 0;
    const img = image(7, 7, () => (k++ < 5 ? [90, 160, 220, 255] : [255, 255, 255, 255]));
    expect(classifyWindow(img.data, 7, 7, 3, 3, CLASSES)).toBeNull();
    expect(classifyWindow(img.data, 7, 7, 3, 3, CLASSES, { minMatched: 0.1 })).toEqual({ cls: WATER, share: 5 / 49 });
  });

  it('votes among matched pixels, so a built-up area crossed by roads still answers', () => {
    // 12 urban pixels, 37 dark road/label pixels: like the city centre of drawing 04.
    let k = 0;
    const img = image(7, 7, () => (k++ % 9 < 2 ? [230, 120, 60, 255] : [150, 140, 50, 255]));
    expect(classifyWindow(img.data, 7, 7, 3, 3, CLASSES)).toEqual({ cls: URBAN, share: 12 / 49 });
  });

  it('gives null on a boundary where no class has half of the matched pixels', () => {
    // 8 urban, 8 green, 6 water, 27 white.
    let k = 0;
    const img = image(7, 7, () => {
      const i = k++;
      return i < 8 ? [230, 120, 60, 255] : i < 16 ? [80, 170, 70, 255] : i < 22 ? [90, 160, 220, 255] : [255, 255, 255, 255];
    });
    expect(classifyWindow(img.data, 7, 7, 3, 3, CLASSES)).toBeNull();
  });

  it('clips the window at the image edge and honours radius', () => {
    const img = image(4, 4, () => [80, 170, 70, 255]);
    expect(classifyWindow(img.data, 4, 4, 0, 0, CLASSES)).toEqual({ cls: GREEN, share: 1 });
    expect(classifyWindow(img.data, 4, 4, 0, 0, CLASSES, { radius: 0 })).toEqual({ cls: GREEN, share: 1 });
  });
});

describe('samplePlan2050', () => {
  const urbanTile = image(256, 256, () => [230, 120, 60, 255]);

  it("returns 'outside' outside the bounds without loading anything", async () => {
    const urls: string[] = [];
    const r = await samplePlan2050(layer, 105.85, 21.03, async (u) => (urls.push(u), urbanTile), 'https://x.test/app/');
    expect(r).toBe('outside');
    expect(urls).toEqual([]);
  });

  it('returns null when the tile is missing (404)', async () => {
    expect(await samplePlan2050(layer, 106.7, 10.78, async () => null, './')).toBeNull();
  });

  it('loads the maxzoom tile under the app root and returns the class', async () => {
    const urls: string[] = [];
    const r = await samplePlan2050(layer, 106.7, 10.78, async (u) => (urls.push(u), urbanTile), 'https://x.test/app/');
    expect(urls).toEqual(['https://x.test/app/plan2050/landuse/12/3262/1924.webp']);
    expect(r).toEqual({ layer: 'landuse', title: layer.title, classId: 'urban', label: 'Đất đô thị', group: 'urban', color: '#e6783c', share: 1, errorM: 250 });
  });

  it('keeps a relative root (Node, tests) as a plain prefix', async () => {
    const urls: string[] = [];
    await samplePlan2050({ ...layer, id: 'buildability', tiles: PLAN2050_LAYERS.buildability.tiles }, 106.7, 10.78, async (u) => (urls.push(u), null), './');
    expect(urls).toEqual(['./plan2050/buildability/12/3262/1924.webp']);
  });

  it('returns null when nothing in the window matches the legend', async () => {
    const white = image(256, 256, () => [255, 255, 255, 255]);
    expect(await samplePlan2050(layer, 106.7, 10.78, async () => white, './')).toBeNull();
  });

  it("returns 'outside' on a transparent pixel (beyond the city mask), even with colour around it", async () => {
    // Point is pixel (2, 158) of tile 3262/1924: transparent there, urban everywhere else.
    const holed = image(256, 256, (x, y) => (x === 2 && y === 158 ? [0, 0, 0, 0] : [230, 120, 60, 255]));
    expect(await samplePlan2050(layer, 106.7, 10.78, async () => holed, './')).toBe('outside');
  });
});

describe('tile index and protocol (#64)', () => {
  it('lists exactly the tiles under public/plan2050 (re-run scripts/plan2050/tile_index.mjs)', () => {
    for (const id of Object.keys(PLAN2050_LAYERS)) {
      expect(PLAN2050_TILE_INDEX[id]).toBe(tilesOnDisk(`public/plan2050/${id}`).join(' '));
    }
  });

  it('knows which tiles exist', () => {
    expect(hasPlan2050Tile('landuse', 12, 3262, 1924)).toBe(true); // Quận 1
    expect(hasPlan2050Tile('landuse', 12, 3264, 1925)).toBe(false); // Nhơn Trạch, outside the city
    expect(hasPlan2050Tile('nope', 12, 3262, 1924)).toBe(false);
    expect(plan2050HasTileAt(PLAN2050_LAYERS.landuse, 106.7, 10.78)).toBe(true);
    expect(plan2050HasTileAt(PLAN2050_LAYERS.landuse, 106.92, 10.7)).toBe(false); // Nhơn Trạch
    expect(plan2050HasTileAt(PLAN2050_LAYERS.buildability, 105.85, 21.03)).toBe(false); // Hà Nội
  });

  it('builds protocol URLs per layer', () => {
    expect(plan2050ProtocolTiles(PLAN2050_LAYERS.buildability)).toBe('plan2050://buildability/{z}/{x}/{y}');
  });

  it('resolves a missing tile with an empty buffer and without a request', async () => {
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), new Response(null, { status: 404 }))) as unknown as typeof fetch;
    expect((await loadPlan2050Tile('plan2050://landuse/12/3264/1925', undefined, 'https://x.test/app/', fetchFn)).data.byteLength).toBe(0);
    expect(urls).toEqual([]);
  });

  it('fetches a present tile under the app root', async () => {
    const urls: string[] = [];
    const fetchFn = (async (u: string) => (urls.push(u), new Response(new Uint8Array([1, 2, 3])))) as unknown as typeof fetch;
    const r = await loadPlan2050Tile('plan2050://landuse/12/3262/1924', undefined, 'https://x.test/app/', fetchFn);
    expect(urls).toEqual(['https://x.test/app/plan2050/landuse/12/3262/1924.webp']);
    expect(r.data.byteLength).toBe(3);
  });

  it('rejects on an HTTP error or a malformed URL', async () => {
    const fetchFn = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    await expect(loadPlan2050Tile('plan2050://landuse/12/3262/1924', undefined, './', fetchFn)).rejects.toThrow('HTTP 500');
    await expect(loadPlan2050Tile('plan2050://other/12/1/1', undefined, './', fetchFn)).rejects.toThrow('Bad plan2050');
  });

  it("samplePlan2050 answers 'outside' for tiles that do not exist, without a request", async () => {
    const urls: string[] = [];
    // Inside the bounds rectangle, outside the city (Nhơn Trạch).
    expect(await samplePlan2050(layer, 106.92, 10.70, async (u) => (urls.push(u), null), './')).toBe('outside');
    expect(urls).toEqual([]);
  });
});
