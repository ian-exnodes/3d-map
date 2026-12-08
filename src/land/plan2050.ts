/**
 * "QH 2050" layer (#64): two drawings of the HCMC master plan 2025–2050 (land use, drawing 15;
 * buildability, drawing 04), georeferenced offline by scripts/plan2050 and cut into XYZ WebP
 * tiles under <APP_ROOT>/plan2050/<layer>/{z}/{x}/{y}.webp. Tiles with nothing drawn are absent;
 * the ones present are listed in plan2050Index.ts so missing ones are never requested. The drawings have no vector data, so the class at a point is read back from the tile
 * pixels and matched against the legend colours.
 *
 * Pure functions except `loadTilePixels`, which needs a browser (fetch + createImageBitmap) and
 * is only called on demand.
 */
import { APP_ROOT } from '../config';
import { PLAN2050_TILE_INDEX } from './plan2050Index';
import { BUILDABILITY_CLASSES, LANDUSE_CLASSES, type Plan2050Class } from './plan2050Legend';

export type Plan2050LayerId = 'landuse' | 'buildability';

export interface Plan2050Layer {
  id: Plan2050LayerId;
  /** Short Vietnamese title for the layer picker. */
  title: string;
  /** Drawing number and name as published. */
  drawing: string;
  /** Tile template relative to APP_ROOT, with {z}/{x}/{y}. */
  tiles: string;
  minzoom: number;
  maxzoom: number;
  /** west, south, east, north (degrees). */
  bounds: [number, number, number, number];
  /** Estimated georeferencing error, metres. */
  errorM: number;
  classes: Plan2050Class[];
}

// Bounds = extent of the z12 tiles printed by scripts/plan2050/build_tiles.py.
// errorM = leave-one-out RMS of the control-point fit (gcp-15: poly2, 32 points; gcp-04: affine, 16 points).

export const PLAN2050_LAYERS: Record<Plan2050LayerId, Plan2050Layer> = {
  landuse: {
    id: 'landuse',
    title: 'Sử dụng đất 2050',
    drawing: 'Bản vẽ 15 – Định hướng sử dụng đất toàn thành phố',
    tiles: 'plan2050/landuse/{z}/{x}/{y}.webp',
    minzoom: 8,
    maxzoom: 12,
    bounds: [106.2598, 10.2284, 107.8418, 11.5231],
    errorM: 180,
    classes: LANDUSE_CLASSES,
  },
  buildability: {
    id: 'buildability',
    title: 'Đánh giá đất xây dựng',
    drawing: 'Bản vẽ 04 – Đánh giá tổng hợp về đất xây dựng',
    tiles: 'plan2050/buildability/{z}/{x}/{y}.webp',
    minzoom: 8,
    maxzoom: 12,
    bounds: [106.2598, 10.3149, 107.666, 11.5231],
    errorM: 60,
    classes: BUILDABILITY_CLASSES,
  },
};

export const PLAN2050_SOURCE = {
  name: 'UBND TP.HCM – Quy hoạch tổng thể TP.HCM thời kỳ 2025–2050, tầm nhìn 100 năm (tư vấn VIUP, BCG, Nikken)',
  url: 'https://github.com/danny-exnodes/3d-map/issues/64',
};

export const PLAN2050_DISCLAIMER =
  'Bản vẽ quy hoạch tổng thể TP.HCM 2025–2050 đang được rà soát hoàn thiện; ảnh bản vẽ được ghim lên bản đồ nên có thể lệch khoảng vài trăm mét. Chỉ dùng để xem định hướng của cả vùng, không dùng cho từng thửa; tra quy hoạch theo thửa tại cổng thông tin quy hoạch của Sở Quy hoạch - Kiến trúc.';

/** Joins a path to the app root; APP_ROOT is './' in Node (tests, tools), which `new URL` rejects. */
export function rootUrl(path: string, root = APP_ROOT): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(root) ? new URL(path, root).href : root + path;
}

const tileSets = new Map<string, Set<string>>();

/** Whether the tile exists under public/plan2050/<layer>/ (see scripts/plan2050/tile_index.mjs). */
export function hasPlan2050Tile(layerId: string, z: number, x: number, y: number): boolean {
  let set = tileSets.get(layerId);
  if (!set) tileSets.set(layerId, (set = new Set((PLAN2050_TILE_INDEX[layerId] ?? '').split(' ').filter(Boolean))));
  return set.has(`${z}/${x}/${y}`);
}

