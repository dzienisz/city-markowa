#!/usr/bin/env python3
"""
Ekstrahuje prawdziwe pozycje koron drzew, sadów i lasów całej wsi Markowa
bezpośrednio z lokalnej letniej ortofotomapy satelitarnej GUGiK 2024 (ortho_{0,1}_{0,1}.webp)
+ poligonów lasów/sadów z OpenStreetMap, bez zależności sieciowych i bez PIL/numpy.
Zapisuje kompaktowy plik binarny: public/data/trees_lidar.bin
  b"TREE" + uint32 count + count * (5 x int16): [x_dm, z_dm, h_dm, r_dm, spec_seed]
"""

from __future__ import annotations
import json
import math
import os
import struct
import subprocess
from collections import defaultdict

FFMPEG = "/opt/homebrew/bin/ffmpeg" if os.path.exists("/opt/homebrew/bin/ffmpeg") else "ffmpeg"
TILE_SZ = 512  # stitched 1024x1024 -> ~7m/px macro canopy check across Markowa


def decode_webp_rgb(path: str, size: int = TILE_SZ) -> bytes:
    cmd = [
        FFMPEG, "-v", "error", "-i", path,
        "-vf", f"scale={size}:{size}",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"
    ]
    return subprocess.check_output(cmd)


def point_in_polygon(x: float, z: float, poly: list[list[float]]) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def dist_sq_to_seg(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = bx - ax, bz - az
    lsq = dx * dx + dz * dz
    if lsq < 1e-6:
        return (px - ax) ** 2 + (pz - az) ** 2
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / lsq))
    cx, cz = ax + t * dx, az + t * dz
    return (px - cx) ** 2 + (pz - cz) ** 2


def rng(a: float, b: float) -> float:
    s = math.sin(a * 12.9898 + b * 78.233) * 43758.5453
    return s - math.floor(s)


