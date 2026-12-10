#!/usr/bin/env python3
"""Build data/*.json for indiaciv from the raw downloads in raw/ (see scripts/fetch.py).

Outputs (contracts documented in CONTRIBUTING.md):
  data/world.json      hex grid: owner state, terrain (elevation, relief, land cover), rivers, state list, labels
  data/states.json     one record per state/UT with sourced statistics
  data/cities.json     largest urban agglomerations (UN WUP 2018)
  data/resources.json  power plants (WRI GPPD) and mineral facilities (USGS)
  data/lenses.json     lens definitions (which field, palette, breaks, source)
  data/nation.json     national headline numbers for the top bar
  data/sources.json    every dataset with URL, vintage and licence

Rule: no number is typed in by hand. Every figure is read from a file in raw/.
"""
import json, math, os, re, html, csv, glob, collections
import numpy as np
import shapefile
import shapely
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, Point
from shapely.ops import transform, unary_union, polylabel
import warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
OUT = os.path.join(ROOT, "data")
os.makedirs(OUT, exist_ok=True)

HEX_R = 16.0      # hex circumradius in km (world units are km)
MARGIN = 260.0    # km of neighbouring land/sea drawn around India

# ---------------------------------------------------------------- projection
# Lambert conformal conic (sphere) with the standard parallels used for India-wide maps.
RE_KM = 6371.0
LAT1, LAT2, LAT0, LON0 = map(math.radians, (12.472944, 35.172806, 24.0, 80.0))
_n = math.log(math.cos(LAT1) / math.cos(LAT2)) / math.log(math.tan(math.pi / 4 + LAT2 / 2) / math.tan(math.pi / 4 + LAT1 / 2))
_F = math.cos(LAT1) * math.tan(math.pi / 4 + LAT1 / 2) ** _n / _n
_rho0 = RE_KM * _F / math.tan(math.pi / 4 + LAT0 / 2) ** _n


def lcc(lon, lat):
    lon = np.radians(np.asarray(lon, float)); lat = np.radians(np.asarray(lat, float))
    rho = RE_KM * _F / np.tan(np.pi / 4 + lat / 2) ** _n
    th = _n * (lon - LON0)
    return rho * np.sin(th), _rho0 - rho * np.cos(th)


def lcc_inv(x, y):
    x = np.asarray(x, float); y = np.asarray(y, float)
    dy = _rho0 - y
    rho = np.sign(_n) * np.sqrt(x * x + dy * dy)
    th = np.arctan2(x, dy)
    lat = 2 * np.arctan((RE_KM * _F / rho) ** (1 / _n)) - np.pi / 2
    lon = th / _n + LON0
    return np.degrees(lon), np.degrees(lat)


def proj_geom(g):
    return transform(lambda x, y, z=None: lcc(x, y), g)


def geodesic_area_km2(g):
    """Area via the sinusoidal (equal-area) projection centred on the shape."""
    lon0 = g.centroid.x
    def f(x, y, z=None):
        x = np.asarray(x); y = np.asarray(y)
        return (RE_KM * np.radians(x - lon0) * np.cos(np.radians(y)), RE_KM * np.radians(y))
    return transform(f, g).area

# ---------------------------------------------------------------- helpers

def norm(name):
    s = name.lower().replace("&", " and ").replace("*", "")
    s = re.sub(r"\bislands?\b", "", s)
    s = re.sub(r"\bnct of\b", "", s)
    s = s.replace("orissa", "odisha").replace("pondicherry", "puducherry").replace("uttaranchal", "uttarakhand")
    return re.sub(r"[^a-z]", "", s)


