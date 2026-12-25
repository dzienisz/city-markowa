#!/usr/bin/env python3
"""
Oficjalne wzbogacenie Markowej 3D (GUGiK Pro, czysty Python stdlib):
1. Pełna baza numerów domów Markowej z GUGiK PRG (~2400 punktów adresowych) -> data['addresses'].
2. Numeryczny Model Terenu GUGiK NMT 1m LiDAR (WCS GeoTIFF) -> public/data/dem_markowa.bin (400x400 uint16).
3. Prawdziwe trójkątowane połacie dachów i ścian GUGiK LoD2 (CityGML 1810_gml.zip) -> public/data/lod2_mesh.bin.
Wszystko ściśle przycięte do 585-punktowej granicy wsi Markowa.
"""

from __future__ import annotations
import io
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict

PRG_URL = "https://integracja.gugik.gov.pl/PRG/pobierz.php?teryt=1810&adresy"
WCS_BASE = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WCS/DigitalTerrainModelFormatTIFF"
LOD2_URL = "https://opendata.geoportal.gov.pl/InneDane/Budynki3D/LOD2/1810_gml.zip"

# GRS80 / PUWG 1992 (EPSG:2180)
_A = 6378137.0
_F = 1.0 / 298.257222101
_E2 = 2.0 * _F - _F * _F
_EP2 = _E2 / (1.0 - _E2)
_K0 = 0.9993
_LON0 = math.radians(19.0)
_FE = 500000.0
_FN = -5300000.0


def epsg2180_to_wgs84(easting: float, northing: float) -> tuple[float, float]:
    x = easting - _FE
    y = northing - _FN
    M = y / _K0

    e1 = (1.0 - math.sqrt(1.0 - _E2)) / (1.0 + math.sqrt(1.0 - _E2))
    mu = M / (_A * (1.0 - _E2 / 4.0 - 3.0 * _E2**2 / 64.0 - 5.0 * _E2**3 / 256.0))
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * e1**3 / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1**2 / 16.0 - 55.0 * e1**4 / 32.0) * math.sin(4.0 * mu)
        + (151.0 * e1**3 / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * e1**4 / 512.0) * math.sin(8.0 * mu)
    )
    sp = math.sin(phi1)
    cp = math.cos(phi1)
    tp = math.tan(phi1)
    N1 = _A / math.sqrt(1.0 - _E2 * sp * sp)
    T1 = tp * tp
    C1 = _EP2 * cp * cp
    R1 = _A * (1.0 - _E2) / ((1.0 - _E2 * sp * sp) ** 1.5)
    D = x / (N1 * _K0)

    lat = phi1 - (N1 * tp / R1) * (
        D * D / 2.0
        - (5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * _EP2) * (D**4) / 24.0
        + (61.0 + 90.0 * T1 + 298.0 * C1 + 45.0 * T1 * T1 - 252.0 * _EP2 - 3.0 * C1 * C1) * (D**6) / 720.0
    )
    lon = _LON0 + (
        D
        - (1.0 + 2.0 * T1 + C1) * (D**3) / 6.0
        + (5.0 - 2.0 * C1 + 28.0 * T1 - 3.0 * C1 * C1 + 8.0 * _EP2 + 24.0 * T1 * T1) * (D**5) / 120.0
    ) / cp
    return math.degrees(lat), math.degrees(lon)


def wgs84_to_epsg2180(lat_deg: float, lon_deg: float) -> tuple[float, float]:
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    sp = math.sin(lat)
    cp = math.cos(lat)
    tp = math.tan(lat)
    N = _A / math.sqrt(1.0 - _E2 * sp * sp)
    T = tp * tp
    C = _EP2 * cp * cp
    A = cp * (lon - _LON0)
    M = _A * (
        (1.0 - _E2 / 4.0 - 3.0 * _E2**2 / 64.0 - 5.0 * _E2**3 / 256.0) * lat
        - (3.0 * _E2 / 8.0 + 3.0 * _E2**2 / 32.0 + 45.0 * _E2**3 / 1024.0) * math.sin(2.0 * lat)
        + (15.0 * _E2**2 / 256.0 + 45.0 * _E2**3 / 1024.0) * math.sin(4.0 * lat)
        - (35.0 * _E2**3 / 3072.0) * math.sin(6.0 * lat)
    )
    easting = _FE + _K0 * N * (
        A
        + (1.0 - T + C) * (A**3) / 6.0
        + (5.0 - 18.0 * T + T * T + 72.0 * C - 58.0 * _EP2) * (A**5) / 120.0
    )
    northing = _FN + _K0 * (
        M
        + N * tp * (
            A * A / 2.0
            + (5.0 - T + 9.0 * C + 4.0 * C * C) * (A**4) / 24.0
            + (61.0 - 58.0 * T + T * T + 600.0 * C - 330.0 * _EP2) * (A**6) / 720.0
        )
    )
    return easting, northing


def normalize_en(val1: float, val2: float) -> tuple[float, float]:
    if val1 > 500000.0 and val2 < 500000.0:
        return val1, val2
    return val2, val1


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