/** MapLibre protocol for the overlay: `plan2050://<layer>/{z}/{x}/{y}`, see `loadPlan2050Tile`. */
export const PLAN2050_PROTOCOL = 'plan2050';
export const plan2050ProtocolTiles = (layer: Plan2050Layer) => `${PLAN2050_PROTOCOL}://${layer.id}/{z}/{x}/{y}`;

/**
 * Loads one overlay tile for MapLibre's addProtocol. A tile that is not in the index resolves
 * with an empty buffer, which MapLibre draws as transparent, instead of a request that would 404.
 */
export async function loadPlan2050Tile(
  url: string,
  signal?: AbortSignal,
  root = APP_ROOT,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<{ data: ArrayBuffer }> {
  const m = /^plan2050:\/\/([a-z]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
  const layer = m && (PLAN2050_LAYERS as Record<string, Plan2050Layer | undefined>)[m[1]];
  if (!m || !layer) throw new Error(`Bad plan2050 tile URL: ${url}`);
  const [z, x, y] = [Number(m[2]), Number(m[3]), Number(m[4])];
  if (!hasPlan2050Tile(layer.id, z, x, y)) return { data: new ArrayBuffer(0) };
  const href = rootUrl(layer.tiles.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), root);
  const res = await fetchFn(href, { signal });
  if (!res.ok) throw new Error(`plan2050 tile ${z}/${x}/${y}: HTTP ${res.status}`);
  return { data: await res.arrayBuffer() };
}

export function inPlan2050Bounds(layer: Plan2050Layer, lng: number, lat: number): boolean {
  const [w, s, e, n] = layer.bounds;
  return lng >= w && lng <= e && lat >= s && lat <= n;
}

/** True when the layer has a maxzoom tile at the point (no request; the pixel may still be outside the mask). */
export function plan2050HasTileAt(layer: Plan2050Layer, lng: number, lat: number): boolean {
  if (!inPlan2050Bounds(layer, lng, lat)) return false;
  const t = lngLatToTilePixel(lng, lat, layer.maxzoom);
  return hasPlan2050Tile(layer.id, layer.maxzoom, t.x, t.y);
}

/** Web Mercator XYZ tile containing a point, and the integer pixel inside that tile. */
export function lngLatToTilePixel(lng: number, lat: number, z: number, tileSize = 256): { x: number; y: number; px: number; py: number } {
  const n = 2 ** z;
  const phi = (lat * Math.PI) / 180;
  const fx = ((lng + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * n;
  const x = Math.min(n - 1, Math.max(0, Math.floor(fx)));
  const y = Math.min(n - 1, Math.max(0, Math.floor(fy)));
  const px = Math.min(tileSize - 1, Math.max(0, Math.floor((fx - x) * tileSize)));
  const py = Math.min(tileSize - 1, Math.max(0, Math.floor((fy - y) * tileSize)));
  return { x, y, px, py };
}

type Rgb = readonly [number, number, number];

/** Legend class closest to a colour (Euclidean RGB over the main and alternative colours), within maxDist. */
export function nearestClass(rgb: Rgb, classes: readonly Plan2050Class[], maxDist: number): { cls: Plan2050Class; dist: number } | null {
  let best: { cls: Plan2050Class; dist: number } | null = null;
  for (const cls of classes) {
    for (const c of [cls.rgb, ...(cls.alt ?? [])]) {
      const d = Math.hypot(rgb[0] - c[0], rgb[1] - c[1], rgb[2] - c[2]);
      if (d <= maxDist && (!best || d < best.dist)) best = { cls, dist: d };
    }
  }
  return best;
}

export interface ClassifyOptions {
  /** Half size of the window: 3 → 7×7 px. */
  radius?: number;
  /** Largest RGB distance to a legend colour that still counts as that class. */
  maxDist?: number;
  /** Smallest share of opaque pixels that must match some legend colour (else the point is on text or a road). */
  minMatched?: number;
  /** Smallest share of the matched pixels the winning class needs (else the point is on a class boundary). */
  minWin?: number;
}

/**
 * Majority vote of legend classes in a window around (cx, cy) of an RGBA image. Transparent
 * pixels (alpha < 128, outside the drawing) are skipped. Dense built-up areas of the drawings
 * are crossed by roads and labels, so the vote is among the pixels that match a legend colour:
 * at least `minMatched` of the opaque pixels must match, and the winner needs `minWin` of
 * those. A point on a label, in an unlisted colour or on a class boundary answers null.
 * `share` is the winner's share of all opaque pixels in the window.
 */
export function classifyWindow(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  classes: readonly Plan2050Class[],
  opts: ClassifyOptions = {},
): { cls: Plan2050Class; share: number } | null {
  const r = opts.radius ?? 3;
  const maxDist = opts.maxDist ?? 28;
  const minMatched = opts.minMatched ?? 0.15;
  const minWin = opts.minWin ?? 0.5;
  const votes = new Map<Plan2050Class, number>();
  let counted = 0;
  let matched = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x++) {
      const i = (y * width + x) * 4;
      if (rgba[i + 3] < 128) continue;
      counted++;
      const m = nearestClass([rgba[i], rgba[i + 1], rgba[i + 2]], classes, maxDist);
      if (m) votes.set(m.cls, (votes.get(m.cls) ?? 0) + 1), matched++;
    }
  }
  if (!counted || matched < minMatched * counted) return null;
  let best: { cls: Plan2050Class; n: number } | null = null;
  for (const [cls, n] of votes) if (!best || n > best.n) best = { cls, n };
  return best && best.n >= minWin * matched ? { cls: best.cls, share: best.n / counted } : null;
}

export interface Plan2050Sample {
  layer: Plan2050LayerId;
  title: string;
  classId: string;
  label: string;
  group: string;
  /** '#rrggbb' legend colour. */
  color: string;
  /** Share of the window's opaque pixels with this class, 0–1. */
  share: number;
  errorM: number;
}

export type PixelLoader = (url: string) => Promise<{ data: Uint8ClampedArray; width: number; height: number } | null>;

const hex = (c: Rgb) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/**
 * Class of a layer at a point, read from its maxzoom tile.
 * 'outside' when the drawing does not cover the point: outside the bounds, no tile there (not
 * requested), or a transparent pixel (beyond the city mask). null when the tile failed or the
 * colour is unclear.
 */
export async function samplePlan2050(layer: Plan2050Layer, lng: number, lat: number, loadPixels: PixelLoader, root = APP_ROOT): Promise<Plan2050Sample | 'outside' | null> {
  if (!inPlan2050Bounds(layer, lng, lat)) return 'outside';
  const z = layer.maxzoom;
  const t = lngLatToTilePixel(lng, lat, z);
  if (!hasPlan2050Tile(layer.id, z, t.x, t.y)) return 'outside';
  const url = rootUrl(layer.tiles.replace('{z}', String(z)).replace('{x}', String(t.x)).replace('{y}', String(t.y)), root);
  const img = await loadPixels(url);
  if (!img) return null;
  // Tiles are 256 px, but scale in case a loader returns another size.
  const cx = Math.min(img.width - 1, Math.floor((t.px * img.width) / 256));
  const cy = Math.min(img.height - 1, Math.floor((t.py * img.height) / 256));
  if (img.data[(cy * img.width + cx) * 4 + 3] < 128) return 'outside';
  const hit = classifyWindow(img.data, img.width, img.height, cx, cy, layer.classes);
  if (!hit) return null;
  return {
    layer: layer.id,
    title: layer.title,
    classId: hit.cls.id,
    label: hit.cls.label,
    group: hit.cls.group,
    color: hex(hit.cls.rgb),
    share: hit.share,
    errorM: layer.errorM,
  };
}

/** Browser loader: fetches a tile and decodes it to RGBA; null on 404 or any error. */
export const loadTilePixels: PixelLoader = async (url) => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const { width, height } = bmp;
    let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (typeof OffscreenCanvas !== 'undefined') ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    else {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      ctx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx) return (bmp.close(), null);
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const d = ctx.getImageData(0, 0, width, height);
    return { data: d.data, width, height };
  } catch {
    return null;
  }
};
