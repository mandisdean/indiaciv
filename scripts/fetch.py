#!/usr/bin/env python3
"""Download every raw dataset indiaciv uses into raw/ (git-ignored).

Run:  python scripts/fetch.py        (re-downloads only missing files; pass --force to refresh)
Then: python scripts/build.py        (turns raw/ into data/*.json)

Every URL here is also listed in DATA_SOURCES.md and data/sources.json.
"""
import os, sys, time, zipfile, io, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw")
UA = "Mozilla/5.0 (indiaciv data pipeline; +https://github.com/)"
FORCE = "--force" in sys.argv

NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
DM = "https://raw.githubusercontent.com/datameet/maps/master/States/"
RBI = "https://rbi.org.in/Scripts/PublicationsView.aspx?id="

# Bounding box of the map (degrees). Covers the mainland, Andaman & Nicobar and Lakshadweep.
BBOX = dict(west=66.0, south=5.5, east=99.0, north=38.0)

FILES = {
    # State and UT boundaries (36 units, post-2020), Datameet community maps.
    **{f"Admin2.{e}": DM + f"Admin2.{e}" for e in ("shp", "shx", "dbf", "prj")},
    # Natural Earth 1:10m physical/cultural vectors (public domain).
    "ne_10m_rivers_lake_centerlines.geojson": NE + "ne_10m_rivers_lake_centerlines.geojson",
    "ne_10m_lakes.geojson": NE + "ne_10m_lakes.geojson",
    "ne_10m_admin_0_countries.geojson": NE + "ne_10m_admin_0_countries.geojson",
    "ne_50m_land.geojson": NE + "ne_50m_land.geojson",
    # Census of India 2011, Primary Census Abstract, India/state/district (archived copy of the official file).
    "pca.xlsx": "https://web.archive.org/web/2016id_/http://www.censusindia.gov.in/pca/DDW_PCA0000_2011_Indiastatedist.xlsx",
    # UN World Urbanization Prospects 2018, urban agglomerations >= 300k (archived copy of the official file).
    "wup.xls": "https://web.archive.org/web/2019/https://population.un.org/wup/Download/Files/WUP2018-F12-Cities_Over_300K.xls",
    # RBI Handbook of Statistics on Indian States 2024-25 (released 11 Dec 2025), HTML table views.
    "rbi_t19_pc_nsdp.html": RBI + "23468",    # Table 19 Per capita NSDP, current prices
    "rbi_t21_gsdp.html": RBI + "23470",       # Table 21 GSDP, current prices
    "rbi_t99_forest.html": RBI + "23548",     # Table 99 State-wise forest cover
    "rbi_t138_pc_power.html": RBI + "23587",  # Table 138 Per capita availability of power
    "rbi_t140_capacity.html": RBI + "23589",  # Table 140 Installed capacity of power
    # WRI Global Power Plant Database v1.3 (2021).
    "gppd.zip": "https://wri-dataportal-prod.s3.amazonaws.com/manual/global_power_plant_database_v_1_3.zip",
    # USGS Mineral facilities of Asia and the Pacific (minfac).
    "minfac.zip": "https://mrdata.usgs.gov/minfac/minfac-csv.zip",
    # NASA GIBS: MODIS combined (MCD12Q1) IGBP land cover, 2020 annual, rendered at ~0.02 deg + its colormap.
    "landcover_2020.png": (
        "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
        "&LAYERS=MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual&STYLES=&CRS=EPSG:4326"
        f"&BBOX={BBOX['south']},{BBOX['west']},{BBOX['north']},{BBOX['east']}"
        "&WIDTH=1650&HEIGHT=1625&FORMAT=image/png&TIME=2020-01-01"),
    "igbp_cmap.xml": "https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml",
}

# Elevation: Mapzen/Tilezen "terrarium" terrain tiles on AWS Open Data, zoom 6.
TERRAIN_Z = 6
TERRAIN_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def tile_range(z):
    import math
    n = 2 ** z
    def tx(lon): return int((lon + 180) / 360 * n)
    def ty(lat):
        r = math.radians(lat)
        return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)
    return range(tx(BBOX["west"]), tx(BBOX["east"]) + 1), range(ty(BBOX["north"]), ty(BBOX["south"]) + 1)


def get(url, path, tries=3):
    if os.path.exists(path) and os.path.getsize(path) > 0 and not FORCE:
        return
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            with open(path, "wb") as f:
                f.write(data)
            print(f"  {os.path.basename(path)}  {len(data)/1e6:.2f} MB")
            return
        except Exception as e:  # noqa: BLE001
            print(f"  retry {k+1} {url}: {e}")
            time.sleep(2 + 3 * k)
    raise SystemExit(f"failed: {url}")


def main():
    os.makedirs(RAW, exist_ok=True)
    print("datasets ->", RAW)
    for name, url in FILES.items():
        get(url, os.path.join(RAW, name))
    for name, sub in (("gppd.zip", "gppd"), ("minfac.zip", "minfac")):
        d = os.path.join(RAW, sub)
        if not os.path.isdir(d):
            zipfile.ZipFile(os.path.join(RAW, name)).extractall(d)
    tdir = os.path.join(RAW, "terrain")
    os.makedirs(tdir, exist_ok=True)
    xs, ys = tile_range(TERRAIN_Z)
    print(f"terrain tiles z{TERRAIN_Z}: x {xs.start}-{xs.stop-1}, y {ys.start}-{ys.stop-1}")
    for x in xs:
        for y in ys:
            get(TERRAIN_URL.format(z=TERRAIN_Z, x=x, y=y), os.path.join(tdir, f"{TERRAIN_Z}_{x}_{y}.png"))
    print("done")


if __name__ == "__main__":
    main()