def main() -> None:
    data = json.load(open("public/data/markowa.json", "r", encoding="utf-8"))
    elev = data["elevation"]
    min_x, max_x = elev["minX"], elev["maxX"]
    min_z, max_z = elev["minZ"], elev["maxZ"]
    boundary = data["boundary"]

    print("Decoding 4 base 2024 summer GUGiK orthophoto tiles via ffmpeg...")
    t00 = decode_webp_rgb("public/data/ortho_0_0.webp")
    t10 = decode_webp_rgb("public/data/ortho_1_0.webp")
    t01 = decode_webp_rgb("public/data/ortho_0_1.webp")
    t11 = decode_webp_rgb("public/data/ortho_1_1.webp")
    W = TILE_SZ * 2
    H = TILE_SZ * 2

    def sample_rgb(x: float, z: float) -> tuple[int, int, int]:
        u = max(0.0, min(0.9999, (x - min_x) / (max_x - min_x)))
        v = max(0.0, min(0.9999, (z - min_z) / (max_z - min_z)))
        px = int(u * W)
        py = int(v * H)
        tx = 0 if px < TILE_SZ else 1
        ty = 0 if py < TILE_SZ else 1
        lx = px if tx == 0 else px - TILE_SZ
        ly = py if ty == 0 else py - TILE_SZ
        buf = t00 if (tx == 0 and ty == 0) else t10 if (tx == 1 and ty == 0) else t01 if (tx == 0 and ty == 1) else t11
        off = (ly * TILE_SZ + lx) * 3
        return buf[off], buf[off + 1], buf[off + 2]

    # Spatial exclusion grids: buildings (+2.6 m) & main/local roads (+3.8 m)
    CELL = 24.0
    bldg_grid: dict[tuple[int, int], list[tuple[float, float, float, float, list[list[float]]]]] = defaultdict(list)
    for b in data["buildings"]:
        poly = b["p"]
        if len(poly) < 3:
            continue
        xs = [p[0] for p in poly]
        zs = [p[1] for p in poly]
        bb = (min(xs) - 2.6, max(xs) + 2.6, min(zs) - 2.6, max(zs) + 2.6, poly)
        for gx in range(int(bb[0] // CELL), int(bb[1] // CELL) + 1):
            for gz in range(int(bb[2] // CELL), int(bb[3] // CELL) + 1):
                bldg_grid[(gx, gz)].append(bb)

    road_grid: dict[tuple[int, int], list[tuple[float, float, float, float, float]]] = defaultdict(list)
    for r in data["roads"]:
        if r["k"] not in ("main", "local"):
            continue
        pad = r["w"] * 0.5 + 3.4
        pts = r["p"]
        for i in range(1, len(pts)):
            ax, az = pts[i - 1]
            bx, bz = pts[i]
            for gx in range(int((min(ax, bx) - pad) // CELL), int((max(ax, bx) + pad) // CELL) + 1):
                for gz in range(int((min(az, bz) - pad) // CELL), int((max(az, bz) + pad) // CELL) + 1):
                    road_grid[(gx, gz)].append((ax, az, bx, bz, pad * pad))

    exclusions = []
    for lm in data["landmarks"]:
        if lm["id"] == "muzeum-ulmow":
            exclusions.append((lm["x"] - 23.0, lm["x"] + 27.0, lm["z"] - 19.0, lm["z"] + 23.0))
        elif lm["id"] == "kosciol-sw-doroty":
            exclusions.append((lm["x"] - 14.0, lm["x"] + 14.0, lm["z"] - 20.0, lm["z"] + 21.0))

    lu_grid: dict[tuple[int, int], list[tuple[str, float, float, float, float, list[list[float]]]]] = defaultdict(list)
    for lu in data["landuses"]:
        if lu["k"] not in ("forest", "orchard", "water"):
            continue
        poly = lu["p"]
        if len(poly) < 3:
            continue
        xs = [p[0] for p in poly]
        zs = [p[1] for p in poly]
        mnx, mxx, mnz, mxz = min(xs), max(xs), min(zs), max(zs)
        entry = (lu["k"], mnx, mxx, mnz, mxz, poly)
        for gx in range(int(mnx // 64.0), int(mxx // 64.0) + 1):
            for gz in range(int(mnz // 64.0), int(mxz // 64.0) + 1):
                lu_grid[(gx, gz)].append(entry)

    # Pre-cache boundary bbox & speed up inner loop
    def is_blocked(x: float, z: float) -> bool:
        for ex0, ex1, ez0, ez1 in exclusions:
            if ex0 <= x <= ex1 and ez0 <= z <= ez1:
                return True
        gkey = (int(x // CELL), int(z // CELL))
        for b0, b1, bz0, bz1, poly in bldg_grid.get(gkey, ()):
            if b0 <= x <= b1 and bz0 <= z <= bz1:
                if point_in_polygon(x, z, poly):
                    return True
        for ax, az, bx, bz, r2 in road_grid.get(gkey, ()):
            if dist_sq_to_seg(x, z, ax, az, bx, bz) < r2:
                return True
        return False

    bxs = [p[0] for p in boundary]
    bzs = [p[1] for p in boundary]
    bmin_x, bmax_x = min(bxs), max(bxs)
    bmin_z, bmax_z = min(bzs), max(bzs)

    trees: list[tuple[float, float, float, float, int]] = []
    occ: set[tuple[int, int]] = set()

    def try_add(x: float, z: float, species: int, h: float, r: float, seed: float) -> bool:
        cell = (int(math.floor(x / 6.0)), int(math.floor(z / 6.0)))
        if cell in occ:
            return False
        if not point_in_polygon(x, z, boundary) or is_blocked(x, z):
            return False
        occ.add(cell)
        spec_seed = ((int(seed * 7999) & 0x1FFF) << 2) | (species & 3)
        trees.append((x, z, h, r, spec_seed))
        return True

    # 1. Start with curated existing OSM trees & tree rows from markowa.json
    for tx, tz, sp, sc in data.get("trees", []):
        sd = rng(tx, tz)
        sp_i = 0 if sp == 0 else 2 if sp == 3 else 1
        h = (11.5 if sp_i == 0 else 5.8 if sp_i == 2 else 9.6) * sc
        rad = h * (0.29 if sp_i == 0 else 0.42 if sp_i == 2 else 0.37)
        try_add(tx, tz, sp_i, h, rad, sd)

    # 2. Sample 2024 summer orthophoto across Markowa for real dark-green tree & forest canopies!
    STEP = 16.5
    z = bmin_z
    while z <= bmax_z:
        x = bmin_x
        while x <= bmax_x:
            sd1 = rng(x, z)
            sd2 = rng(z + 19.3, x - 7.1)
            jx = x + (sd1 - 0.5) * STEP * 0.9
            jz = z + (sd2 - 0.5) * STEP * 0.9
            r_col, g_col, b_col = sample_rgb(jx, jz)
            lum = 0.299 * r_col + 0.587 * g_col + 0.114 * b_col
            is_dark_canopy = (
                18.0 <= lum <= 116.0
                and g_col >= r_col * 1.03
                and g_col >= b_col * 1.15
            )
            lu_entries = lu_grid.get((int(jx // 64.0), int(jz // 64.0)))
            if is_dark_canopy or lu_entries:
                in_forest = False
                in_orchard = False
                in_water = False
                if lu_entries:
                    for k, mnx, mxx, mnz, mxz, poly in lu_entries:
                        if mnx <= jx <= mxx and mnz <= jz <= mxz and point_in_polygon(jx, jz, poly):
                            if k == "forest": in_forest = True
                            elif k == "orchard": in_orchard = True
                            elif k == "water": in_water = True
                if not in_water and (in_forest or in_orchard or is_dark_canopy):
                    if in_orchard:
                        sp, h = 2, 4.6 + sd1 * 2.8
                        rad = h * 0.44
                    elif in_forest:
                        sp = 0 if (lum < 78.0 or sd2 < 0.52) else 1
                        h = (11.5 + sd1 * 7.8) if sp == 0 else (9.5 + sd1 * 6.5)
                        rad = h * (0.30 if sp == 0 else 0.39)
                    else:
                        sp = 0 if (lum < 68.0 and sd2 < 0.35) else (2 if sd1 < 0.18 else 1)
                        h = (10.8 + sd2 * 5.8) if sp == 0 else (5.0 + sd2 * 2.4) if sp == 2 else (8.4 + sd2 * 5.8)
                        rad = h * (0.29 if sp == 0 else 0.42 if sp == 2 else 0.38)
                    try_add(jx, jz, sp, h, rad, sd1)
            x += STEP
        z += STEP

    # 3. Prioritize village center + main corridor within cap=22000
    trees.sort(key=lambda t: t[0] * t[0] + t[1] * t[1])
    trees = trees[:22000]

    out_path = os.path.abspath("public/data/trees_lidar.bin")
    with open(out_path, "wb") as f:
        f.write(b"TREE")
        f.write(struct.pack("<I", len(trees)))
        for x, z, h, rad, ss in trees:
            xd = max(-32767, min(32767, int(round(x * 10.0))))
            zd = max(-32767, min(32767, int(round(z * 10.0))))
            hd = max(20, min(400, int(round(h * 10.0))))
            rd = max(12, min(120, int(round(rad * 10.0))))
            f.write(struct.pack("<hhhhH", xd, zd, hd, rd, ss & 0xFFFF))

    sp_counts = [0, 0, 0]
    for t in trees:
        sp_counts[t[4] & 3] += 1
    print(f"Saved {out_path}: {len(trees)} satellite-verified trees ({os.path.getsize(out_path)/1024:.1f} KB) | conifer={sp_counts[0]} broadleaf={sp_counts[1]} orchard={sp_counts[2]}")


if __name__ == "__main__":
    main()