def rbi_table(fn):
    """Parse an RBI Handbook HTML table view into {state_name: {year: value}} plus metadata."""
    h = open(os.path.join(RAW, fn), encoding="utf8", errors="ignore").read()
    rows = [[html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
            for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", h, re.S)]
    title = next((r[0] for r in rows if r and r[0].startswith("Table ")), fn)
    date = next((r[0].replace("Date : ", "") for r in rows if r and r[0].startswith("Date :")), "")
    unit = next((r[0].strip("()") for r in rows if len(r) == 1 and r[0].startswith("(") and "kb" not in r[0]), "")
    notes = next((r[0] for r in rows if r and ("Source:" in r[0] or "Not Available" in r[0])), "")
    years, data = [], collections.defaultdict(dict)
    yr = re.compile(r"^\d{4}(-\d{2})?$")
    for r in rows:
        cells = [c.rstrip("*").strip() if yr.match(c.rstrip("*").strip()) else c for c in r if c != ""]
        ys = [c for c in cells if yr.match(c)]
        if len(ys) >= 3:
            years = ys
            continue
        if years and len(cells) >= 2 and not yr.match(cells[0]) and cells[0] not in ("State/Union Territory",):
            vals = cells[1:]
            if len(vals) < len(years):
                continue
            vals = vals[-len(years):]
            for y, v in zip(years, vals):
                v = v.replace(",", "").strip()
                try:
                    data[cells[0]][y] = float(v)
                except ValueError:
                    pass
    return dict(title=title, date=date, unit=unit, notes=notes, data=data)


def latest(series, prefer=None):
    """(year, value) for the preferred year if present, else the most recent year with data."""
    if not series:
        return None, None
    if prefer and prefer in series:
        return prefer, series[prefer]
    y = sorted(series)[-1]
    return y, series[y]

# ---------------------------------------------------------------- states (Datameet)

ISO = {  # ISO 3166-2:IN subdivision codes
    "andamanandnicobar": "AN", "andhrapradesh": "AP", "arunachalpradesh": "AR", "assam": "AS", "bihar": "BR",
    "chandigarh": "CH", "chhattisgarh": "CT", "dadraandnagarhavelianddamananddiu": "DH", "delhi": "DL", "goa": "GA",
    "gujarat": "GJ", "haryana": "HR", "himachalpradesh": "HP", "jammuandkashmir": "JK", "jharkhand": "JH",
    "karnataka": "KA", "kerala": "KL", "ladakh": "LA", "lakshadweep": "LD", "madhyapradesh": "MP", "maharashtra": "MH",
    "manipur": "MN", "meghalaya": "ML", "mizoram": "MZ", "nagaland": "NL", "odisha": "OR", "puducherry": "PY",
    "punjab": "PB", "rajasthan": "RJ", "sikkim": "SK", "tamilnadu": "TN", "telangana": "TG", "tripura": "TR",
    "uttarpradesh": "UP", "uttarakhand": "UT", "westbengal": "WB",
}
UTS = {"AN", "CH", "DH", "DL", "JK", "LA", "LD", "PY"}
PRETTY = {"Andaman & Nicobar": "Andaman & Nicobar Islands", "Jammu & Kashmir": "Jammu & Kashmir"}

print("states…")
sf = shapefile.Reader(os.path.join(RAW, "Admin2"))
states = []
for rec, shp in zip(sf.records(), sf.shapes()):
    nm = rec["ST_NM"]
    g = shape(shp.__geo_interface__).buffer(0)
    key = norm(nm)
    states.append(dict(key=key, name=PRETTY.get(nm, nm), abbr=ISO[key], geom=g))
states.sort(key=lambda s: s["name"])
for i, s in enumerate(states):
    s["id"] = i
    s["pgeom"] = proj_geom(s["geom"].simplify(0.002))
    s["area_km2"] = geodesic_area_km2(s["geom"])
by_key = {s["key"]: s for s in states}

india_p = unary_union([s["pgeom"] for s in states])
minx, miny, maxx, maxy = india_p.bounds
minx -= MARGIN; miny -= MARGIN; maxx += MARGIN; maxy += MARGIN

# ---------------------------------------------------------------- hex grid (pointy-top, odd rows shifted right)
W = math.sqrt(3) * HEX_R
H = 1.5 * HEX_R
cols = int(math.ceil((maxx - minx) / W)) + 1
rows_n = int(math.ceil((maxy - miny) / H)) + 1
N = cols * rows_n
# world coordinates: x right, y DOWN (screen-like). wx = px - minx ; wy = maxy - py
WORLD_W = cols * W + W / 2
WORLD_H = (rows_n - 1) * H + 2 * HEX_R
ci = np.arange(N) % cols
ri = np.arange(N) // cols
cx = ci * W + W / 2 + (ri % 2) * W / 2
cy = ri * H + HEX_R


def world_to_proj(wx, wy):
    return wx + minx, maxy - wy


def proj_to_world(px, py):
    return px - minx, maxy - py


print(f"grid {cols}x{rows_n} = {N} cells, R={HEX_R} km")

# sample offsets: centre + ring of 6 (0.5R) + ring of 12 (0.88R)
offs = [(0.0, 0.0)]
for k in range(6):
    a = math.radians(60 * k + 30); offs.append((0.5 * HEX_R * math.cos(a), 0.5 * HEX_R * math.sin(a)))
for k in range(12):
    a = math.radians(30 * k); offs.append((0.85 * HEX_R * math.cos(a), 0.85 * HEX_R * math.sin(a)))
offs = np.array(offs)
S = len(offs)
sx = (cx[:, None] + offs[None, :, 0]).ravel()
sy = (cy[:, None] + offs[None, :, 1]).ravel()
spx, spy = world_to_proj(sx, sy)
slon, slat = lcc_inv(spx, spy)

# --- ownership
print("ownership…")
own_votes = np.full((N * S,), -1, np.int16)
for s in states:
    g = s["pgeom"]
    b = g.bounds
    m = (spx >= b[0]) & (spx <= b[2]) & (spy >= b[1]) & (spy <= b[3])
    idx = np.nonzero(m)[0]
    if len(idx):
        inside = shapely.contains_xy(g, spx[idx], spy[idx])
        own_votes[idx[inside]] = s["id"]
own_votes = own_votes.reshape(N, S)
owner = np.full(N, -1, np.int16)
land_frac = (own_votes >= 0).mean(1)
for i in np.nonzero(land_frac >= 0.4)[0]:
    v = own_votes[i][own_votes[i] >= 0]
    owner[i] = np.bincount(v).argmax()
# small islands / tiny UTs: make sure every polygon part above 2 km2 owns the hex under it
for s in states:
    parts = list(s["pgeom"].geoms) if isinstance(s["pgeom"], MultiPolygon) else [s["pgeom"]]
    for p in parts:
        if p.area < 2:
            continue
        rp = p.representative_point()
        wx, wy = proj_to_world(rp.x, rp.y)
        r = int(round((wy - HEX_R) / H)); c = int(round((wx - W / 2 - (r % 2) * W / 2) / W))
        if 0 <= r < rows_n and 0 <= c < cols:
            j = r * cols + c
            if owner[j] < 0 or (owner[j] != s["id"] and (owner == owner[j]).sum() > 3 and (owner == s["id"]).sum() < 3):
                owner[j] = s["id"]

# --- foreign land (Natural Earth countries, everything that is not India)
print("foreign land…")
countries = json.load(open(os.path.join(RAW, "ne_10m_admin_0_countries.geojson")))
foreign = []
bbox_ll = Polygon([(60, 0), (105, 0), (105, 45), (60, 45)])
for f in countries["features"]:
    p = f["properties"]
    if p.get("ADM0_A3") == "IND":
        continue
    g = shape(f["geometry"]).buffer(0)
    if not g.intersects(bbox_ll):
        continue
    g = g.intersection(bbox_ll).simplify(0.01)
    foreign.append(dict(name=p.get("NAME_EN") or p.get("NAME"), pgeom=proj_geom(g)))
fvotes = np.zeros(N * S, bool)
fcountry = np.full(N * S, -1, np.int16)
for k, f in enumerate(foreign):
    g = f["pgeom"]; b = g.bounds
    m = (spx >= b[0]) & (spx <= b[2]) & (spy >= b[1]) & (spy <= b[3])
    idx = np.nonzero(m)[0]
    if len(idx):
        inside = shapely.contains_xy(g, spx[idx], spy[idx])
        fvotes[idx[inside]] = True
        fcountry[idx[inside]] = k
fvotes = fvotes.reshape(N, S); fcountry = fcountry.reshape(N, S)
FOREIGN = -2
for i in np.nonzero((owner < 0) & ((fvotes.mean(1) + land_frac) >= 0.5))[0]:
    owner[i] = FOREIGN

# --- elevation (Terrarium tiles, z6)
print("elevation…")
TZ = 6
tiles = {}
for fn in glob.glob(os.path.join(RAW, "terrain", f"{TZ}_*_*.png")):
    _, x, y = os.path.basename(fn)[:-4].split("_")
    a = np.asarray(Image.open(fn).convert("RGB"), np.float32)
    tiles[(int(x), int(y))] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
n2 = 2 ** TZ
gx = (slon + 180) / 360 * n2
latr = np.radians(slat)
gy = (1 - np.log(np.tan(latr) + 1 / np.cos(latr)) / np.pi) / 2 * n2
elev_s = np.zeros(N * S, np.float32)
tx_, ty_ = gx.astype(int), gy.astype(int)
px_ = np.clip(((gx - tx_) * 256).astype(int), 0, 255); py_ = np.clip(((gy - ty_) * 256).astype(int), 0, 255)
for (x, y), a in tiles.items():
    m = (tx_ == x) & (ty_ == y)
    elev_s[m] = a[py_[m], px_[m]]
elev_s = elev_s.reshape(N, S)
elev = elev_s.mean(1)
elev_max = elev_s.max(1)
elev_min = elev_s.min(1)

# --- land cover (MODIS IGBP 2020 via GIBS)
print("land cover…")
cmap_xml = open(os.path.join(RAW, "igbp_cmap.xml")).read()
entries = re.findall(r'rgb="(\d+),(\d+),(\d+)"[^>]*sourceValue="([\d,]+)"', cmap_xml)
legend = dict(re.findall(r'rgb="([\d,]+)" tooltip="([^"]+)"', cmap_xml))
rgb2cls = {}
for r, g, b, sv in entries:
    rgb2cls[(int(r), int(g), int(b))] = int(sv.split(",")[-1]) if sv != "0,17" else 17
lc_img = np.asarray(Image.open(os.path.join(RAW, "landcover_2020.png")).convert("RGB"))
LH, LW = lc_img.shape[:2]
BB = dict(west=66.0, south=5.5, east=99.0, north=38.0)
lx = np.clip(((slon - BB["west"]) / (BB["east"] - BB["west"]) * LW).astype(int), 0, LW - 1)
ly = np.clip(((BB["north"] - slat) / (BB["north"] - BB["south"]) * LH).astype(int), 0, LH - 1)
pal = np.array(list(rgb2cls.keys()), np.int32); palc = np.array(list(rgb2cls.values()), np.int16)
pix = lc_img[ly, lx].astype(np.int32)
d = ((pix[:, None, :] - pal[None, :, :]) ** 2).sum(2)
cls_s = palc[d.argmin(1)].reshape(N, S)

# Cover groups (our own simplification of the 17 IGBP classes)
COVER = [  # id, key, name, IGBP classes
    (0, "water", "Water", [17]),
    (1, "forest", "Forest", [1, 2, 3, 4, 5]),
    (2, "shrub", "Shrubland", [6, 7]),
    (3, "savanna", "Savanna & woodland", [8, 9]),
    (4, "grass", "Grassland", [10]),
    (5, "wetland", "Wetland", [11]),
    (6, "crop", "Cropland", [12, 14]),
    (7, "urban", "Urban", [13]),
    (8, "snow", "Snow & ice", [15]),
    (9, "barren", "Barren / desert", [16]),
]
igbp2cover = {}
for cid, _, _, ks in COVER:
    for k in ks:
        igbp2cover[k] = cid
cov_s = np.vectorize(lambda k: igbp2cover.get(int(k), 0))(cls_s)
cover = np.zeros(N, np.int8)
pct_forest = np.zeros(N, np.int8); pct_crop = np.zeros(N, np.int8); pct_urban = np.zeros(N, np.int8)
for i in range(N):
    v = cov_s[i]
    land = v[v != 0]
    if owner[i] == -1 and len(land) < S * 0.5:
        cover[i] = 0
        continue
    if len(land) == 0:
        land = v
    bc = np.bincount(land, minlength=10)
    # urban wins when it covers a third of the hex so cities read on the map
    cover[i] = 7 if bc[7] >= len(land) / 3 else bc.argmax()
    pct_forest[i] = round(100 * bc[1] / len(land)); pct_crop[i] = round(100 * bc[6] / len(land)); pct_urban[i] = round(100 * bc[7] / len(land))

# relief from the elevation samples
relief = np.zeros(N, np.int8)
span = elev_max - elev_min
relief[(span >= 250) | (elev >= 600)] = 1                     # hills
relief[(elev_max >= 2000) | ((span >= 900) & (elev >= 800))] = 2  # mountains
relief[(elev >= 4200)] = 3                                    # high Himalaya / Karakoram
land_mask = owner != -1
relief[~land_mask] = 0
cover[(~land_mask)] = 0

# --- rivers (Natural Earth)
print("rivers…")
rv = json.load(open(os.path.join(RAW, "ne_10m_rivers_lake_centerlines.geojson")))
extent_p = Polygon([(minx, miny), (maxx, miny), (maxx, maxy), (minx, maxy)])
rivers = collections.defaultdict(list)
rank = {}
for f in rv["features"]:
    p = f["properties"]
    if p.get("featurecla") not in ("River", "Lake Centerline", "River (Intermittent)"):
        continue
    g = shape(f["geometry"])
    if not g.intersects(bbox_ll):
        continue
    pg = proj_geom(g).intersection(extent_p)
    if pg.is_empty:
        continue
    nm = p.get("name_en") or p.get("name") or ""
    sr = int(p.get("scalerank") or 10)
    if sr > 9:
        continue
    lines = list(pg.geoms) if pg.geom_type.startswith("Multi") or pg.geom_type == "GeometryCollection" else [pg]
    for ln in lines:
        if ln.geom_type != "LineString" or ln.length < 15:
            continue
        ln = ln.simplify(2.5)
        pts = []
        for x, y in ln.coords:
            wx, wy = proj_to_world(x, y)
            pts += [round(wx, 1), round(wy, 1)]
        rivers[(nm, sr)].append(pts)
river_list = [dict(name=nm, rank=sr, lines=ls) for (nm, sr), ls in sorted(rivers.items(), key=lambda kv: kv[0][1])]

# --- state label anchors (pole of inaccessibility-ish: representative point of the largest part)
for s in states:
    g = s["pgeom"]
    big = max(g.geoms, key=lambda p: p.area) if isinstance(g, MultiPolygon) else g
    try:
        lp = polylabel(big, tolerance=5)
    except Exception:  # noqa: BLE001
        lp = big.representative_point()
    s["label"] = [round(v, 1) for v in proj_to_world(lp.x, lp.y)]
    s["hexes"] = int((owner == s["id"]).sum())

# foreign-country labels (largest visible chunk inside the extent)
flabels = []
for f in foreign:
    g = f["pgeom"].intersection(extent_p.buffer(-80))
    if g.is_empty or g.area < 20000:
        continue
    big = max(g.geoms, key=lambda p: p.area) if isinstance(g, MultiPolygon) else g
    lp = polylabel(big, tolerance=10) if big.geom_type == "Polygon" else big.representative_point()
    flabels.append(dict(name=f["name"], x=round(proj_to_world(lp.x, lp.y)[0], 1), y=round(proj_to_world(lp.x, lp.y)[1], 1)))

# ---------------------------------------------------------------- statistics per state
print("statistics…")
import openpyxl
pca_rows = list(openpyxl.load_workbook(os.path.join(RAW, "pca.xlsx"), read_only=True).worksheets[0].iter_rows(values_only=True))
hdr = pca_rows[0]
col = {k: hdr.index(k) for k in ("State", "District", "Level", "Name", "TRU", "TOT_P", "TOT_M", "TOT_F", "P_06", "P_LIT", "M_LIT", "F_LIT", "M_06", "F_06", "TOT_WORK_P")}
census = collections.defaultdict(lambda: collections.Counter())
TELANGANA_2011 = {"532", "533", "534", "535", "536", "537", "538", "539", "540", "541"}  # AP Reorganisation Act 2014
LADAKH_2011 = {"003", "004"}  # Leh (Ladakh), Kargil
FIELDS = ("TOT_P", "TOT_M", "TOT_F", "P_06", "M_06", "F_06", "P_LIT", "M_LIT", "F_LIT", "TOT_WORK_P")
india_census = {}
for r in pca_rows[1:]:
    lvl, tru = r[col["Level"]], r[col["TRU"]]
    vals = {k: r[col[k]] for k in FIELDS}
    if lvl == "India" and tru == "Total":
        india_census = vals
    if lvl == "STATE":
        k = norm(r[col["Name"]])
        if k in ("damananddiu", "dadraandnagarhaveli"):
            k = "dadraandnagarhavelianddamananddiu"
        if k == "andhrapradesh" or k == "jammuandkashmir":
            continue  # rebuilt from districts below
        if tru == "Total":
            for f in FIELDS:
                census[k][f] += vals[f]
        if tru == "Urban":
            census[k]["URBAN_P"] += vals["TOT_P"]
    if lvl == "DISTRICT" and r[col["State"]] in ("28", "01"):
        dist = r[col["District"]]
        if r[col["State"]] == "28":
            k = "telangana" if dist in TELANGANA_2011 else "andhrapradesh"
        else:
            k = "ladakh" if dist in LADAKH_2011 else "jammuandkashmir"
        if tru in ("Total",):
            for f in FIELDS:
                census[k][f] += vals[f]
        if tru == "Urban":
            census[k]["URBAN_P"] += vals["TOT_P"]

T19 = rbi_table("rbi_t19_pc_nsdp.html")
T21 = rbi_table("rbi_t21_gsdp.html")
T99 = rbi_table("rbi_t99_forest.html")
T138 = rbi_table("rbi_t138_pc_power.html")
T140 = rbi_table("rbi_t140_capacity.html")


def rbi_lookup(T, key):
    merged = {}
    for nm, series in T["data"].items():
        k = norm(nm)
        if k == key or (key == "allindia" and k in ("allindia",)):
            merged.update(series)
    if merged:
        return merged
    # combined DNH & DD rows
    if key == "dadraandnagarhavelianddamananddiu":
        for nm, series in T["data"].items():
            if norm(nm) in ("dadraandnagarhavelianddamananddiu", "dadraandnagarhaveliand"):
                return series
    return None


def mode_year(T):
    """Most recent year for which at least 25 states report a value."""
    cnt = collections.Counter(y for s in T["data"].values() for y in s)
    good = [y for y, c in cnt.items() if c >= 25]
    return sorted(good)[-1]


Y19, Y21, Y99, Y138, Y140 = (mode_year(T) for T in (T19, T21, T99, T138, T140))
print("  years:", Y19, Y21, Y99, Y138, Y140)

state_out = []
for s in states:
    k = s["key"]
    c = census.get(k)
    rec = dict(id=s["id"], abbr=s["abbr"], name=s["name"], type="Union territory" if s["abbr"] in UTS else "State",
               area_km2=round(s["area_km2"]), hexes=s["hexes"], label=s["label"])
    st = {}
    if c and c["TOT_P"]:
        pop = c["TOT_P"]
        st["population_2011"] = int(pop)
        st["density_2011"] = round(pop / s["area_km2"], 1)
        st["literacy_2011"] = round(100 * c["P_LIT"] / (pop - c["P_06"]), 2)
        st["literacy_m_2011"] = round(100 * c["M_LIT"] / (c["TOT_M"] - c["M_06"]), 2)
        st["literacy_f_2011"] = round(100 * c["F_LIT"] / (c["TOT_F"] - c["F_06"]), 2)
        st["sex_ratio_2011"] = round(1000 * c["TOT_F"] / c["TOT_M"])
        st["urban_2011"] = round(100 * c["URBAN_P"] / pop, 2)
        st["workers_2011"] = round(100 * c["TOT_WORK_P"] / pop, 2)
    for T, pref, field, scale in ((T19, Y19, "pc_nsdp", 1), (T21, Y21, "gsdp", 1e5), (T99, Y99, "forest_km2", 1),
                                   (T138, Y138, "pc_power_kwh", 1), (T140, Y140, "capacity_mw", 1)):
        ser = rbi_lookup(T, k)
        y, v = latest(ser, pref)
        if v is not None and int(y[:4]) < int(pref[:4]) - 2:
            y, v = None, None  # too stale to put on the same map
        if v is None and k == "jammuandkashmir":
            comb = rbi_lookup(T, "jammuandkashmirandladakh")
            y, v = latest(comb, pref)
            if v is not None:
                st[field + "_note"] = "Combined figure for J&K and Ladakh"
        if v is not None:
            st[field] = round(v * scale) if field == "gsdp" else v
            st[field + "_year"] = y
    if "forest_km2" in st:
        st["forest_pct"] = round(100 * st["forest_km2"] / s["area_km2"], 1)
    rec["stats"] = st
    state_out.append(rec)

# ---------------------------------------------------------------- cities (UN WUP 2018)
print("cities…")
import xlrd
wb = xlrd.open_workbook(os.path.join(RAW, "wup.xls"))
sh = wb.sheet_by_index(0)
start = next(i for i in range(sh.nrows) if "Index" in sh.row_values(i))
H_ = sh.row_values(start)
yrs = [int(v) for v in H_ if isinstance(v, float)]
recs = [sh.row_values(i) for i in range(start + 1, sh.nrows) if sh.row_values(i)[2] == "India"]
recs.sort(key=lambda r: -r[H_.index(2025.0)])
N_CITIES = 40
cities = []
state_geoms_ll = [(s["id"], s["geom"]) for s in states]
for r in recs[:N_CITIES]:
    raw_name = r[4].strip()
    m = re.match(r"^(.*?)\s*\((.*)\)$", raw_name)
    name, alt = (m.group(1), m.group(2)) if m else (raw_name, "")
    lat, lon = r[H_.index("Latitude")], r[H_.index("Longitude")]
    pt = Point(lon, lat)
    sid = next((i for i, g in state_geoms_ll if g.contains(pt)), None)
    if sid is None:
        sid = min(state_geoms_ll, key=lambda t: t[1].distance(pt))[0]
    px, py = lcc(lon, lat)
    wx, wy = proj_to_world(float(px), float(py))
    rr = int(round((wy - HEX_R) / H)); cc = int(round((wx - W / 2 - (rr % 2) * W / 2) / W))
    series = {str(y): round(r[H_.index(float(y))] * 1000) for y in yrs}
    cities.append(dict(id=re.sub(r"[^a-z]", "", name.lower()), name=name, alt=alt, state=sid,
                       lat=lat, lon=lon, x=round(wx, 1), y=round(wy, 1), cell=rr * cols + cc,
                       pop=series["2025"], pop_year=2025, pop_kind="UN WUP 2018 projection",
                       series=series, capital=(name == "Delhi")))

# ---------------------------------------------------------------- resources
print("resources…")
plants = []
for x in csv.DictReader(open(os.path.join(RAW, "gppd", "global_power_plant_database.csv"), encoding="utf8")):
    if x["country"] != "IND":
        continue
    mw = float(x["capacity_mw"] or 0)
    if mw < 50:
        continue
    lon, lat = float(x["longitude"]), float(x["latitude"])
    px, py = lcc(lon, lat); wx, wy = proj_to_world(float(px), float(py))
    plants.append(dict(kind="power", type=x["primary_fuel"].lower(), name=x["name"], mw=round(mw, 1),
                       year=(int(float(x["commissioning_year"])) if x["commissioning_year"] else None),
                       owner=x["owner"] or None, x=round(wx, 1), y=round(wy, 1)))

COMMOD = [  # (type id, label, regex on USGS commodity)
    ("coal", "Coal", r"^Coal"), ("iron", "Iron ore", r"iron ore"), ("steel", "Steel", r"crude steel"),
    ("bauxite", "Bauxite", r"^Bauxite"), ("aluminium", "Alumina & aluminium", r"^Alumin"),
    ("manganese", "Manganese", r"^Manganese"), ("chromite", "Chromite", r"^Chromite"),
    ("copper", "Copper", r"^Copper"), ("zinclead", "Zinc & lead", r"^(Zinc|Lead)"), ("cement", "Cement", r"^Cement"),
    ("oil", "Oil refinery", r"^Petroleum"), ("phosphate", "Phosphate", r"^Phosphate"),
    ("titanium", "Titanium sands", r"^Ilmenite"), ("gold", "Gold", r"^Gold"), ("diamond", "Diamond", r"^Diamond"),
]
mines = []
for x in csv.DictReader(open(os.path.join(RAW, "minfac", "minfac.csv"), encoding="latin-1")):
    if x["country"] != "India":
        continue
    t = next((tid for tid, _, rx in COMMOD if re.search(rx, x["commodity"], re.I)), "other")
    try:
        lon, lat = float(x["longitude"]), float(x["latitude"])
    except ValueError:
        continue
    px, py = lcc(lon, lat); wx, wy = proj_to_world(float(px), float(py))
    mines.append(dict(kind="mineral", type=t, commodity=x["commodity"], name=x["fac_name"], fac_type=x["fac_type"],
                      status=x["status"], capacity=x["capacity"], units=x["units"], operator=x["op_comp"],
                      year=int(x["year"]) if x["year"].isdigit() else None, x=round(wx, 1), y=round(wy, 1)))

FUELS = ["coal", "hydro", "gas", "nuclear", "solar", "wind", "oil", "biomass"]
res_types = [dict(id="power-" + f, kind="power", fuel=f, label=f.capitalize() + " power") for f in FUELS]
res_types += [dict(id=t, kind="mineral", label=l) for t, l, _ in COMMOD] + [dict(id="other", kind="mineral", label="Other minerals")]

# installed capacity per state from the plant list (for city panels: capacity within 60 km)
for c in cities:
    near = [p for p in plants if (p["x"] - c["x"]) ** 2 + (p["y"] - c["y"]) ** 2 <= 60 ** 2]
    c["power_mw_60km"] = round(sum(p["mw"] for p in near))
    c["plants_60km"] = len(near)

# ---------------------------------------------------------------- lenses
def quantile_breaks(vals, k=5):
    v = sorted(x for x in vals if x is not None)
    return [round(v[int(len(v) * q / k)], 2) for q in range(1, k)]


LENS_DEFS = [
    dict(id="pc_nsdp", name="Income", title="Per-capita net state domestic product", field="pc_nsdp", unit="₹", fmt="inr",
         palette="gold", source="rbi_t19", year=Y19,
         note="Per-capita NSDP at current prices (RBI does not publish per-capita GSDP). States without a figure for this year show their latest year."),
    dict(id="gsdp", name="Economy", title="Gross state domestic product", field="gsdp", unit="₹", fmt="inr_big",
         palette="gold", source="rbi_t21", year=Y21, note="GSDP at current prices."),
    dict(id="density", name="Density", title="Population density", field="density_2011", unit="people / km²", fmt="int",
         palette="pop", source="census2011", year="2011", log=True,
         note="Census 2011 population divided by the area of the Datameet boundary (claimed areas included in J&K and Ladakh)."),
    dict(id="literacy", name="Literacy", title="Literacy rate (age 7+)", field="literacy_2011", unit="%", fmt="pct",
         palette="science", source="census2011", year="2011", note="Literates ÷ population aged 7 and above."),
    dict(id="urban", name="Urban", title="Urban share of population", field="urban_2011", unit="%", fmt="pct",
         palette="pop", source="census2011", year="2011"),
    dict(id="forest", name="Forest", title="Forest cover (% of area)", field="forest_pct", unit="%", fmt="pct",
         palette="forest", source="rbi_t99", year=Y99,
         note="ISFR forest cover (km²) ÷ boundary area computed from Datameet polygons."),
    dict(id="power", name="Power", title="Per-capita availability of power", field="pc_power_kwh", unit="kWh / person / yr",
         fmt="int", palette="power", source="rbi_t138", year=Y138),
]
for L in LENS_DEFS:
    vals = [s["stats"].get(L["field"]) for s in state_out]
    if L.get("log"):
        lv = [math.log10(v) for v in vals if v]
        L["breaks"] = [round(10 ** b, 1) for b in quantile_breaks(lv, 6)]
    else:
        L["breaks"] = quantile_breaks(vals, 6)
    L["coverage"] = sum(v is not None for v in vals)
LENS_DEFS.append(dict(id="elevation", name="Elevation", title="Mean elevation of each hex", field="elev", unit="m",
                      fmt="int", palette="elev", source="terrain", year="", per="hex",
                      breaks=[100, 300, 600, 1000, 2000, 4000]))
LENS_DEFS.append(dict(id="cover", name="Land cover", title="Dominant land cover (MODIS IGBP 2020)", field="cover",
                      fmt="cat", palette="cover", source="modis_lc", year="2020", per="hex"))

# ---------------------------------------------------------------- nation
cap = rbi_lookup(T140, "allindia") or {}
forest_all = rbi_lookup(T99, "allindia") or {}
pcp = rbi_lookup(T138, "allindia") or {}
gsdp_sum = sum(s["stats"]["gsdp"] for s in state_out if s["stats"].get("gsdp_year") == Y21)
gsdp_n = sum(1 for s in state_out if s["stats"].get("gsdp_year") == Y21)
nation = dict(
    name="India",
    population=int(india_census["TOT_P"]), population_year=2011, population_source="census2011",
    literacy=round(100 * india_census["P_LIT"] / (india_census["TOT_P"] - india_census["P_06"]), 2),
    gsdp_sum=gsdp_sum, gsdp_sum_year=Y21, gsdp_sum_states=gsdp_n, gsdp_source="rbi_t21",
    capacity_mw=latest(cap, Y140)[1], capacity_year=latest(cap, Y140)[0], capacity_source="rbi_t140",
    forest_km2=latest(forest_all, Y99)[1], forest_year=latest(forest_all, Y99)[0], forest_source="rbi_t99",
    pc_power_kwh=latest(pcp, Y138)[1], pc_power_year=latest(pcp, Y138)[0],
    million_cities=sum(1 for r in recs if r[H_.index(2025.0)] >= 1000), million_cities_year=2025,
    n_states=sum(1 for s in state_out if s["type"] == "State"), n_uts=sum(1 for s in state_out if s["type"] != "State"),
)

# ---------------------------------------------------------------- sources
SOURCES = [
    dict(id="datameet", name="State & UT boundaries (Admin2)", publisher="DataMeet India community", year="2020 (post-2019 J&K/Ladakh, 2020 DNH&DD merger)",
         url="https://github.com/datameet/maps/tree/master/States", license="CC BY 4.0", used_for="State ownership of hexes, borders, labels, areas"),
    dict(id="census2011", name="Census of India 2011 — Primary Census Abstract (India, states, districts)", publisher="Office of the Registrar General & Census Commissioner, India",
         year="2011", url="https://web.archive.org/web/2016/http://www.censusindia.gov.in/pca/DDW_PCA0000_2011_Indiastatedist.xlsx",
         license="Government of India open data (NDSAP / GODL-India)", used_for="Population, literacy, sex ratio, urban share. Telangana = 10 districts of 2011; Ladakh = Leh + Kargil; DNH + Daman & Diu summed."),
    dict(id="rbi_t19", name=T19["title"], publisher="Reserve Bank of India — Handbook of Statistics on Indian States 2024-25 (source: NSO/MoSPI)",
         year=f"{Y19} (released {T19['date']})", url="https://rbi.org.in/Scripts/PublicationsView.aspx?id=23468", license="RBI — free to reuse with attribution", used_for="Income lens"),
    dict(id="rbi_t21", name=T21["title"], publisher="Reserve Bank of India — Handbook of Statistics on Indian States 2024-25 (source: NSO/MoSPI)",
         year=f"{Y21} (released {T21['date']})", url="https://rbi.org.in/Scripts/PublicationsView.aspx?id=23470", license="RBI — free to reuse with attribution", used_for="Economy lens, state GSDP"),
    dict(id="rbi_t99", name=T99["title"], publisher="Reserve Bank of India — Handbook of Statistics on Indian States 2024-25 (source: Forest Survey of India, ISFR)",
         year=f"{Y99} (released {T99['date']})", url="https://rbi.org.in/Scripts/PublicationsView.aspx?id=23548", license="RBI — free to reuse with attribution", used_for="Forest lens"),
    dict(id="rbi_t138", name=T138["title"], publisher="Reserve Bank of India — Handbook of Statistics on Indian States 2024-25 (source: Central Electricity Authority)",
         year=f"{Y138} (released {T138['date']})", url="https://rbi.org.in/Scripts/PublicationsView.aspx?id=23587", license="RBI — free to reuse with attribution", used_for="Power lens"),
    dict(id="rbi_t140", name=T140["title"], publisher="Reserve Bank of India — Handbook of Statistics on Indian States 2024-25 (source: Central Electricity Authority)",
         year=f"{Y140} (released {T140['date']})", url="https://rbi.org.in/Scripts/PublicationsView.aspx?id=23589", license="RBI — free to reuse with attribution", used_for="State installed capacity"),
    dict(id="wup2018", name="World Urbanization Prospects 2018 — Urban agglomerations ≥ 300,000 (F12)", publisher="UN DESA Population Division",
         year="2018 revision; 1950–2035 (2025 is a projection)", url="https://population.un.org/wup/", license="CC BY 3.0 IGO", used_for="City banners and population trends"),
    dict(id="gppd", name="Global Power Plant Database v1.3", publisher="World Resources Institute et al.", year="2021",
         url="https://datasets.wri.org/dataset/globalpowerplantdatabase", license="CC BY 4.0", used_for="Power-plant resources (≥ 50 MW)"),
    dict(id="minfac", name="Mineral facilities of Asia and the Pacific (minfac)", publisher="U.S. Geological Survey", year="records dated 2007–2010",
         url="https://mrdata.usgs.gov/minfac/", license="Public domain (USGS)", used_for="Mines, smelters, refineries and cement plants"),
    dict(id="terrain", name="Terrain Tiles (Terrarium, zoom 6)", publisher="Mapzen / Tilezen joerd on AWS Open Data (SRTM, GMTED2010, ETOPO1 and others)",
         year="2016–2017 composite", url="https://registry.opendata.aws/terrain-tiles/", license="Various open licences; see https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
         used_for="Hex elevation, relief and hill shading"),
    dict(id="modis_lc", name="MODIS Combined Land Cover Type (MCD12Q1, IGBP), annual 2020", publisher="NASA LP DAAC, served by NASA GIBS",
         year="2020", url="https://gibs.earthdata.nasa.gov/", license="NASA open data (no restrictions)", used_for="Hex land cover (forest, crop, desert, snow, urban …)"),
    dict(id="naturalearth", name="Natural Earth 1:10m rivers, lakes and countries", publisher="Natural Earth", year="v5",
         url="https://www.naturalearthdata.com/", license="Public domain", used_for="Rivers and neighbouring countries"),
]

# ---------------------------------------------------------------- write
TERRAIN_TABLE = dict(
    cover=[dict(id=c[0], key=c[1], name=c[2], igbp=c[3]) for c in COVER],
    relief=[dict(id=0, name="Flat"), dict(id=1, name="Hills", rule="elevation range ≥ 250 m or mean ≥ 600 m"),
            dict(id=2, name="Mountains", rule="max ≥ 2000 m, or range ≥ 900 m with mean ≥ 800 m"),
            dict(id=3, name="High mountains", rule="mean ≥ 4200 m")],
)
world = dict(
    version=1, grid=dict(radius=HEX_R, cols=cols, rows=rows_n, layout="pointy-odd-r"),
    width=round(WORLD_W, 1), height=round(WORLD_H, 1), units="km (Lambert conformal conic, std parallels 12.47N/35.17N)",
    projection=dict(lat1=12.472944, lat2=35.172806, lat0=24.0, lon0=80.0, minx=round(minx, 3), maxy=round(maxy, 3)),
    owner=owner.astype(int).tolist(),
    elev=np.round(elev).astype(int).tolist(),
    elev_max=np.round(elev_max).astype(int).tolist(),
    relief=relief.astype(int).tolist(),
    cover=cover.astype(int).tolist(),
    forest=pct_forest.astype(int).tolist(),
    tables=TERRAIN_TABLE,
    states=[dict(id=s["id"], abbr=s["abbr"], name=s["name"], label=s["label"]) for s in states],
    countries=flabels,
    rivers=river_list,
)


def dump(name, obj):
    p = os.path.join(OUT, name + ".json")
    with open(p, "w") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)
    print(f"  data/{name}.json  {os.path.getsize(p)/1024:.0f} KB")


dump("world", world)
dump("states", state_out)
dump("cities", cities)
dump("resources", dict(types=res_types, items=plants + mines))
dump("lenses", dict(lenses=LENS_DEFS))
dump("nation", nation)
dump("sources", SOURCES)
print("land hexes:", int((owner >= 0).sum()), " foreign:", int((owner == -2).sum()))
