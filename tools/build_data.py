"""Builds public/data from NOAA sources. Needs numpy and Pillow. Downloads are cached in .cache/.

  python tools/build_data.py
"""
import gzip, heapq, json, math, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE, OUT = ROOT / '.cache', ROOT / 'public/data'
CACHE.mkdir(exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)
W, E, S, N, PER = -73.8, -66.0, 39.6, 44.6, 240          # 240 cells per degree = 15 arc-seconds
COLS, ROWS = round((E - W) * PER), round((N - S) * PER)
STEP = 0.2                                               # meters per unit in seafloor.bin
SITE_N, SITE_M, SITE_STEP = 129, 1600, 0.05              # wreck patches: samples, meters across, meters per unit
DEM = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage?'
ENC = 'https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_%s/MapServer/%d/query?'


def get(name, url):
    f = CACHE / name
    if not f.exists():
        with urllib.request.urlopen(url, timeout=120) as r:
            f.write_bytes(r.read())
    return f


def dem(name, w, s, e, n, cols, rows):
    q = dict(bbox=f'{w},{s},{e},{n}', bboxSR=4326, imageSR=4326, size=f'{cols},{rows}', format='tiff',
             pixelType='F32', interpolation='RSP_BilinearInterpolation', f='image')
    a = np.array(Image.open(get(name, DEM + urllib.parse.urlencode(q))))
    assert a.shape == (rows, cols) and np.isfinite(a).all() and a.min() > -6000 and a.max() < 2000, name
    return a


def pack(a, step):
    """2D differences, high and low bytes apart, gzip: small, and quick to undo in the browser."""
    q = np.round(a / step).astype(np.int16)
    d = np.diff(np.diff(q, axis=0, prepend=np.int16(0)), axis=1, prepend=np.int16(0)).astype('<i2')
    b = d.view(np.uint8).reshape(-1, 2)
    return gzip.compress(b[:, 0].tobytes() + b[:, 1].tobytes(), 9, mtime=0)


def cell(lat, lon):
    return min(ROWS - 1, max(0, int((N - lat) * PER))), min(COLS - 1, max(0, int((lon - W) * PER)))


def charted(floor):
    """Every wreck point on NOAA's charts here. The same wreck appears on several chart scales, so merge within 200 m."""
    def page(a):
        (s, layer), off = a
        q = dict(geometry=f'{W},{S},{E},{N}', geometryType='esriGeometryEnvelope', inSR=4326, outSR=4326, where='1=1',
                 outFields='VALSOU,CATWRK', resultOffset=off, resultRecordCount=1000, f='json')
        d = json.loads(get(f'enc_{s}_{off}.json', ENC % (s, layer) + urllib.parse.urlencode(q)).read_text())
        assert 'features' in d, d
        return d['features'], d.get('exceededTransferLimit')
    layers = [('harbour', 36), ('approach', 39), ('coastal', 33), ('general', 29)]   # most detailed first
    kept = {}
    for l in layers:
        off = 0
        while True:
            feats, more = page((l, off))
            for f in feats:
                x, y = f['geometry']['x'], f['geometry']['y']
                gx, gy = x * 82500, y * 111000
                k = (int(gx // 200), int(gy // 200))
                if any(math.hypot(gx - p[0], gy - p[1]) < 200 for i in (-1, 0, 1) for j in (-1, 0, 1)
                       for p in kept.get((k[0] + i, k[1] + j), [])):
                    continue
                kept.setdefault(k, []).append((gx, gy, x, y))
            if not more: break
            off += 1000
    pts = [(p[2], p[3]) for v in kept.values() for p in v if W < p[2] < E and S < p[3] < N]
    return sorted([round(x, 4), round(y, 4)] for x, y in pts if floor[cell(y, x)] < 3)


def bridges(floor):
    """How far the sea must drop before you could walk from Boston to each place: the best path's lowest point."""
    goals = {'Long Island': (40.85, -72.9), "Martha's Vineyard": (41.39, -70.62), 'Nantucket': (41.28, -70.05),
             'Block Island': (41.17, -71.58), 'Stellwagen Bank': (42.2, -70.28), 'Georges Bank': (41.65, -67.75)}
    want = {cell(*v): k for k, v in goals.items()}
    a = floor.astype(float); start = cell(42.33, -71.1)
    best = np.full(a.shape, -np.inf); best[start] = a[start]
    heap, done, out = [(-a[start], start)], np.zeros(a.shape, bool), {}
    while heap and len(out) < len(want):
        b, (r, c) = heapq.heappop(heap)
        if done[r, c]: continue
        done[r, c] = True
        if (r, c) in want: out[want[r, c]] = round(b, 1)
        for i, j in ((r-1, c), (r+1, c), (r, c-1), (r, c+1)):
            if 0 <= i < ROWS and 0 <= j < COLS and not done[i, j]:
                v = min(-b, a[i, j])
                if v > best[i, j]:
                    best[i, j] = v; heapq.heappush(heap, (-v, (i, j)))
    return sorted(({'name': k, 'drop': v} for k, v in out.items()), key=lambda x: x['drop'])


def main():
    wrecks = json.loads((ROOT / 'src/wrecks.json').read_text(encoding='utf8'))
    def site(w):
        dy = SITE_M / 2 / 111000; dx = dy / math.cos(math.radians(w['lat']))
        return dem(f"site_{w['id']}_{w['lat']}_{w['lon']}.tif", w['lon'] - dx, w['lat'] - dy, w['lon'] + dx, w['lat'] + dy, SITE_N, SITE_N)
    with ThreadPoolExecutor(6) as ex:
        big = ex.submit(dem, 'floor.tif', W, S, E, N, COLS, ROWS)
        sites = list(ex.map(site, wrecks)); floor = big.result()
    (OUT / 'seafloor.bin').write_bytes(pack(floor, STEP))
    rel = np.concatenate([np.clip(s - s[SITE_N // 2, SITE_N // 2], -800, 800) for s in sites])
    (OUT / 'sites.bin').write_bytes(pack(rel, SITE_STEP))
    pts = charted(floor)
    meta = dict(west=W, east=E, south=S, north=N, cols=COLS, rows=ROWS, step=STEP, siteN=SITE_N, siteMeters=SITE_M,
                siteStep=SITE_STEP, deepest=round(float(-floor.min())), bridges=bridges(floor), charted=pts)
    (OUT / 'map.json').write_text(json.dumps(meta, separators=(',', ':')))
    print(len(pts), 'charted wrecks; deepest', meta['deepest'], 'm;', meta['bridges'])
    for w, s in zip(wrecks, sites):
        c = -float(s[SITE_N // 2, SITE_N // 2])
        flag = '  <-- differs' if w['depth'] and abs(c - w['depth']) > 12 else ''
        print(f"{w['id']:18} reported {w['depth']} m, NOAA grid {c:.0f} m, patch relief {np.ptp(s):.1f} m{flag}")
    for f in OUT.iterdir(): print(f.name, f.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    sys.exit(main())