def download_bytes(url: str, label: str, timeout: int = 180) -> bytes:
    print(f"Pobieranie {label}...")
    req = urllib.request.Request(url, headers={"User-Agent": "city-markowa-3d/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
    print(f"   Pobrano {label}: {len(raw) / (1024 * 1024):.2f} MB")
    return raw


def download_file(url: str, dest: str, label: str, timeout: int = 240) -> None:
    print(f"Pobieranie {label}...")
    req = urllib.request.Request(url, headers={"User-Agent": "city-markowa-3d/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(dest, "wb") as out:
        shutil.copyfileobj(resp, out)
    print(f"   Pobrano {label}: {os.path.getsize(dest) / (1024 * 1024):.2f} MB")


# ---------------------------------------------------------------------------
# 1. GUGiK PRG — pełna baza punktów adresowych Markowej
# ---------------------------------------------------------------------------
def enrich_prg_addresses(data: dict, to_xz, boundary: list[list[float]]) -> int:
    raw = download_bytes(PRG_URL, "GUGiK PRG punkty adresowe (1810)")
    zf = zipfile.ZipFile(io.BytesIO(raw))
    dbf = zf.read("PRG_PunktyAdresowe_1810.dbf")
    shp = zf.read("PRG_PunktyAdresowe_1810.shp")
    cpg = zf.read("PRG_PunktyAdresowe_1810.cpg").decode("ascii", errors="ignore").strip() or "utf-8"

    num_rec, hdr_len, rec_len = struct.unpack("<IHH", dbf[4:12])
    fields = []
    pos = 32
    while pos < hdr_len - 1 and dbf[pos] != 0x0D:
        name = dbf[pos : pos + 11].split(b"\x00", 1)[0].decode("ascii", errors="ignore")
        flen = dbf[pos + 16]
        fields.append((name, flen))
        pos += 32

    # Parse SHP Point geometries (record order matches DBF)
    points: list[tuple[float, float] | None] = []
    spos = 100
    stotal = len(shp)
    while spos + 8 <= stotal:
        _rec_num, content_words = struct.unpack(">II", shp[spos : spos + 8])
        spos += 8
        clen = content_words * 2
        if spos + clen > stotal or clen < 4:
            break
        rec = shp[spos : spos + clen]
        spos += clen
        stype = struct.unpack("<I", rec[0:4])[0]
        if stype == 1 and len(rec) >= 20:
            px, py = struct.unpack("<dd", rec[4:20])
            points.append((px, py))
        else:
            points.append(None)

    # Preserve existing labels from manually curated anchors
    existing_labels: dict[str, list[tuple[float, float, str]]] = defaultdict(list)
    for a in data.get("addresses", []):
        lbl = a.get("label", "").strip()
        if lbl and a.get("num"):
            existing_labels[str(a["num"]).strip().upper()].append((a["x"], a["z"], lbl))

    seen = set()
    addresses = []
    n_iter = min(num_rec, len(points))
    for i in range(n_iter):
        off = hdr_len + i * rec_len
        rec = dbf[off : off + rec_len]
        if rec[0] == 0x2A:
            continue
        if b"Markowa" not in rec:
            continue
        cur = 1
        row = {}
        for fn, fl in fields:
            if fn in ("NUMER_PORZ", "NAZWA_MSC", "NAZWA_ULC"):
                row[fn] = rec[cur : cur + fl].decode(cpg, errors="ignore").strip()
            cur += fl
        if row.get("NAZWA_MSC", "") != "Markowa":
            continue
        num = row.get("NUMER_PORZ", "").strip()
        if not num or points[i] is None:
            continue
        e, north = normalize_en(points[i][0], points[i][1])
        lat, lon = epsg2180_to_wgs84(e, north)
        x, z = to_xz(lat, lon)
        if not point_in_polygon(x, z, boundary):
            continue
        rx, rz = round(x, 1), round(z, 1)
        dedup_key = (num.upper(), round(rx), round(rz))
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        entry = {"x": rx, "z": rz, "num": num}
        cands = existing_labels.get(num.upper())
        if cands:
            best_lbl = None
            best_d = 120.0
            for ax, az, lbl in cands:
                d = math.hypot(ax - rx, az - rz)
                if d < best_d:
                    best_d = d
                    best_lbl = lbl
            if best_lbl:
                entry["label"] = best_lbl
        elif row.get("NAZWA_ULC"):
            entry["label"] = row["NAZWA_ULC"]
        addresses.append(entry)

    # Keep any curated labeled anchors that had no exact PRG match nearby
    for num_u, items in existing_labels.items():
        for ax, az, lbl in items:
            if not any(
                a["num"].upper() == num_u and math.hypot(a["x"] - ax, a["z"] - az) < 80
                for a in addresses
            ):
                addresses.append({"x": round(ax, 1), "z": round(az, 1), "num": num_u, "label": lbl})

    addresses.sort(key=lambda a: (len(a["num"]), a["num"]))
    data["addresses"] = addresses
    data["meta"]["stats"]["addresses"] = len(addresses)
    print(f"   PRG Markowa: zapisano {len(addresses)} punktów adresowych (z etykietami: {sum(1 for a in addresses if 'label' in a)})")
    return len(addresses)


# ---------------------------------------------------------------------------
# 2. GUGiK NMT 1m LiDAR DEM -> public/data/dem_markowa.bin (400x400 uint16)
# ---------------------------------------------------------------------------
def parse_float32_geotiff(raw: bytes) -> tuple[int, int, list[float]]:
    if raw[:2] == b"II":
        endian = "<"
    elif raw[:2] == b"MM":
        endian = ">"
    else:
        raise RuntimeError(f"Nieprawidłowy nagłówek GeoTIFF: {raw[:8]!r}")

    ifd_off = struct.unpack(endian + "I", raw[4:8])[0]
    n_ent = struct.unpack(endian + "H", raw[ifd_off : ifd_off + 2])[0]
    type_size = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8}
    type_fmt = {1: "B", 3: "H", 4: "I"}

    tags: dict[int, list[int]] = {}
    for i in range(n_ent):
        e = ifd_off + 2 + i * 12
        tag, typ, cnt = struct.unpack(endian + "HHI", raw[e : e + 8])
        raw_val = raw[e + 8 : e + 12]
        if typ not in type_fmt:
            continue
        sz = type_size[typ] * cnt
        data_bytes = raw_val[:sz] if sz <= 4 else raw[struct.unpack(endian + "I", raw_val)[0] : struct.unpack(endian + "I", raw_val)[0] + sz]
        vals = list(struct.unpack(endian + f"{cnt}{type_fmt[typ]}", data_bytes))
        tags[tag] = vals

    w = tags[256][0]
    h = tags[257][0]
    bps = tags[258][0]
    comp = tags.get(259, [1])[0]
    sfmt = tags.get(339, [1])[0]
    if comp != 1 or bps != 32 or sfmt != 3:
        raise RuntimeError(f"Nieobsługiwany format GeoTIFF: comp={comp}, bps={bps}, sampleFmt={sfmt}")

    strip_offsets = tags[273]
    strip_bytes = tags[279]
    buf = bytearray()
    for off, nbytes in zip(strip_offsets, strip_bytes):
        buf.extend(raw[off : off + nbytes])
    expected = w * h * 4
    if len(buf) < expected:
        raise RuntimeError(f"Niepełne dane pikseli GeoTIFF: {len(buf)} < {expected}")
    pixels = list(struct.unpack(endian + f"{w * h}f", buf[:expected]))
    return w, h, pixels


def sample_old_dem(elev: dict, x: float, z: float) -> float:
    cols, rows = elev["cols"], elev["rows"]
    u = max(0.0, min(1.0, (x - elev["minX"]) / (elev["maxX"] - elev["minX"])))
    v = max(0.0, min(1.0, (z - elev["minZ"]) / (elev["maxZ"] - elev["minZ"])))
    fx, fz = u * (cols - 1), v * (rows - 1)
    c0, r0 = int(math.floor(fx)), int(math.floor(fz))
    c1, r1 = min(c0 + 1, cols - 1), min(r0 + 1, rows - 1)
    tx, tz = fx - c0, fz - r0
    vals = elev["values"]
    h0 = vals[r0 * cols + c0] * (1 - tx) + vals[r0 * cols + c1] * tx
    h1 = vals[r1 * cols + c0] * (1 - tx) + vals[r1 * cols + c1] * tx
    return elev["minElev"] + h0 * (1 - tz) + h1 * tz


def enrich_nmt_dem(data: dict, lat0: float, lon0: float, m_lat: float, m_lon: float, boundary: list[list[float]]) -> tuple[list[float], dict]:
    def xz_to_latlon(x: float, z: float) -> tuple[float, float]:
        return lat0 - z / m_lat, lon0 + x / m_lon

    elev = data["elevation"]
    min_x, max_x = elev["minX"], elev["maxX"]
    min_z, max_z = elev["minZ"], elev["maxZ"]

    corners = [(min_x, min_z), (max_x, min_z), (min_x, max_z), (max_x, max_z)]
    en_corners = [wgs84_to_epsg2180(*xz_to_latlon(cx, cz)) for cx, cz in corners]
    min_e = min(c[0] for c in en_corners) - 80.0
    max_e = max(c[0] for c in en_corners) + 80.0
    min_n = min(c[1] for c in en_corners) - 80.0
    max_n = max(c[1] for c in en_corners) + 80.0

    wcs_url = (
        f"{WCS_BASE}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage"
        f"&COVERAGEID=DTM_PL-KRON86-NH_TIFF&FORMAT=image/tiff"
        f"&SUBSET=x({min_e:.1f},{max_e:.1f})&SUBSET=y({min_n:.1f},{max_n:.1f})"
        f"&SCALESIZE=x(480),y(480)"
    )
    tiff_raw = download_bytes(wcs_url, "GUGiK NMT 1m LiDAR GeoTIFF (480x480)", timeout=90)
    tw, th, tpix = parse_float32_geotiff(tiff_raw)
    print(f"   GeoTIFF sparsowany: {tw}x{th} Float32")

    def sample_tiff(e: float, north: float) -> float | None:
        u = (e - min_e) / (max_e - min_e)
        v = (max_n - north) / (max_n - min_n)  # row 0 = maxN
        if u < 0.0 or u > 1.0 or v < 0.0 or v > 1.0:
            return None
        fx = u * (tw - 1)
        fy = v * (th - 1)
        x0 = min(tw - 1, max(0, int(math.floor(fx))))
        y0 = min(th - 1, max(0, int(math.floor(fy))))
        x1 = min(tw - 1, x0 + 1)
        y1 = min(th - 1, y0 + 1)
        tx, ty = fx - x0, fy - y0
        p00 = tpix[y0 * tw + x0]
        p10 = tpix[y0 * tw + x1]
        p01 = tpix[y1 * tw + x0]
        p11 = tpix[y1 * tw + x1]
        samples = [p for p in (p00, p10, p01, p11) if not math.isnan(p) and 100.0 <= p <= 600.0]
        if not samples:
            return None
        if len(samples) < 4:
            return sum(samples) / len(samples)
        h0 = p00 * (1 - tx) + p10 * tx
        h1 = p01 * (1 - tx) + p11 * tx
        return h0 * (1 - ty) + h1 * ty

    DEM_COLS = 400
    DEM_ROWS = 400
    DEM_SCALE = 100
    abs_grid = [0.0] * (DEM_COLS * DEM_ROWS)
    inside_vals = []
    fallback_cnt = 0

    for r in range(DEM_ROWS):
        vz = min_z + (max_z - min_z) * (r / (DEM_ROWS - 1))
        for c in range(DEM_COLS):
            vx = min_x + (max_x - min_x) * (c / (DEM_COLS - 1))
            lat, lon = xz_to_latlon(vx, vz)
            e, north = wgs84_to_epsg2180(lat, lon)
            val = sample_tiff(e, north)
            if val is None:
                val = sample_old_dem(elev, vx, vz)
                fallback_cnt += 1
            abs_grid[r * DEM_COLS + c] = val
            if point_in_polygon(vx, vz, boundary):
                inside_vals.append(val)

    min_elev = round(min(inside_vals), 1)
    max_elev = round(max(inside_vals), 1)

    q_vals = [
        max(0, min(65535, int(round((v - min_elev) * DEM_SCALE))))
        for v in abs_grid
    ]
    dem_path = os.path.abspath("public/data/dem_markowa.bin")
    with open(dem_path, "wb") as f:
        f.write(struct.pack(f"<{len(q_vals)}H", *q_vals))

    # Update fallback 40x40 values from the new NMT grid
    small_cols, small_rows = elev["cols"], elev["rows"]
    small_vals = []
    for r in range(small_rows):
        rr = min(DEM_ROWS - 1, round(r * (DEM_ROWS - 1) / (small_rows - 1)))
        for c in range(small_cols):
            cc = min(DEM_COLS - 1, round(c * (DEM_COLS - 1) / (small_cols - 1)))
            rel = max(0.0, abs_grid[rr * DEM_COLS + cc] - min_elev)
            small_vals.append(round(rel, 2))

    elev["values"] = small_vals
    elev["minElev"] = min_elev
    elev["maxElev"] = max_elev
    elev["demUrl"] = "/data/dem_markowa.bin"
    elev["demCols"] = DEM_COLS
    elev["demRows"] = DEM_ROWS
    elev["demScale"] = DEM_SCALE
    data["meta"]["minElev"] = min_elev
    data["meta"]["maxElev"] = max_elev

    dem_info = {
        "cols": DEM_COLS,
        "rows": DEM_ROWS,
        "minX": min_x,
        "maxX": max_x,
        "minZ": min_z,
        "maxZ": max_z,
        "minElev": min_elev,
    }

    def get_rel_h(x: float, z: float) -> float:
        u = max(0.0, min(1.0, (x - min_x) / (max_x - min_x)))
        v = max(0.0, min(1.0, (z - min_z) / (max_z - min_z)))
        fx, fz = u * (DEM_COLS - 1), v * (DEM_ROWS - 1)
        c0, r0 = int(math.floor(fx)), int(math.floor(fz))
        c1, r1 = min(c0 + 1, DEM_COLS - 1), min(r0 + 1, DEM_ROWS - 1)
        tx, tz = fx - c0, fz - r0
        h0 = abs_grid[r0 * DEM_COLS + c0] * (1 - tx) + abs_grid[r0 * DEM_COLS + c1] * tx
        h1 = abs_grid[r1 * DEM_COLS + c0] * (1 - tx) + abs_grid[r1 * DEM_COLS + c1] * tx
        return (h0 * (1 - tz) + h1 * tz) - min_elev

    church = next((l for l in data["landmarks"] if l["id"] == "kosciol-sw-doroty"), None)
    if church:
        print(f"   NMT Kościół św. Doroty: {min_elev + get_rel_h(church['x'], church['z']):.2f} m n.p.m.")
    print(f"   NMT Markowa: {min_elev}–{max_elev} m n.p.m., fallbacków={fallback_cnt}, plik={os.path.getsize(dem_path)} B")
    return abs_grid, dem_info


# ---------------------------------------------------------------------------
# 3. Real 3D Triangulated GUGiK LoD2 RoofSurface + WallSurface -> lod2_mesh.bin
# ---------------------------------------------------------------------------
def local_tag(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def parse_coords_3d(text: str) -> list[tuple[float, float, float]]:
    if not text:
        return []
    nums = text.split()
    n = len(nums) - (len(nums) % 3)
    out = []
    for i in range(0, n, 3):
        e, north = normalize_en(float(nums[i]), float(nums[i + 1]))
        out.append((e, north, float(nums[i + 2])))
    return out


def vsub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def vcross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def vdot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vnorm(a):
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    return (a[0] / l, a[1] / l, a[2] / l) if l > 1e-8 else (0.0, 1.0, 0.0)


def newell_normal(pts: list[tuple[float, float, float]]) -> tuple[float, float, float]:
    nx = ny = nz = 0.0
    n = len(pts)
    for i in range(n):
        c = pts[i]
        nxt = pts[(i + 1) % n]
        nx += (c[1] - nxt[1]) * (c[2] + nxt[2])
        ny += (c[2] - nxt[2]) * (c[0] + nxt[0])
        nz += (c[0] - nxt[0]) * (c[1] + nxt[1])
    return vnorm((nx, ny, nz))


def point_in_tri_2d(p, a, b, c) -> bool:
    def sign(p1, p2, p3):
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])
    d1 = sign(p, a, b)
    d2 = sign(p, b, c)
    d3 = sign(p, c, a)
    has_neg = (d1 < -1e-7) or (d2 < -1e-7) or (d3 < -1e-7)
    has_pos = (d1 > 1e-7) or (d2 > 1e-7) or (d3 > 1e-7)
    return not (has_neg and has_pos)


def triangulate_3d_ring(raw_pts: list[tuple[float, float, float]]) -> list[tuple[int, int, int]]:
    # Remove duplicate closing point and tiny consecutive duplicates
    pts = []
    for p in raw_pts:
        if not pts or math.dist(p, pts[-1]) > 0.03:
            pts.append(p)
    if len(pts) > 2 and math.dist(pts[0], pts[-1]) <= 0.03:
        pts.pop()
    n = len(pts)
    if n < 3:
        return []
    if n == 3:
        return [(0, 1, 2)]

    normal = newell_normal(pts)
    up_ref = (0.0, 1.0, 0.0) if abs(normal[1]) < 0.9 else (1.0, 0.0, 0.0)
    u_axis = vnorm(vcross(up_ref, normal))
    v_axis = vcross(normal, u_axis)
    origin = pts[0]
    p2 = [(vdot(vsub(p, origin), u_axis), vdot(vsub(p, origin), v_axis)) for p in pts]

    # Signed area in 2D
    area2 = 0.0
    for i in range(n):
        j = (i + 1) % n
        area2 += p2[i][0] * p2[j][1] - p2[j][0] * p2[i][1]
    order = list(range(n))
    if area2 < 0:
        order.reverse()

    tris: list[tuple[int, int, int]] = []
    guard = 0
    while len(order) > 3 and guard < n * n + 10:
        guard += 1
        clipped = False
        m = len(order)
        for i in range(m):
            i0 = order[(i - 1) % m]
            i1 = order[i]
            i2 = order[(i + 1) % m]
            a, b, c = p2[i0], p2[i1], p2[i2]
            cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if cross <= 1e-6:
                continue
            if any(
                point_in_tri_2d(p2[k], a, b, c)
                for k in order
                if k not in (i0, i1, i2)
            ):
                continue
            tris.append((i0, i1, i2))
            order.pop(i)
            clipped = True
            break
        if not clipped:
            break

    if len(order) == 3:
        tris.append((order[0], order[1], order[2]))
    elif len(order) > 3:
        # Safe fan fallback
        for i in range(1, len(order) - 1):
            tris.append((order[0], order[i], order[i + 1]))

    # Map back to original raw_pts indices
    idx_map = []
    for p in pts:
        for orig_i, op in enumerate(raw_pts):
            if math.dist(p, op) <= 1e-6:
                idx_map.append(orig_i)
                break
    if len(idx_map) != len(pts):
        return []
    return [(idx_map[a], idx_map[b], idx_map[c]) for a, b, c in tris]


def enrich_lod2_meshes(
    data: dict,
    to_xz,
    boundary: list[list[float]],
    abs_grid: list[float],
    dem_info: dict,
) -> tuple[int, int]:
    def sample_dem_rel(x: float, z: float) -> float:
        cols, rows = dem_info["cols"], dem_info["rows"]
        u = max(0.0, min(1.0, (x - dem_info["minX"]) / (dem_info["maxX"] - dem_info["minX"])))
        v = max(0.0, min(1.0, (z - dem_info["minZ"]) / (dem_info["maxZ"] - dem_info["minZ"])))
        fx, fz = u * (cols - 1), v * (rows - 1)
        c0, r0 = int(math.floor(fx)), int(math.floor(fz))
        c1, r1 = min(c0 + 1, cols - 1), min(r0 + 1, rows - 1)
        tx, tz = fx - c0, fz - r0
        h0 = abs_grid[r0 * cols + c0] * (1 - tx) + abs_grid[r0 * cols + c1] * tx
        h1 = abs_grid[r1 * cols + c0] * (1 - tx) + abs_grid[r1 * cols + c1] * tx
        return (h0 * (1 - tz) + h1 * tz) - dem_info["minElev"]

    # Build spatial index of OSM buildings for 1-to-1 matching
    b_entries = []
    b_grid: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for idx, b in enumerate(data["buildings"]):
        b.pop("lod2", None)
        poly = b.get("p", [])
        if len(poly) < 3:
            continue
        cx = sum(p[0] for p in poly) / len(poly)
        cz = sum(p[1] for p in poly) / len(poly)
        min_gy = min(sample_dem_rel(p[0], p[1]) for p in poly)
        ent = {"idx": idx, "b": b, "cx": cx, "cz": cz, "min_gy": min_gy, "used": False}
        b_entries.append(ent)
        b_grid[(math.floor(cx / 20.0), math.floor(cz / 20.0))].append(ent)

    def claim_nearest_building(cx: float, cz: float, max_dist: float = 14.0):
        gx, gz = math.floor(cx / 20.0), math.floor(cz / 20.0)
        best = None
        best_d2 = max_dist * max_dist
        for ix in range(gx - 1, gx + 2):
            for iz in range(gz - 1, gz + 2):
                for cand in b_grid.get((ix, iz), ()):
                    if cand["used"]:
                        continue
                    d2 = (cand["cx"] - cx) ** 2 + (cand["cz"] - cz) ** 2
                    if d2 < best_d2:
                        best_d2 = d2
                        best = cand
        if best:
            best["used"] = True
        return best

    # Buckets: (kind, paletteIdx, levels, withWindows) -> list of floats [x, y, z, u, v, ...]
    buckets: dict[tuple[int, int, int, int], list[float]] = defaultdict(list)
    matched_count = 0
    tri_count = 0
    roof_tri_count = 0
    wall_tri_count = 0

    min_x, max_x = data["meta"]["minX"], data["meta"]["maxX"]
    min_z, max_z = data["meta"]["minZ"], data["meta"]["maxZ"]

    with tempfile.TemporaryDirectory() as tmpdir:
        lod2_zip = os.path.join(tmpdir, "1810_gml.zip")
        download_file(LOD2_URL, lod2_zip, "GUGiK LoD2 CityGML 3D Budynki (1810)")

        with zipfile.ZipFile(lod2_zip, "r") as zf:
            gml_names = [n for n in zf.namelist() if n.lower().endswith((".gml", ".xml"))]
            print(f"   Plików GML/XML w LoD2: {len(gml_names)}")
            for name in gml_names:
                with zf.open(name) as f:
                    head = f.read(2048).decode("utf-8", errors="ignore")
                    if "<gml:lowerCorner>" in head and "<gml:upperCorner>" in head:
                        try:
                            lc = head.split("<gml:lowerCorner>", 1)[1].split("<", 1)[0].split()
                            uc = head.split("<gml:upperCorner>", 1)[1].split("<", 1)[0].split()
                            e0, n0 = normalize_en(float(lc[0]), float(lc[1]))
                            e1, n1 = normalize_en(float(uc[0]), float(uc[1]))
                            lat0_t, lon0_t = epsg2180_to_wgs84(min(e0, e1), min(n0, n1))
                            lat1_t, lon1_t = epsg2180_to_wgs84(max(e0, e1), max(n0, n1))
                            x0, z1 = to_xz(lat0_t, lon0_t)
                            x1, z0 = to_xz(lat1_t, lon1_t)
                            if x1 < min_x - 100 or x0 > max_x + 100 or z1 < min_z - 100 or z0 > max_z + 100:
                                continue
                        except Exception:
                            pass

                with zf.open(name) as f:
                    in_building = False
                    b_depth = 0
                    depth = 0
                    surface_mode = None  # 'roof' | 'wall' | 'ground'
                    in_exterior = False
                    roof_rings: list[list[tuple[float, float, float]]] = []
                    wall_rings: list[list[tuple[float, float, float]]] = []
                    ground_zs: list[float] = []
                    ring_pts: list[tuple[float, float, float]] = []

                    for event, elem in ET.iterparse(f, events=("start", "end")):
                        tag = local_tag(elem.tag)
                        if event == "start":
                            depth += 1
                            if tag == "Building" and not in_building:
                                in_building = True
                                b_depth = depth
                                surface_mode = None
                                in_exterior = False
                                roof_rings = []
                                wall_rings = []
                                ground_zs = []
                                ring_pts = []
                            elif in_building:
                                if tag == "RoofSurface":
                                    surface_mode = "roof"
                                elif tag == "WallSurface":
                                    surface_mode = "wall"
                                elif tag == "GroundSurface":
                                    surface_mode = "ground"
                                elif tag == "exterior":
                                    in_exterior = True
                                elif tag == "LinearRing" and in_exterior:
                                    ring_pts = []
                        else:
                            if in_building:
                                txt = elem.text.strip() if elem.text else ""
                                if tag in ("pos", "posList") and txt and surface_mode:
                                    pts = parse_coords_3d(txt)
                                    if surface_mode == "ground":
                                        for _, _, zv in pts:
                                            ground_zs.append(zv)
                                    elif in_exterior:
                                        ring_pts.extend(pts)
                                elif tag == "LinearRing" and in_exterior and len(ring_pts) >= 3:
                                    if surface_mode == "roof":
                                        roof_rings.append(ring_pts)
                                    elif surface_mode == "wall":
                                        wall_rings.append(ring_pts)
                                    ring_pts = []
                                elif tag == "exterior":
                                    in_exterior = False
                                elif tag in ("RoofSurface", "WallSurface", "GroundSurface"):
                                    surface_mode = None

                            if tag == "Building" and in_building and depth == b_depth:
                                in_building = False
                                if roof_rings and wall_rings:
                                    all_en = [p for r in roof_rings for p in r]
                                    avg_e = sum(p[0] for p in all_en) / len(all_en)
                                    avg_n = sum(p[1] for p in all_en) / len(all_en)
                                    lat, lon = epsg2180_to_wgs84(avg_e, avg_n)
                                    cx, cz = to_xz(lat, lon)
                                    if point_in_polygon(cx, cz, boundary):
                                        hit = claim_nearest_building(cx, cz, 14.0)
                                        if hit is not None:
                                            b = hit["b"]
                                            idx = hit["idx"]
                                            eave_h = max(2.6, min(20.0, b.get("h", 4.5)))

                                            # Convert all raw LoD2 rings to (px, pz, raw_z) FIRST
                                            raw_wall_rings = []
                                            for ring in wall_rings:
                                                r_pts = []
                                                for e, north, vz in ring:
                                                    la, lo = epsg2180_to_wgs84(e, north)
                                                    px, pz = to_xz(la, lo)
                                                    r_pts.append((px, pz, vz))
                                                raw_wall_rings.append(r_pts)

                                            raw_roof_rings = []
                                            for ring in roof_rings:
                                                r_pts = []
                                                for e, north, vz in ring:
                                                    la, lo = epsg2180_to_wgs84(e, north)
                                                    px, pz = to_xz(la, lo)
                                                    r_pts.append((px, pz, vz))
                                                raw_roof_rings.append(r_pts)

                                            # Use ACTUAL wall vertices for base Z (NEVER ground_zs outliers!)
                                            all_wall_raw = [p for r in raw_wall_rings for p in r]
                                            all_roof_raw = [p for r in raw_roof_rings for p in r]
                                            if not all_wall_raw or not all_roof_raw:
                                                elem.clear()
                                                depth -= 1
                                                continue
                                            gml_base_z = min(p[2] for p in all_wall_raw)
                                            max_roof_z = max(p[2] for p in all_roof_raw)
                                            bldg_h = max_roof_z - gml_base_z
                                            # Reject corrupt/floating CityGML shells -> procedural fallback renders them
                                            if bldg_h < 1.8 or bldg_h > 26.0:
                                                elem.clear()
                                                depth -= 1
                                                continue

                                            # Sample NMT DEM directly at the ACTUAL LoD2 vertices (not distant OSM footprint!)
                                            lod2_min_dem = min(
                                                sample_dem_rel(p[0], p[1])
                                                for p in (all_wall_raw + all_roof_raw)
                                            )
                                            anchor_y = lod2_min_dem - 0.15
                                            skirt_y = lod2_min_dem - 3.6

                                            is_out = (
                                                b["t"] in ("outbuilding", "stable", "farm_auxiliary", "garage", "shed", "roof")
                                                or b["h"] < 3.4
                                            )
                                            wall_idx = (5 if idx % 3 == 0 else idx % 5) if is_out else (idx % 5)
                                            lv = max(1, min(3, b.get("lv") or (2 if b["h"] >= 6.2 else 1)))
                                            win_floors = 1 if is_out else lv
                                            with_win = 0 if is_out else 1
                                            is_flat = b.get("rf") == "flat"
                                            rc_val = b.get("rc")
                                            if rc_val is not None:
                                                roof_idx = max(0, min(6, int(rc_val)))
                                            else:
                                                roof_idx = 6 if (is_out and idx % 6 == 0) else (idx % 4)

                                            w_buf = buckets[(0, wall_idx, win_floors, with_win)]
                                            r_buf = buckets[(2 if is_flat else 1, 0 if is_flat else roof_idx, 0, 0)]

                                            # Build anchored wall rings with deep buried foundation skirts
                                            conv_wall_rings = []
                                            for ring in raw_wall_rings:
                                                ring_min_z = min(p[2] for p in ring)
                                                near_ground = ring_min_z <= gml_base_z + 0.9
                                                c_pts = []
                                                for px, pz, vz in ring:
                                                    if near_ground and vz <= ring_min_z + 0.55:
                                                        py = skirt_y
                                                    else:
                                                        py = anchor_y + (vz - gml_base_z)
                                                    c_pts.append((px, py, pz))
                                                conv_wall_rings.append(c_pts)

                                            # Estimate horizontal centroid for outward winding check
                                            all_w_pts = [p for r in conv_wall_rings for p in r]
                                            wc_x = sum(p[0] for p in all_w_pts) / len(all_w_pts)
                                            wc_z = sum(p[2] for p in all_w_pts) / len(all_w_pts)

                                            for pts3 in conv_wall_rings:
                                                tris = triangulate_3d_ring(pts3)
                                                if not tris:
                                                    continue
                                                nrm = newell_normal(pts3)
                                                h_len = math.hypot(nrm[0], nrm[2])
                                                u_dir = (-nrm[2] / h_len, 0.0, nrm[0] / h_len) if h_len > 1e-4 else (1.0, 0.0, 0.0)
                                                p0 = pts3[0]
                                                for i0, i1, i2 in tris:
                                                    a, bp, c = pts3[i0], pts3[i1], pts3[i2]
                                                    tn = vcross(vsub(bp, a), vsub(c, a))
                                                    mx = (a[0] + bp[0] + c[0]) / 3.0 - wc_x
                                                    mz = (a[2] + bp[2] + c[2]) / 3.0 - wc_z
                                                    if tn[0] * mx + tn[2] * mz < 0:
                                                        bp, c = c, bp
                                                    for v in (a, bp, c):
                                                        u = ((v[0] - p0[0]) * u_dir[0] + (v[2] - p0[2]) * u_dir[2]) / 8.5
                                                        vv = max(0.0, min(1.0, (v[1] - anchor_y) / max(3.0, eave_h)))
                                                        w_buf.extend((v[0], v[1], v[2], u, vv))
                                                    wall_tri_count += 1
                                                    tri_count += 1

                                            # Anchor roofs relative to exact same anchor_y / gml_base_z
                                            for ring in raw_roof_rings:
                                                c_pts = [
                                                    (px, anchor_y + (vz - gml_base_z), pz)
                                                    for px, pz, vz in ring
                                                ]
                                                tris = triangulate_3d_ring(c_pts)
                                                if not tris:
                                                    continue
                                                rn = newell_normal(c_pts)
                                                if rn[1] < 0:
                                                    rn = (-rn[0], -rn[1], -rn[2])
                                                h_len = math.hypot(rn[0], rn[2])
                                                if h_len > 0.02:
                                                    u_ax = vnorm((-rn[2], 0.0, rn[0]))
                                                    v_ax = vnorm(vcross(rn, u_ax))
                                                else:
                                                    u_ax = (1.0, 0.0, 0.0)
                                                    v_ax = (0.0, 0.0, 1.0)
                                                p0 = c_pts[0]
                                                for i0, i1, i2 in tris:
                                                    a, bp, c = c_pts[i0], c_pts[i1], c_pts[i2]
                                                    tn = vcross(vsub(bp, a), vsub(c, a))
                                                    if tn[1] < 0:
                                                        bp, c = c, bp
                                                    for v in (a, bp, c):
                                                        d = vsub(v, p0)
                                                        u = vdot(d, u_ax) / 3.8
                                                        vv = vdot(d, v_ax) / 3.4
                                                        r_buf.extend((v[0], v[1], v[2], u, vv))
                                                    roof_tri_count += 1
                                                    tri_count += 1

                                            b["lod2"] = 1
                                            matched_count += 1
                                elem.clear()
                            elif not in_building and depth <= 2:
                                elem.clear()
                            depth -= 1

    # Write binary lod2_mesh.bin
    out_path = os.path.abspath("public/data/lod2_mesh.bin")
    non_empty = [(k, v) for k, v in buckets.items() if len(v) >= 15]
    with open(out_path, "wb") as f:
        f.write(b"LOD2")
        f.write(struct.pack("<I", len(non_empty)))
        for (kind, pal_idx, levels, with_win), floats in non_empty:
            vert_count = len(floats) // 5
            f.write(struct.pack("<BBBBI", kind, pal_idx, levels, with_win, vert_count))
            f.write(struct.pack(f"<{len(floats)}f", *floats))

    size_mb = os.path.getsize(out_path) / (1024 * 1024)
    data["meta"]["stats"]["lod2Meshes"] = matched_count
    print(f"   LoD2 triangulacja: {matched_count} budynków, {wall_tri_count} trójkątów ścian, {roof_tri_count} trójkątów dachów, plik={size_mb:.2f} MB")
    return matched_count, tri_count


def main() -> None:
    data_path = os.path.abspath("public/data/markowa.json")
    with open(data_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    lat0 = data["meta"]["lat0"]
    lon0 = data["meta"]["lon0"]
    m_lat = 111320.0
    m_lon = 111320.0 * math.cos(math.radians(lat0))

    def to_xz(lat: float, lon: float) -> tuple[float, float]:
        return (lon - lon0) * m_lon, -(lat - lat0) * m_lat

    # Verify exact EPSG:2180 round-trip
    te, tn = wgs84_to_epsg2180(lat0, lon0)
    rlat, rlon = epsg2180_to_wgs84(te, tn)
    err_m = math.hypot((rlat - lat0) * m_lat, (rlon - lon0) * m_lon)
    print(f"Test round-trip EPSG:2180 ({lat0}, {lon0}) -> ({te:.2f}, {tn:.2f}) -> błąd={err_m:.5f} m")
    if err_m >= 0.05:
        raise RuntimeError(f"Round-trip EPSG:2180 przekroczył 0.05 m: {err_m}")

    boundary = data["boundary"]
    if "--lod2-only" in sys.argv:
        e = data["elevation"]
        dem_path = os.path.abspath("public/data/dem_markowa.bin")
        with open(dem_path, "rb") as df:
            raw_dem = df.read()
        cols = e["demCols"]
        rows = e["demRows"]
        scale = e["demScale"]
        q = struct.unpack(f"<{cols * rows}H", raw_dem)
        abs_grid = [e["minElev"] + v / scale for v in q]
        dem_info = {
            "cols": cols,
            "rows": rows,
            "minX": e["minX"],
            "maxX": e["maxX"],
            "minZ": e["minZ"],
            "maxZ": e["maxZ"],
            "minElev": e["minElev"],
        }
        print(f"Tryb --lod2-only: wczytano istniejący DEM {cols}x{rows} z {dem_path}")
        enrich_lod2_meshes(data, to_xz, boundary, abs_grid, dem_info)
    else:
        enrich_prg_addresses(data, to_xz, boundary)
        abs_grid, dem_info = enrich_nmt_dem(data, lat0, lon0, m_lat, m_lon, boundary)
        enrich_lod2_meshes(data, to_xz, boundary, abs_grid, dem_info)

    with open(data_path, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    print(f"Zapisano zaktualizowany {data_path} ({os.path.getsize(data_path) / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
