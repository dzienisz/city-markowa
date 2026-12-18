#!/usr/bin/env python3
"""
Wzbogaca public/data/markowa.json o oficjalne polskie dane GUGiK:
1. Modele 3D budynków LoD2 (CityGML 1810_gml.zip) - realne wysokości okapu, wysokości dachów, kształty dachów, kondygnacje.
2. BDOT10k (1810_SHP.zip) - ciągi piesze/chodniki (OT_SKRP_L) oraz zapasowa liczba kondygnacji budynków (OT_BUBD_A).
Ściśle przycięte do wielokąta granicy wsi Markowa.
"""

import json
import math
import os
import shutil
import struct
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter

LOD2_URL = "https://opendata.geoportal.gov.pl/InneDane/Budynki3D/LOD2/1810_gml.zip"
BDOT_URL = "https://opendata.geoportal.gov.pl/bdot10k/schemat2021/SHP/18/1810_SHP.zip"


def epsg2180_to_wgs84(easting: float, northing: float) -> tuple[float, float]:
    """Exact inverse Transverse Mercator for PUWG 1992 (EPSG:2180, GRS80)."""
    a = 6378137.0
    f = 1.0 / 298.257222101
    e2 = 2.0 * f - f * f
    ep2 = e2 / (1.0 - e2)
    k0 = 0.9993
    lon0 = math.radians(19.0)
    fe = 500000.0
    fn = -5300000.0

    x = easting - fe
    y = northing - fn
    M = y / k0

    e1 = (1.0 - math.sqrt(1.0 - e2)) / (1.0 + math.sqrt(1.0 - e2))
    mu = M / (
        a * (1.0 - e2 / 4.0 - 3.0 * e2**2 / 64.0 - 5.0 * e2**3 / 256.0)
    )

    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * e1**3 / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1**2 / 16.0 - 55.0 * e1**4 / 32.0) * math.sin(4.0 * mu)
        + (151.0 * e1**3 / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * e1**4 / 512.0) * math.sin(8.0 * mu)
    )

    sin_phi1 = math.sin(phi1)
    cos_phi1 = math.cos(phi1)
    tan_phi1 = math.tan(phi1)

    N1 = a / math.sqrt(1.0 - e2 * sin_phi1 * sin_phi1)
    T1 = tan_phi1 * tan_phi1
    C1 = ep2 * cos_phi1 * cos_phi1
    R1 = a * (1.0 - e2) / ((1.0 - e2 * sin_phi1 * sin_phi1) ** 1.5)
    D = x / (N1 * k0)

    lat = phi1 - (N1 * tan_phi1 / R1) * (
        D * D / 2.0
        - (5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * ep2) * (D**4) / 24.0
        + (61.0 + 90.0 * T1 + 298.0 * C1 + 45.0 * T1 * T1 - 252.0 * ep2 - 3.0 * C1 * C1)
        * (D**6)
        / 720.0
    )

    lon = lon0 + (
        D
        - (1.0 + 2.0 * T1 + C1) * (D**3) / 6.0
        + (5.0 - 2.0 * C1 + 28.0 * T1 - 3.0 * C1 * C1 + 8.0 * ep2 + 24.0 * T1 * T1)
        * (D**5)
        / 120.0
    ) / cos_phi1

    return math.degrees(lat), math.degrees(lon)


def normalize_en(val1: float, val2: float) -> tuple[float, float]:
    """
    Auto-detects PUWG 1992 axis order for Powiat Łańcucki / Markowa:
    Easting is ~725000..755000, Northing is ~230000..265000.
    """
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


def download_file(url: str, dest: str, label: str) -> None:
    print(f"Pobieranie {label}: {url} ...")
    req = urllib.request.Request(url, headers={"User-Agent": "city-markowa-3d/1.0"})
    with urllib.request.urlopen(req, timeout=240) as resp, open(dest, "wb") as out:
        shutil.copyfileobj(resp, out)
    size_mb = os.path.getsize(dest) / (1024 * 1024)
    print(f"   Pobrano {label}: {size_mb:.2f} MB")


