#!/usr/bin/env python3
"""Cut a georeferenced HCMC master-plan drawing into XYZ WebP tiles (#64).

Run once, offline; the tiles are committed under public/plan2050/<layer>/.
Needs Pillow + numpy (not part of package.json):

  python3 -m venv /tmp/p2050 && /tmp/p2050/bin/pip install pillow numpy
  /tmp/p2050/bin/python scripts/plan2050/build_tiles.py \
      --image "15_DH-SDD_TTP.jpg" --gcp scripts/plan2050/gcp-15.json \
      --boundary scripts/plan2050/boundary.geojson --out public/plan2050/landuse

The control-point file holds the metric->pixel fit (see its "metric" field):
x, y in km on a local plane around (106.7E, 10.8N); px, py = sum(coef * term).
Tiles are masked to the drawing area (minus legend/title/inset boxes) and to the
city boundary buffered by --buffer-m, south of --min-lat is dropped (open sea).
z<zmax tiles are box-filtered (premultiplied alpha) from the level above.
"""
import argparse
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
TILE = 256
COS0 = math.cos(math.radians(10.8))


def terms(names, x, y):
    table = {'1': np.ones_like(x), 'x': x, 'y': y, 'x^2': x * x, 'x*y': x * y, 'y^2': y * y}
    return [table[n] for n in names]


def lnglat_to_px(fit, lng, lat):
    x = (lng - 106.7) * COS0 * 111.320
    y = (lat - 10.8) * 110.574
    t = terms(fit['terms'], x, y)
    m = fit['metric_to_pixel']
    return sum(c * v for c, v in zip(m['px'], t)), sum(c * v for c, v in zip(m['py'], t))


def world_px(lng, lat, z):
    n = TILE * 2 ** z
    s = math.sin(math.radians(lat))
    return (lng + 180) / 360 * n, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def world_to_lnglat(wx, wy, z):
    n = TILE * 2 ** z
    lng = wx / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * wy / n))))
    return lng, lat


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--image', required=True)
    ap.add_argument('--gcp', required=True)
    ap.add_argument('--boundary', required=True, help='GeoJSON Polygon/MultiPolygon (lng, lat)')
    ap.add_argument('--out', required=True)
    ap.add_argument('--zmin', type=int, default=8)
    ap.add_argument('--zmax', type=int, default=12)
    ap.add_argument('--quality', type=int, default=72)
    ap.add_argument('--buffer-m', type=float, default=300)
    ap.add_argument('--min-lat', type=float, default=10.25)
    a = ap.parse_args()

    gcp = json.load(open(a.gcp))
    fit = gcp['fit']
    img = Image.open(a.image).convert('RGB')
    W, H = img.size
    src = np.asarray(img)
    print(f'image {W}x{H}, fit {fit["type"]}, rms {gcp["rms_m"]:.0f} m', file=sys.stderr)

    valid = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(valid)
    d.polygon([tuple(p) for p in gcp['content_px']], fill=255)
    for ex in gcp['exclude_px']:
        d.polygon([tuple(p) for p in ex['polygon']], fill=0)
    valid = np.asarray(valid) > 0

    geo = json.load(open(a.boundary))
    geo = geo.get('geometry', geo)
    polys = geo['coordinates'] if geo['type'] == 'MultiPolygon' else [geo['coordinates']]
    rings = [ring for poly in polys for ring in poly]
    lons = [c[0] for r in rings for c in r]
    lats = [c[1] for r in rings for c in r]
    bbox = (min(lons), max(a.min_lat, min(lats)), max(lons), max(lats))

    z = a.zmax
    m_per_px = 40075016.686 * COS0 / (TILE * 2 ** z)
    buf_px = max(1, round(a.buffer_m / m_per_px))
    x0, y1 = world_px(bbox[0], bbox[1], z)
    x1, y0 = world_px(bbox[2], bbox[3], z)
    _, ymin_lat = world_px(0, a.min_lat, z)
    tiles = {}
    for ty in range(int(y0 // TILE), int(y1 // TILE) + 1):
        for tx in range(int(x0 // TILE), int(x1 // TILE) + 1):
            # Boundary mask (polygon + outline buffer) in tile pixels.
            mask = Image.new('L', (TILE, TILE), 0)
            md = ImageDraw.Draw(mask)
            for poly in polys:
                for k, ring in enumerate(poly):
                    pts = [world_px(lng, lat, z) for lng, lat in ring]
                    pts = [(px - tx * TILE, py - ty * TILE) for px, py in pts]
                    md.polygon(pts, fill=255 if k == 0 else 0)
                    md.line(pts + [pts[0]], fill=255, width=2 * buf_px)
            mask = np.asarray(mask) > 0
            if not mask.any():
                continue
            gx, gy = np.meshgrid(np.arange(TILE) + 0.5 + tx * TILE, np.arange(TILE) + 0.5 + ty * TILE)
            mask &= gy <= ymin_lat
            lng, lat = world_to_lnglat(gx, gy, z)
            px, py = lnglat_to_px(fit, lng, lat)
            ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
            ok = mask & (ix >= 0) & (iy >= 0) & (ix < W) & (iy < H)
            ok[ok] &= valid[iy[ok], ix[ok]]
            if not ok.any():
                continue
            rgba = np.zeros((TILE, TILE, 4), np.uint8)
            rgba[ok, :3] = src[iy[ok], ix[ok]]
            rgba[ok, 3] = 255
            tiles[(tx, ty)] = rgba

    total = 0
    count = 0
    lo = [math.inf, math.inf, -math.inf, -math.inf]
    for zz in range(a.zmax, a.zmin - 1, -1):
        if zz < a.zmax:
            parents = {}
            for (tx, ty), arr in tiles.items():
                parents.setdefault((tx // 2, ty // 2), []).append((tx % 2, ty % 2, arr))
            tiles = {}
            for key, kids in parents.items():
                big = np.zeros((2 * TILE, 2 * TILE, 4), np.uint8)
                for cx, cy, arr in kids:
                    big[cy * TILE:(cy + 1) * TILE, cx * TILE:(cx + 1) * TILE] = arr
                im = Image.fromarray(big).convert('RGBa').reduce(2).convert('RGBA')
                tiles[key] = np.asarray(im)
        for (tx, ty), arr in tiles.items():
            if not arr[..., 3].any():
                continue
            path = os.path.join(a.out, str(zz), str(tx))
            os.makedirs(path, exist_ok=True)
            fn = os.path.join(path, f'{ty}.webp')
            Image.fromarray(arr).save(fn, 'WEBP', quality=a.quality, method=6)
            total += os.path.getsize(fn)
            count += 1
            if zz == a.zmax:
                w, n = world_to_lnglat(tx * TILE, ty * TILE, zz)
                e, s = world_to_lnglat((tx + 1) * TILE, (ty + 1) * TILE, zz)
                lo = [min(lo[0], w), min(lo[1], s), max(lo[2], e), max(lo[3], n)]
    meta = {'tiles': count, 'bytes': total, 'bounds': [round(v, 4) for v in lo], 'zmin': a.zmin, 'zmax': a.zmax,
            'fit': fit['type'], 'rms_m': round(gcp['rms_m']), 'loo_rms_m': round(gcp['loo_rms_m'])}
    print(json.dumps(meta))


if __name__ == '__main__':
    main()
