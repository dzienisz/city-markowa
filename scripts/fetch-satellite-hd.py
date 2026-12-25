#!/usr/bin/env python3
"""
Pobiera aktualną, jasną letnią ortofotomapę GUGiK StandardResolution WMS dla Markowej:
1. Odświeża 4 globalne kafelki bazowe public/data/ortho_{0,1}_{0,1}.webp (2048x2048).
2. Pobiera 36 ostrych kafelków HD korytarza wsi public/data/ortho_hd/hd_{c}_{r}.webp (1024x1024, 0.375 m/px).
3. Próbkuje prawdziwe kolory dachów z ortofotomapy dla wszystkich 3248 budynków -> b["rc"] (0..6).
"""

from __future__ import annotations

import concurrent.futures
import json
import math
import os
import subprocess
import tempfile
import time
import urllib.request
from collections import Counter

WMS_STD = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution"
ESRI_EXPORT = "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export"
CWEBP = "/opt/homebrew/bin/cwebp"
FFMPEG = "/opt/homebrew/bin/ffmpeg"

HD_MIN_X = -2688
HD_MIN_Z = -576
HD_TILE_SIZE = 384
HD_COLS = 12
HD_ROWS = 3
HD_PX = 1024
BASE_PX = 2048


def download_jpeg(s: float, w: float, n: float, e: float, size: int, out_jpg: str) -> int:
    bbox = f"{s:.6f},{w:.6f},{n:.6f},{e:.6f}"
    gugik_url = (
        f"{WMS_STD}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Raster&STYLES="
        f"&CRS=EPSG:4326&BBOX={bbox}&WIDTH={size}&HEIGHT={size}&FORMAT=image/jpeg"
    )
    esri_url = (
        f"{ESRI_EXPORT}?bbox={w:.6f},{s:.6f},{e:.6f},{n:.6f}"
        f"&bboxSR=4326&size={size},{size}&imageSR=4326&format=jpg&f=image"
    )
    for url_idx, url in enumerate((gugik_url, esri_url)):
        for attempt in range(1, 4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Markowa3D/2.0"})
                with urllib.request.urlopen(req, timeout=35) as resp:
                    buf = resp.read()
                    if len(buf) < 12000:
                        raise RuntimeError(f"Plik zbyt mały ({len(buf)} B)")
                    with open(out_jpg, "wb") as f:
                        f.write(buf)
                    return len(buf)
            except Exception as exc:
                tag = "GUGiK" if url_idx == 0 else "Esri"
                print(f"   [{tag}] próba {attempt} nieudana ({os.path.basename(out_jpg)}): {exc}")
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"Nie udało się pobrać kafelka: {out_jpg}")


def convert_webp(in_jpg: str, out_webp: str, quality: int) -> int:
    subprocess.run(
        [CWEBP, "-quiet", "-q", str(quality), "-m", "4", in_jpg, "-o", out_webp],
        check=True,
    )
    return os.path.getsize(out_webp)