def map_roof_type(code: str | None) -> str:
    if not code:
        return "gable"
    c = code.strip()
    if c == "1000":
        return "flat"
    if c in ("1010", "1020", "1110"):
        return "shed"
    if c in ("1040", "1060", "1120"):
        return "hipped"
    if c in ("1070", "1090"):
        return "pyramidal"
    return "gable"  # 1030, 1050, 1080, 1130 etc.


def local_tag(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def parse_coords_3d(text: str) -> list[tuple[float, float, float]]:
    if not text:
        return []
    nums = text.split()
    out = []
    n = len(nums) - (len(nums) % 3)
    for i in range(0, n, 3):
        v1 = float(nums[i])
        v2 = float(nums[i + 1])
        vz = float(nums[i + 2])
        e, north = normalize_en(v1, v2)
        out.append((e, north, vz))
    return out


def extract_lod2_buildings(
    gml_zip_path: str,
    to_xz,
    boundary: list[list[float]],
    min_x: float,
    max_x: float,
    min_z: float,
    max_z: float,
) -> list[dict]:
    results = []
    with zipfile.ZipFile(gml_zip_path, "r") as zf:
        gml_names = [n for n in zf.namelist() if n.lower().endswith((".gml", ".xml"))]
        print(f"   Pliki GML/XML w archiwum LoD2: {len(gml_names)}")
        skipped_tiles = 0
        for name in gml_names:
            with zf.open(name) as f:
                # Quick envelope check on first 2KB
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
                            skipped_tiles += 1
                            continue
                    except Exception:
                        pass

            with zf.open(name) as f:
                in_building = False
                in_roof = False
                in_ground = False
                b_depth = 0
                depth = 0

                measured_h = None
                storeys = None
                roof_code = None
                roof_pts = []
                ground_zs = []
                all_zs = []
                all_xy = []

                for event, elem in ET.iterparse(f, events=("start", "end")):
                    tag = local_tag(elem.tag)
                    if event == "start":
                        depth += 1
                        if tag == "Building" and not in_building:
                            in_building = True
                            b_depth = depth
                            measured_h = None
                            storeys = None
                            roof_code = None
                            roof_pts = []
                            ground_zs = []
                            all_zs = []
                            all_xy = []
                        elif in_building:
                            if tag == "RoofSurface":
                                in_roof = True
                            elif tag == "GroundSurface":
                                in_ground = True
                    else:
                        if in_building:
                            txt = elem.text.strip() if elem.text else ""
                            if tag == "measuredHeight" and txt:
                                try:
                                    measured_h = float(txt)
                                except ValueError:
                                    pass
                            elif tag == "storeysAboveGround" and txt:
                                try:
                                    storeys = int(float(txt))
                                except ValueError:
                                    pass
                            elif tag == "roofType" and txt:
                                roof_code = txt
                            elif tag in ("pos", "posList") and txt:
                                pts = parse_coords_3d(txt)
                                for e, north, zval in pts:
                                    all_zs.append(zval)
                                    all_xy.append((e, north))
                                    if in_roof:
                                        roof_pts.append((e, north, zval))
                                    elif in_ground:
                                        ground_zs.append(zval)
                            elif tag == "RoofSurface":
                                in_roof = False
                            elif tag == "GroundSurface":
                                in_ground = False

                        if tag == "Building" and in_building and depth == b_depth:
                            in_building = False
                            src_xy = roof_pts if roof_pts else [(e, n, z) for (e, n), z in zip(all_xy, all_zs)]
                            if src_xy and all_zs:
                                avg_e = sum(p[0] for p in src_xy) / len(src_xy)
                                avg_n = sum(p[1] for p in src_xy) / len(src_xy)
                                lat, lon = epsg2180_to_wgs84(avg_e, avg_n)
                                cx, cz = to_xz(lat, lon)
                                if point_in_polygon(cx, cz, boundary):
                                    g_z = min(ground_zs) if ground_zs else min(all_zs)
                                    if roof_pts:
                                        min_rz = min(p[2] for p in roof_pts)
                                        max_rz = max(p[2] for p in roof_pts)
                                    elif measured_h is not None:
                                        min_rz = g_z + max(2.6, measured_h * 0.72)
                                        max_rz = g_z + measured_h
                                    else:
                                        min_rz = max(all_zs) - 1.5
                                        max_rz = max(all_zs)

                                    eave_h = max(2.4, min(20.0, min_rz - g_z))
                                    roof_rise = max(0.0, min(9.0, max_rz - min_rz))
                                    rf = map_roof_type(roof_code)
                                    if roof_rise < 0.35:
                                        rf = "flat"
                                        roof_rise = 0.0
                                    lv = storeys
                                    if lv is None or lv < 1:
                                        lv = max(1, min(3, round(eave_h / 3.1)))
                                    else:
                                        lv = max(1, min(4, lv))

                                    results.append(
                                        {
                                            "x": cx,
                                            "z": cz,
                                            "h": round(eave_h, 1),
                                            "rh": round(roof_rise, 1),
                                            "rf": rf,
                                            "lv": lv,
                                        }
                                    )
                            elem.clear()
                        elif not in_building and depth <= 2:
                            elem.clear()
                        depth -= 1
        print(f"   Pominięto {skipped_tiles} kafelków LoD2 poza granicą Markowej.")
    return results


def parse_dbf_records(dbf_bytes: bytes) -> list[dict]:
    if len(dbf_bytes) < 32:
        return []
    num_records, header_len, record_len = struct.unpack("<IHH", dbf_bytes[4:12])
    fields = []
    pos = 32
    while pos < header_len - 1:
        if dbf_bytes[pos] == 0x0D:
            break
        name = dbf_bytes[pos : pos + 11].split(b"\x00", 1)[0].decode("ascii", errors="ignore")
        ftype = chr(dbf_bytes[pos + 11])
        flen = dbf_bytes[pos + 16]
        keep = "KOND" in name.upper()
        fields.append((name, ftype, flen, keep))
        pos += 32

    records = []
    rec_start = header_len
    for i in range(num_records):
        offset = rec_start + i * record_len
        if offset + record_len > len(dbf_bytes):
            break
        rec_bytes = dbf_bytes[offset : offset + record_len]
        if rec_bytes[0] == 0x2A:
            records.append({})
            continue
        cursor = 1
        row = {}
        for name, _ftype, flen, keep in fields:
            if keep:
                raw = rec_bytes[cursor : cursor + flen]
                row["kond"] = raw.decode("utf-8", errors="ignore").strip()
            cursor += flen
        records.append(row)
    return records


def parse_shp_polylines(shp_bytes: bytes, to_xz, boundary: list[list[float]]) -> list[dict]:
    polylines = []
    pos = 100
    total = len(shp_bytes)
    while pos + 8 <= total:
        _rec_num, content_words = struct.unpack(">II", shp_bytes[pos : pos + 8])
        pos += 8
        content_len = content_words * 2
        if pos + content_len > total or content_len < 4:
            break
        rec = shp_bytes[pos : pos + content_len]
        pos += content_len

        shape_type = struct.unpack("<I", rec[0:4])[0]
        if shape_type not in (3, 13, 23) or len(rec) < 44:
            continue
        num_parts, num_points = struct.unpack("<II", rec[36:44])
        parts_end = 44 + 4 * num_parts
        pts_end = parts_end + 16 * num_points
        if pts_end > len(rec):
            continue
        parts = list(struct.unpack(f"<{num_parts}I", rec[44:parts_end]))
        parts.append(num_points)

        pts = []
        for i in range(num_points):
            px, py = struct.unpack("<dd", rec[parts_end + i * 16 : parts_end + (i + 1) * 16])
            e, north = normalize_en(px, py)
            lat, lon = epsg2180_to_wgs84(e, north)
            x, z = to_xz(lat, lon)
            pts.append([round(x, 1), round(z, 1)])

        for p_idx in range(num_parts):
            seg = pts[parts[p_idx] : parts[p_idx + 1]]
            if len(seg) < 2:
                continue
            inside_pts = [pt for pt in seg if point_in_polygon(pt[0], pt[1], boundary)]
            if len(inside_pts) >= 2:
                polylines.append({"p": seg, "w": 2.0})
    return polylines


def parse_shp_polygons_centroids(
    shp_bytes: bytes,
    dbf_records: list[dict],
    to_xz,
    boundary: list[list[float]],
) -> list[dict]:
    out = []
    pos = 100
    total = len(shp_bytes)
    rec_idx = 0
    while pos + 8 <= total:
        _rec_num, content_words = struct.unpack(">II", shp_bytes[pos : pos + 8])
        pos += 8
        content_len = content_words * 2
        if pos + content_len > total or content_len < 4:
            break
        rec = shp_bytes[pos : pos + content_len]
        pos += content_len
        attrs = dbf_records[rec_idx] if rec_idx < len(dbf_records) else {}
        rec_idx += 1

        shape_type = struct.unpack("<I", rec[0:4])[0]
        if shape_type not in (5, 15, 25) or len(rec) < 44:
            continue
        num_parts, num_points = struct.unpack("<II", rec[36:44])
        parts_end = 44 + 4 * num_parts
        pts_end = parts_end + 16 * num_points
        if pts_end > len(rec) or num_points < 3:
            continue
        first_end = struct.unpack("<I", rec[48:52])[0] if num_parts > 1 else num_points
        n_ring = max(3, min(first_end, num_points))
        sx = 0.0
        sz = 0.0
        for i in range(n_ring):
            px, py = struct.unpack("<dd", rec[parts_end + i * 16 : parts_end + (i + 1) * 16])
            e, north = normalize_en(px, py)
            lat, lon = epsg2180_to_wgs84(e, north)
            x, z = to_xz(lat, lon)
            sx += x
            sz += z
        cx = sx / n_ring
        cz = sz / n_ring
        if not point_in_polygon(cx, cz, boundary):
            continue

        lv_raw = attrs.get("kond", "")
        try:
            lv = int(float(lv_raw))
        except ValueError:
            lv = 0
        if lv >= 1:
            out.append({"x": cx, "z": cz, "lv": max(1, min(4, lv))})
    return out


def build_spatial_index(items: list[dict], cell_size: float = 20.0) -> dict[tuple[int, int], list[dict]]:
    grid: dict[tuple[int, int], list[dict]] = {}
    for it in items:
        key = (math.floor(it["x"] / cell_size), math.floor(it["z"] / cell_size))
        grid.setdefault(key, []).append(it)
    return grid


def find_nearest(
    grid: dict[tuple[int, int], list[dict]],
    x: float,
    z: float,
    max_dist: float = 14.0,
    cell_size: float = 20.0,
) -> dict | None:
    gx = math.floor(x / cell_size)
    gz = math.floor(z / cell_size)
    best = None
    best_d2 = max_dist * max_dist
    for ix in range(gx - 1, gx + 2):
        for iz in range(gz - 1, gz + 2):
            for cand in grid.get((ix, iz), ()):
                d2 = (cand["x"] - x) ** 2 + (cand["z"] - z) ** 2
                if d2 < best_d2:
                    best_d2 = d2
                    best = cand
    return best


def main() -> None:
    data_path = os.path.abspath("public/data/markowa.json")
    with open(data_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    lat0 = data["meta"]["lat0"]
    lon0 = data["meta"]["lon0"]
    cos_lat0 = math.cos(math.radians(lat0))
    m_lat = 111320.0
    m_lon = 111320.0 * cos_lat0

    def to_xz(lat: float, lon: float) -> tuple[float, float]:
        return (lon - lon0) * m_lon, -(lat - lat0) * m_lat

    t_lat, t_lon = epsg2180_to_wgs84(737300.0, 244800.0)
    tx, tz = to_xz(t_lat, t_lon)
    print(f"Test projekcji EPSG:2180 (737300, 244800) -> lat={t_lat:.5f}, lon={t_lon:.5f}, x={tx:.1f}m, z={tz:.1f}m")
    if not (49.95 < t_lat < 50.10 and 22.20 < t_lon < 22.42):
        raise RuntimeError(f"Projekcja EPSG:2180 nie przeszła testu kontrolnego: {t_lat}, {t_lon}")

    boundary = data["boundary"]
    min_x = data["meta"]["minX"]
    max_x = data["meta"]["maxX"]
    min_z = data["meta"]["minZ"]
    max_z = data["meta"]["maxZ"]

    cache_gml = os.path.join(tempfile.gettempdir(), "markowa_gugik_cache", "1810_gml.zip")

    with tempfile.TemporaryDirectory() as tmpdir:
        if os.path.exists(cache_gml) and os.path.getsize(cache_gml) > 1_000_000:
            lod2_zip = cache_gml
            print(f"Użyto pobranego archiwum LoD2 z pamięci tymczasowej ({os.path.getsize(lod2_zip)/(1024*1024):.2f} MB)")
        else:
            lod2_zip = os.path.join(tmpdir, "1810_gml.zip")
            download_file(LOD2_URL, lod2_zip, "GUGiK LoD2 3D Budynki (1810)")

        lod2_buildings = extract_lod2_buildings(
            lod2_zip, to_xz, boundary, min_x, max_x, min_z, max_z
        )
        print(f"   Wyekstrahowano budynków LoD2 w granicach Markowej: {len(lod2_buildings)}")

        # Clean up temporary cache dir if present
        cache_dir = os.path.join(tempfile.gettempdir(), "markowa_gugik_cache")
        if os.path.exists(cache_dir):
            shutil.rmtree(cache_dir, ignore_errors=True)

        bdot_zip = os.path.join(tmpdir, "1810_SHP.zip")
        download_file(BDOT_URL, bdot_zip, "GUGiK BDOT10k (1810)")
        bdot_sidewalks = []
        bdot_bubd = []
        with zipfile.ZipFile(bdot_zip, "r") as zf:
            names = zf.namelist()
            skrp_shp = next((n for n in names if n.endswith("OT_SKRP_L.shp")), None)
            if skrp_shp:
                bdot_sidewalks = parse_shp_polylines(zf.read(skrp_shp), to_xz, boundary)
            bubd_shp = next((n for n in names if n.endswith("OT_BUBD_A.shp")), None)
            bubd_dbf = next((n for n in names if n.endswith("OT_BUBD_A.dbf")), None)
            if bubd_shp and bubd_dbf:
                dbf_rows = parse_dbf_records(zf.read(bubd_dbf))
                bdot_bubd = parse_shp_polygons_centroids(zf.read(bubd_shp), dbf_rows, to_xz, boundary)

        print(f"   BDOT10k OT_SKRP_L (ciągi piesze w Markowej): {len(bdot_sidewalks)}")
        print(f"   BDOT10k OT_BUBD_A (kondygnacje w Markowej): {len(bdot_bubd)}")

    lod2_grid = build_spatial_index(lod2_buildings, 20.0)
    bubd_grid = build_spatial_index(bdot_bubd, 20.0)

    matched_lod2 = 0
    matched_bdot = 0
    roof_counts = Counter()

    for b in data["buildings"]:
        poly = b.get("p", [])
        if len(poly) < 3:
            continue
        cx = sum(pt[0] for pt in poly) / len(poly)
        cz = sum(pt[1] for pt in poly) / len(poly)

        hit = find_nearest(lod2_grid, cx, cz, max_dist=14.0)
        if hit:
            b["h"] = hit["h"]
            b["rh"] = hit["rh"]
            b["rf"] = hit["rf"]
            b["lv"] = hit["lv"]
            matched_lod2 += 1
            roof_counts[hit["rf"]] += 1
        else:
            b.pop("rh", None)
            b.pop("rf", None)
            bhit = find_nearest(bubd_grid, cx, cz, max_dist=14.0)
            if bhit:
                b["lv"] = bhit["lv"]
                b["h"] = round(max(3.0, bhit["lv"] * 3.1), 1)
                matched_bdot += 1
            else:
                b.pop("lv", None)

    data["sidewalks"] = bdot_sidewalks
    data["meta"]["stats"]["lod2Matched"] = matched_lod2
    data["meta"]["stats"]["sidewalks"] = len(bdot_sidewalks)

    with open(data_path, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)

    print("=== PODSUMOWANIE GUGiK MARKOWA ===")
    print(f"Budynki OSM w Markowej: {len(data['buildings'])}")
    print(f"Dopasowano z GUGiK LoD2 (realne dachy i wysokości LiDAR): {matched_lod2}")
    print(f"Uzupełniono kondygnacje z BDOT10k (fallback): {matched_bdot}")
    print(f"Rozkład dachów LoD2: {dict(roof_counts)}")
    print(f"Chodniki / ciągi piesze BDOT10k w Markowej: {len(bdot_sidewalks)}")


if __name__ == "__main__":
    main()
