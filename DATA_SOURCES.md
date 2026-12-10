# Data sources

Every figure in `data/*.json` is produced by `scripts/build.py` from the files `scripts/fetch.py` downloads. This page lists every dataset, its vintage, its licence, what we use it for and how it's transformed. The same list ships with the site as `data/sources.json` and appears in the app's **Sources** panel.

| # | Dataset | Publisher | Vintage | URL | Licence | Used for |
|---|---|---|---|---|---|---|
| 1 | State & UT boundaries (`States/Admin2`) | DataMeet India community | 36 units, post-2020 (J&K/Ladakh split, DNH & DD merged) | https://github.com/datameet/maps/tree/master/States | CC BY 4.0 | Hex ownership, borders, labels, areas |
| 2 | Census of India 2011, Primary Census Abstract (India/state/district, `DDW_PCA0000_2011_Indiastatedist.xlsx`) | Office of the Registrar General & Census Commissioner, India | 2011 | https://web.archive.org/web/2016/http://www.censusindia.gov.in/pca/DDW_PCA0000_2011_Indiastatedist.xlsx (archived copy of the official file) | Government of India open data (NDSAP/GODL-India) | Population, literacy (7+), sex ratio, urban share, workers |
| 3 | RBI Handbook of Statistics on Indian States 2024-25, Table 19: per-capita NSDP (current prices) | Reserve Bank of India (source: NSO, MoSPI) | 2011-12 to 2024-25; released 11 Dec 2025 | https://rbi.org.in/Scripts/PublicationsView.aspx?id=23468 | RBI; free to reuse with attribution | Income lens |
| 4 | … Table 21: GSDP (current prices) | RBI (NSO) | 2011-12 to 2024-25 | https://rbi.org.in/Scripts/PublicationsView.aspx?id=23470 | RBI | Economy lens, state panel |
| 5 | … Table 99: State-wise forest cover | RBI (Forest Survey of India, ISFR) | 1987–2023 | https://rbi.org.in/Scripts/PublicationsView.aspx?id=23548 | RBI | Forest lens |
| 6 | … Table 138: Per-capita availability of power | RBI (Central Electricity Authority) | 2004-05 to 2024-25 | https://rbi.org.in/Scripts/PublicationsView.aspx?id=23587 | RBI | Power lens |
| 7 | … Table 140: Installed capacity of power | RBI (CEA) | 2004-05 to 2024-25 | https://rbi.org.in/Scripts/PublicationsView.aspx?id=23589 | RBI | State panel |
| 8 | World Urbanization Prospects 2018, F12: urban agglomerations ≥ 300,000 | UN DESA Population Division | 2018 revision, 1950–2035 (2020 onward are projections) | https://population.un.org/wup/ (file fetched from the Internet Archive copy of `WUP2018-F12-Cities_Over_300K.xls`) | CC BY 3.0 IGO | City banners, population trend |
| 9 | Global Power Plant Database v1.3 | World Resources Institute et al. | 2021 | https://datasets.wri.org/dataset/globalpowerplantdatabase | CC BY 4.0 | Power-plant resources (≥ 50 MW), capacity near cities |
| 10 | Mineral facilities of Asia and the Pacific (`minfac`) | U.S. Geological Survey | records dated 2007–2010 | https://mrdata.usgs.gov/minfac/ | Public domain | Mines, smelters, refineries, cement plants |
| 11 | Terrain Tiles (Terrarium PNG, zoom 6) | Mapzen/Tilezen on AWS Open Data (SRTM, GMTED2010, ETOPO1 …) | 2016–2017 composite | https://registry.opendata.aws/terrain-tiles/ | Mixed open licences; see the [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | Elevation, relief, hill shading, sea depth |
| 12 | MODIS Combined Land Cover Type (MCD12Q1, IGBP scheme), annual 2020 | NASA LP DAAC, rendered by NASA GIBS (WMS) with its published colour map | 2020 | https://gibs.earthdata.nasa.gov/ | NASA open data, no restrictions | Land cover per hex |
| 13 | Natural Earth 1:10m rivers & lake centerlines, admin-0 countries, lakes | Natural Earth | v5 | https://www.naturalearthdata.com/ | Public domain | Rivers, neighbouring countries |

## How the data is transformed

- **Projection & grid.** Lambert conformal conic (standard parallels 12.47°N / 35.17°N, origin 24°N 80°E) in km, so 1 world unit = 1 km. The grid uses pointy-top hexes with a 16 km circumradius in the "odd-r" offset layout.
- **Hex ownership.** Each hex is sampled at 19 points. It belongs to the state holding the most samples if at least 40% of them fall inside any state. Every island polygon larger than 2 km² gets at least the hex under it, so Lakshadweep and the Andamans stay on the map. Other land counts as "foreign" when Natural Earth countries and Indian land together cover at least half the samples.
- **Elevation.** Mean and max of the 19 samples, decoded from Terrarium PNGs (`R*256 + G + B/256 − 32768` m).
- **Relief.** Hills: range ≥ 250 m or mean ≥ 600 m. Mountains: max ≥ 2,000 m, or range ≥ 900 m with mean ≥ 800 m. High mountains: mean ≥ 4,200 m.
- **Land cover.** Each sample pixel is matched to the official GIBS IGBP colour map; the class is then grouped into 10 cover types (`world.tables.cover`), and the majority wins. Urban wins whenever it covers at least a third of the samples, so cities show up.
- **Census 2011 → today's states.** Telangana is the 10 districts transferred under the AP Reorganisation Act 2014 (Adilabad … Khammam). This approximation ignores the 7 Khammam mandals later moved to Andhra Pradesh. Ladakh is Leh (Ladakh) + Kargil. Jammu & Kashmir is the rest of the 2011 state. Dadra & Nagar Haveli and Daman & Diu are summed. Literacy is literates ÷ population aged 7+.
- **RBI tables.** Each lens uses the latest year that at least 25 states report. A state missing that year shows its own latest year, if it's no more than 2 years older, and the panel labels the year. Installed capacity for J&K is RBI's combined "J&K and Ladakh" row.
- **Areas, density and forest %** use the geodesic area of the Datameet polygon (sinusoidal equal-area). These polygons include areas claimed by India in J&K and Ladakh.
- **Cities.** The 40 largest Indian agglomerations by the WUP 2018 projection for 2025. The state comes from a point-in-polygon test. "Within 60 km" power totals are sums over GPPD plants of 50 MW and up.

## Attribution text

> Boundaries © DataMeet India community (CC BY 4.0). Census of India 2011. Reserve Bank of India, Handbook of Statistics on Indian States 2024-25. UN DESA World Urbanization Prospects 2018 (CC BY 3.0 IGO). WRI Global Power Plant Database (CC BY 4.0). USGS. Mapzen/Tilezen terrain tiles. NASA MODIS/GIBS. Natural Earth.