def decode_rgb24(in_jpg: str, size: int) -> bytes:
    proc = subprocess.run(
        [FFMPEG, "-v", "error", "-i", in_jpg, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True,
        check=True,
    )
    expected = size * size * 3
    if len(proc.stdout) != expected:
        raise RuntimeError(f"Nieoczekiwany rozmiar RGB dla {in_jpg}: {len(proc.stdout)} != {expected}")
    return proc.stdout


def classify_roof_rgb(r: float, g: float, b: float, btype: str) -> int:
    """
    0: terracotta red tile (#a8472e)
    1: dark anthracite/slate (#383d46)
    2: warm dark brown metal (#5c3b2a)
    3: dark forest green metal (#354f3a)
    4: bright silver/galvanized grey steel (#8d949c)
    5: deep burgundy/maroon metal (#6e272c)
    6: weathered thatch/straw (#8b734b)
    """
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = max(r, g, b) - min(r, g, b)
    is_out = btype in ("outbuilding", "stable", "farm_auxiliary", "garage", "shed", "roof", "barn")

    if r - g >= 16 and r - b >= 14:
        return 0 if lum >= 122 else 5
    if r - b >= 12 and r >= g and g >= b and lum < 155:
        return 2 if (not is_out or lum < 130) else 6
    if g - r >= 10 and g - b >= 10 and lum < 140:
        return 3
    if sat < 24 and lum >= 148:
        return 4
    if lum < 148:
        return 1
    return 4


def sample_rgb(rgb: bytes, size: int, u: float, v: float) -> tuple[int, int, int]:
    px = max(0, min(size - 1, int(u * size)))
    py = max(0, min(size - 1, int(v * size)))
    idx = (py * size + px) * 3
    return rgb[idx], rgb[idx + 1], rgb[idx + 2]


def main() -> None:
    data_path = os.path.abspath("public/data/markowa.json")
    with open(data_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    lat0 = data["meta"]["lat0"]
    lon0 = data["meta"]["lon0"]
    elev = data["elevation"]
    min_x, max_x, min_z, max_z = elev["minX"], elev["maxX"], elev["minZ"], elev["maxZ"]

    cos_lat0 = math.cos(math.radians(lat0))
    m_per_lat = 111320.0
    m_per_lon = 111320.0 * cos_lat0

    def xz_to_ll(x: float, z: float) -> tuple[float, float]:
        return lat0 - z / m_per_lat, lon0 + x / m_per_lon

    hd_dir = os.path.abspath("public/data/ortho_hd")
    os.makedirs(hd_dir, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="markowa_sat_") as tmpdir:
        # 1. Refresh 4 global base orthophoto tiles (StandardResolution 2024 summer pass)
        print("1) Pobieranie 4 bazowych kafelków GUGiK StandardResolution (2048x2048)...")
        mid_x = (min_x + max_x) * 0.5
        mid_z = (min_z + max_z) * 0.5
        base_jobs = []
        for col, (x0, x1) in enumerate(((min_x, mid_x), (mid_x, max_x))):
            for row, (z0, z1) in enumerate(((min_z, mid_z), (mid_z, max_z))):
                n, w = xz_to_ll(x0, z0)
                s, e = xz_to_ll(x1, z1)
                jpg = os.path.join(tmpdir, f"base_{col}_{row}.jpg")
                webp = os.path.abspath(f"public/data/ortho_{col}_{row}.webp")
                base_jobs.append((col, row, x0, z0, x1, z1, s, w, n, e, jpg, webp))

        def run_base(job):
            col, row, x0, z0, x1, z1, s, w, n, e, jpg, webp = job
            download_jpeg(s, w, n, e, BASE_PX, jpg)
            wbytes = convert_webp(jpg, webp, 84)
            rgb = decode_rgb24(jpg, BASE_PX)
            print(f"   ortho_{col}_{row}.webp: {wbytes // 1024} KB")
            return (col, row), (x0, z0, x1, z1, rgb)

        base_rgbs = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            for key, val in ex.map(run_base, base_jobs):
                base_rgbs[key] = val

        # 2. Download 36 ultra-sharp HD corridor tiles (12x3 grid, 384m x 384m @ 1024px = 0.375 m/px)
        print(f"2) Pobieranie {HD_COLS * HD_ROWS} ostrych kafelków HD (1024x1024, 0.375 m/px)...")
        hd_jobs = []
        for r in range(HD_ROWS):
            for c in range(HD_COLS):
                x0 = HD_MIN_X + c * HD_TILE_SIZE
                z0 = HD_MIN_Z + r * HD_TILE_SIZE
                x1 = x0 + HD_TILE_SIZE
                z1 = z0 + HD_TILE_SIZE
                n, w = xz_to_ll(x0, z0)
                s, e = xz_to_ll(x1, z1)
                jpg = os.path.join(tmpdir, f"hd_{c}_{r}.jpg")
                webp = os.path.join(hd_dir, f"hd_{c}_{r}.webp")
                hd_jobs.append((c, r, s, w, n, e, jpg, webp))

        def run_hd(job):
            c, r, s, w, n, e, jpg, webp = job
            download_jpeg(s, w, n, e, HD_PX, jpg)
            wbytes = convert_webp(jpg, webp, 82)
            rgb = decode_rgb24(jpg, HD_PX)
            return (c, r), wbytes, rgb

        hd_rgbs = {}
        total_hd_bytes = 0
        done_cnt = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            for (c, r), wbytes, rgb in ex.map(run_hd, hd_jobs):
                hd_rgbs[(c, r)] = rgb
                total_hd_bytes += wbytes
                done_cnt += 1
                if done_cnt % 9 == 0 or done_cnt == len(hd_jobs):
                    print(f"   Postęp HD: {done_cnt}/{len(hd_jobs)} ({total_hd_bytes / (1024*1024):.2f} MB)")

        # Check size budget -> re-compress at q=76 if > 6.5 MB
        if total_hd_bytes > 6.5 * 1024 * 1024:
            print("   Rozmiar HD > 6.5 MB -> ponowna kompresja cwebp -q 76...")
            total_hd_bytes = 0
            for c, r, _s, _w, _n, _e, jpg, webp in hd_jobs:
                total_hd_bytes += convert_webp(jpg, webp, 76)
            print(f"   Nowy rozmiar HD: {total_hd_bytes / (1024*1024):.2f} MB")

        # 3. Sample real sunlit satellite roof color for all buildings
        print(f"3) Próbkowanie kolorów dachów dla {len(data['buildings'])} budynków...")
        hist = Counter()
        for b in data["buildings"]:
            poly = b.get("p", [])
            if len(poly) < 3:
                continue
            cx = sum(p[0] for p in poly) / len(poly)
            cz = sum(p[1] for p in poly) / len(poly)

            # 5-point interior cluster: centroid + 4 points pulled 55% from verts/bbox toward centroid
            xs = [p[0] for p in poly]
            zs = [p[1] for p in poly]
            pts = [
                (cx, cz),
                (cx + (min(xs) - cx) * 0.45, cz + (min(zs) - cz) * 0.45),
                (cx + (max(xs) - cx) * 0.45, cz + (min(zs) - cz) * 0.45),
                (cx + (min(xs) - cx) * 0.45, cz + (max(zs) - cz) * 0.45),
                (cx + (max(xs) - cx) * 0.45, cz + (max(zs) - cz) * 0.45),
            ]
            # Better: sample interior of actual vertices as well
            samples = []
            for sx, sz in pts:
                hc = int(math.floor((sx - HD_MIN_X) / HD_TILE_SIZE))
                hr = int(math.floor((sz - HD_MIN_Z) / HD_TILE_SIZE))
                if (hc, hr) in hd_rgbs:
                    u = (sx - (HD_MIN_X + hc * HD_TILE_SIZE)) / HD_TILE_SIZE
                    v = (sz - (HD_MIN_Z + hr * HD_TILE_SIZE)) / HD_TILE_SIZE
                    samples.append(sample_rgb(hd_rgbs[(hc, hr)], HD_PX, u, v))
                else:
                    bc = 0 if sx < mid_x else 1
                    br = 0 if sz < mid_z else 1
                    x0, z0, x1, z1, brgb = base_rgbs[(bc, br)]
                    u = (sx - x0) / (x1 - x0)
                    v = (sz - z0) / (z1 - z0)
                    samples.append(sample_rgb(brgb, BASE_PX, u, v))

            mr = sorted(c[0] for c in samples)[2]
            mg = sorted(c[1] for c in samples)[2]
            mb = sorted(c[2] for c in samples)[2]
            rc = classify_roof_rgb(mr, mg, mb, b.get("t", "yes"))
            b["rc"] = rc
            hist[rc] += 1

        data["hdOrtho"] = {
            "minX": HD_MIN_X,
            "minZ": HD_MIN_Z,
            "tileSize": HD_TILE_SIZE,
            "cols": HD_COLS,
            "rows": HD_ROWS,
        }

        with open(data_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))

        labels = {
            0: "terracotta",
            1: "anthracite",
            2: "brown",
            3: "green",
            4: "silver-grey",
            5: "burgundy",
            6: "thatch",
        }
        print("   Rozkład kolorów dachów:")
        for k in sorted(labels):
            print(f"     rc={k} ({labels[k]:11s}): {hist[k]}")
        print(f"GOTOWE! Rozmiar ortho_hd: {total_hd_bytes / (1024*1024):.2f} MB")


if __name__ == "__main__":
    main()
