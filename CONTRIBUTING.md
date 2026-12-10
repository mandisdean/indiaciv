# Contributing to indiaciv

Thanks for helping. This project has two hard rules:

1. **No invented numbers.** Every figure must come from a dataset that `scripts/fetch.py` downloads and `scripts/build.py` processes. Each dataset also needs an entry in `SOURCES` (in `build.py`) and in `DATA_SOURCES.md`, with a URL, vintage and licence.
2. **Static site.** No backend and no build step to serve it. Use plain ES modules and relative paths only.

## Dev setup

```bash
python3 -m http.server 8000                 # serve the site
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python scripts/fetch.py && python scripts/build.py   # regenerate data/*.json
npm install && npm run screenshot           # optional: headless screenshots + console-error check
```

Keep `raw/` out of git; it's already ignored. Commit the regenerated `data/*.json` along with your code change. The whole `data/` folder should stay under ~5 MB so GitHub Pages loads quickly.

## Data contracts

All files are UTF-8 JSON written by `scripts/build.py`. World coordinates are km in the LCC projection described in `world.projection`, with x to the right and y **down**.

### `data/world.json`
| key | type | meaning |
|---|---|---|
| `grid` | `{radius, cols, rows, layout:"pointy-odd-r"}` | hex grid; cell index `i = row*cols + col` |
| `width`, `height` | number | world size in km |
| `owner[i]` | int | state id (index into `states`), `-1` sea, `-2` foreign land |
| `elev[i]`, `elev_max[i]` | int m | mean / max elevation of the hex's samples (negative = sea depth) |
| `relief[i]` | 0–3 | flat, hills, mountains, high mountains |
| `cover[i]` | 0–9 | id into `tables.cover` (water, forest, shrub, savanna, grass, wetland, crop, urban, snow, barren) |
| `forest[i]` | 0–100 | % of samples that are forest |
| `states[]` | `{id, abbr, name, label:[x,y]}` | `abbr` is the ISO 3166-2:IN code |
| `countries[]` | `{name, x, y}` | neighbour labels |
| `rivers[]` | `{name, rank, lines:[[x,y,x,y…]…]}` | Natural Earth scalerank (lower = bigger) |

### `data/states.json`
An array with the same order and ids as `world.states`: `{id, abbr, name, type, area_km2, hexes, label, stats}`. `stats` is a flat object such as `population_2011`, `literacy_2011` or `gsdp`. A time-varying field carries a sibling `<field>_year`, and optionally `<field>_note`. A missing key means no data; never write `0` for unknown.

### `data/cities.json`
`{id, name, census_name, level:"UA"|"City", state, lat, lon, x, y, cell, pop, pop_year, pop_kind, males, females, sex_ratio, child_sex_ratio, literacy, literacy_m, literacy_f, capital, power_mw_60km, plants_60km}`, sorted by `pop` in descending order. Figures come from the Census 2011 provisional UA/city table; `lat`/`lon` come from GeoNames.

### `data/resources.json`
`{types:[{id, kind, label, fuel?}], items:[…], cea_date, unplaced:[{name, state, type, mw}]}`. A CEA `power` item has `{kind:"power", src:"cea", type:<fuel>, name, mw, gen_fy_mu, sector, state_name, pos_src:"gppd", pos_name, x, y}`; a GPPD one (solar/wind/biomass) has `{kind:"power", src:"gppd", type, name, mw, year, owner, x, y}`. `unplaced` lists CEA stations with no coordinates. A `mineral` item has `{kind:"mineral", type, commodity, name, fac_type, status, capacity, units, operator, year, x, y}`.

### `data/lenses.json`
`{lenses:[{id, name, title, field, unit, fmt, palette, source, year, breaks, note?, per?:"hex", log?}]}`.
- A state lens reads `states[].stats[field]`.
- A `per:"hex"` lens reads `world[field][i]`.
- `fmt` is one of `inr`, `inr_big`, `pct`, `int`, `cat`.
- `palette` is a key of `RAMPS` in `js/palette.js`.
- `breaks` holds n−1 thresholds for an n-colour ramp. Quantiles are computed in the build.
- `source` is a `sources.json` id.

### `data/nation.json`, `data/sources.json`
Top-bar headline figures, each with its own `*_year` and `*_source`, plus the dataset list: `{id, name, publisher, year, url, license, used_for}`.

## How to add a state-level lens (example: unemployment)

1. **Fetch.** Add the raw file to `FILES` in `scripts/fetch.py`, for example another RBI Handbook table view (`https://rbi.org.in/Scripts/PublicationsView.aspx?id=…`). For a data.gov.in resource, add its id to `OGD`; `fetch.py` pages through the API with `DATA_GOV_IN_API_KEY` (or the public sample key) and saves the records plus metadata as JSON in `raw/`.
2. **Parse.** In `build.py`, load it, for example with `rbi_table("rbi_tNN_x.html")`, and add a tuple to the per-state loop. That writes `stats["unemployment"]` and `stats["unemployment_year"]`.
3. **Source.** Add an entry to `SOURCES` (id, name, publisher, year, URL, licence, used_for) and a row to `DATA_SOURCES.md`.
4. **Lens.** Append to `LENS_DEFS`: `dict(id="unemp", name="Jobs", title="Unemployment rate", field="unemployment", unit="%", fmt="pct", palette="power", source="rbi_tNN", year=…)`. Breaks are computed for you.
5. **Panel (optional).** Show the value in `openStatePanel` in `js/ui.js`.
6. Run `python scripts/build.py`, check the lens in the browser and run `npm run screenshot`.

## How to add a point layer (resources)

Add items to `resources.items` with a new `kind`/`type`, and give each type a colour and short label in `RES_STYLE` (`js/render.js`). The click panel is `openResourcePanel` in `js/ui.js`.

## Style

- Plain modern JS (ES2020 modules), no framework. Keep render-path code allocation-light; it runs for about 20k hexes.
- Python 3.10+, standard library plus the packages in `requirements.txt`.
- Describe the data change in the PR: which dataset, which year, and any derivation rule.
