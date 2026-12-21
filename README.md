# Tempest

Explore the weather. Understand the world.

Tempest is a browser-based weather explorer built around an interactive 3D Earth. Pick any place on the globe and inspect its current conditions, forecast, weather layers, model guidance and history — with every value labelled by source, time and uncertainty.

It is a personal, non-commercial project under active development. See [TEMPEST_PROJECT_PLAN.md](TEMPEST_PROJECT_PLAN.md) for the roadmap.

## Stack

React · TypeScript · Vite · CSS Modules · CesiumJS · Apache ECharts · Vitest · oxlint. Weather data and town search come from Open-Meteo; suburb, street and address search from Photon (OpenStreetMap); observed rain, lightning and satellite imagery from LibreWXR.

ECharts is loaded only when a chart is first shown (a separate ~190 KB gzipped chunk), and only the line and bar charts are bundled.

## Getting started

Requires Node.js 20.19+ (developed on Node 24).

```sh
npm install
cp .env.example .env   # then fill in your own values
npm run dev            # http://localhost:5173/Tempest/
```

| Script | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run typecheck` | TypeScript project check |
| `npm run lint` | oxlint |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run preview` | Serve the production build locally |

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `VITE_CESIUM_ION_TOKEN` | No | Cesium ion access token for high-resolution globe imagery |

Without a token, or if Cesium ion rejects it (for example, from a URL the token does not allow), the globe falls back to the low-resolution Natural Earth II imagery bundled with CesiumJS and says so on screen.

`.env` is git-ignored and must never be committed.

### Protecting the Cesium ion token

Tempest is a static site, so any token the browser uses is necessarily visible in the shipped JavaScript. The protection is to make the token useless outside Tempest:

1. In the [Cesium ion dashboard](https://ion.cesium.com/tokens), create a dedicated token for Tempest (do not use the default token).
2. Give it only the scopes it needs: `assets:read` and `geocode`.
3. Under **Allowed URLs**, add `https://jancocalitz.github.io` and `http://localhost:5173`.
4. In GitHub → Settings → Secrets and variables → Actions, add a repository secret named `CESIUM_ION_TOKEN`. The deploy workflow injects it at build time.

If a token is ever exposed beyond that, revoke it in the dashboard and create a new one.

## Using the globe

Searching for a place, opening a shared link or using your location flies the camera to it, as close as what is shown still has detail: with no layer on, about 40 km above a town, 12 km above a suburb and 3 km above a street or address; 400 km with rain now, 1,000 km with satellite cloud, and the whole forecast block filling the screen with a forecast layer (its cells are 1°, about 100 km, apart). Turning a layer on while zoomed in moves out to match. Clicking a point on the globe only brings a distant view in to regional scale, and never pulls a closer view back out. **Reset view** returns to the whole globe.

| Input | Action |
|---|---|
| Drag / one-finger drag | Rotate |
| Scroll / pinch | Zoom |
| + / − / reset buttons (bottom right, on phones too) | Zoom in / out, or back to the whole globe |
| Click / tap | Select a point |
| Arrow keys (globe focused) | Rotate |
| `+` / `−` | Zoom in / out |
| Enter or Space | Select the point at the centre |
| Home or `0` | Reset the view |

The day/night shading follows the current UTC time. CesiumJS is about 1 MB gzipped and is loaded after the interface appears.

**Settings → Display → Globe detail** has a **Reduced** option for older or battery-limited devices. It draws at 75 % resolution with coarser map tiles, no anti-aliasing and no day/night shading or atmosphere. In headless software rendering, dragging the globe ran at about 33 frames per second in Reduced against about 5 in Standard; on a real GPU both are much faster, but the ratio shows where the cost lies. The globe only redraws when something changes, so an idle globe costs almost nothing in either mode.

On phones the details open as a sheet over the globe. Tap or drag its handle to move between a peek, half height and full height; Escape returns it to the peek. Selecting a place opens the sheet to half height, with the globe still visible above it.

## Forecasts, saved places and comparisons

- **Forecasts → This place** reads from the top down: official warnings, the current hour, the next 48 hours as a grid (1 h or 3 h columns), then one row per day for 16 days. Hourly and daily charts, model signals and hail risk follow. In the 3 h view the first column runs from the current hour to the next three-hour mark; rain is the total of the hours in the column and rain chance is the highest of them; if any hour is missing, so is the value. Charts show one variable at a time, never use two y-axes, and each has a written summary for screen readers. Days 8–16 are marked as lower confidence.
- **Search** finds towns (Open-Meteo) and suburbs, streets, addresses and landmarks ([Photon](https://photon.komoot.io/), over OpenStreetMap), preferring those near the selected place. OpenStreetMap lacks many South African house numbers: when a number is missing, the street is offered and the list says so. Photon is a free service with no promise that it is up; without it, towns can still be found. It offers *Use my location* and your saved places before you type, in every section. The last place you selected is still selected on your next visit.
- **Share link** (on Explore, Forecasts and Fishing) opens the same section at the same place: the share sheet on phones, the clipboard elsewhere.
- On phones, the charts, hail risk and model signals start closed. Model signals stay open when a rule is met.
- **Save place** (on Explore, Forecasts or Fishing) keeps a place in this browser's localStorage, up to 12. Nothing is synced or sent anywhere. Saved places appear in the Explore panel and as grey markers on the globe.
- **Forecasts → Compare saved places** charts up to three saved places side by side for the next 7 days: daily high, low, precipitation, chance of precipitation or gusts. The limit is three because their colours must stay distinguishable from one another, including for colour-blind readers. Each place also has its own line style and an end label. Days are each place's own local calendar days.

## Forecast layers and the timeline

Under **Radar → Layers**, choose one layer, each tagged **Observed** or **Forecast**, and set its opacity.

**Observed layers** come from the free [LibreWXR](https://librewxr.net/) public API (no key, CC BY 4.0):

- **Rain now:** where rain is falling, every 10 minutes for the last two hours, then a one-hour **nowcast** (an extrapolation blended with a model, labelled as a forecast on the timeline and key). It is ground radar where a country publishes a composite (US, Canada, Europe, Japan and others). Elsewhere, including southern Africa, it is NOAA's satellite rain estimate (RRQPE, about 4 km), which comes from cloud-top temperature: it can miss shallow rain, overstate rain under thick high cloud and cannot tell hail from heavy rain. Colours are approximate rain rates, converted from LibreWXR's dBZ colour steps with Marshall–Palmer. Optional lightning dots are flashes seen from space (Meteosat-12 over Africa and Europe, GOES over the Americas) and arrive about 20 to 30 minutes late.
- **Satellite cloud:** the hourly NOAA GMGSI mosaic, visible light by day and infrared at night.

LibreWXR is a best-effort service run by one person, with no uptime promise. If it fails, the layer says so and keeps the last frames it had, with their time. Tile URLs always point at the LibreWXR API.

**Forecast layers** are precipitation, hail risk, cloud cover and temperature at 2 m. With a place selected, Tempest loads an 11 × 11 grid of Open-Meteo forecasts, 1° apart, around it, and draws one cell per grid point for the next 48 hours. The covered area is outlined on the globe, and nothing is drawn outside it.

The timeline appears once a layer is on and steps through its times: hourly valid times for forecasts, 10-minute frames for rain now, in the selected place's timezone. You can play it at 1, 2 or 4 hours per second, use the step buttons, or use the arrow keys on the slider. The key on the globe and in the panel names every colour band, including "no fill" bands and missing data.

What these layers are, and are not:

- Forecast layers are **model forecasts**, labelled as such, and never shown as observations.
- Each cell shows the forecast for its centre point on a 1° grid, so coastlines and mountains are smoothed. The value for the nearest grid point can differ from the forecast for the exact place.
- Open-Meteo's best-match forecast does not report a model run time.
- One grid uses about 121 Open-Meteo calls; the hail-risk grid needs 22 variables per point, so it costs about 266. The free tier allows 600 a minute and 10,000 a day. Grid centres snap to a 3° lattice and are cached for 10 minutes, so nearby selections reuse one request. Nothing is requested until a layer is switched on.

## Model comparison lab

**Lab** compares global forecast models for the selected place over the next 7 days. The models are ECMWF IFS, NOAA GFS, DWD ICON, Met Office Global, Météo-France ARPEGE and JMA GSM.

- Choose up to three models and one variable: hourly temperature, hourly wind speed, or daily precipitation totals. Each model keeps its colour slot, line style and end label while you swap the others.
- The grey band is the range between the chosen models. It is drawn only where every chosen model has a value, so it stops when a shorter-range model (ARPEGE reaches about 4 days) runs out, instead of quietly narrowing. The table under the chart gives each model's day and the widest gap.
- **Model runs** lists each model's latest run, when it became available, how often it updates, its native output step and how far its data reaches. These times come from Open-Meteo's [model update metadata](https://open-meteo.com/en/docs/model-updates). That metadata does not count against request limits. A run that has stopped updating is marked out of date, and a run time the provider does not report is labelled as missing.
- The range is disagreement between a few deterministic runs, not a probability. The page explains this, along with grid spacing and interpolated time steps (ECMWF publishes 3-hourly and JMA 6-hourly values).
- Regional "seamless" blends and GEM are left out. The blends change source by location, so no single run time describes them, and GEM's metadata currently reports a run months old.
- One Lab request covers all six models (about 2 Open-Meteo calls) and is cached for 10 minutes.

## Official warnings and model signals

Tempest keeps two things apart: **official warnings**, issued by national meteorological services, and **model signals**, which Tempest calculates from forecasts. They are in separate sections with separate headings, and model signals are always marked "not warnings". Tempest is not a warning authority; always follow official warnings and local emergency guidance.

### Official warnings (Explore panel and Forecasts → This place)

Tempest reads only feeds that are documented and free to reuse:

| Service | Coverage | Feed | Licence |
|---|---|---|---|
| US National Weather Service | United States and territories | [api.weather.gov](https://www.weather.gov/documentation/services-web-api) | Public domain |
| Environment and Climate Change Canada | Canada, by public forecast region | [GeoMet OGC API](https://api.weather.gc.ca/) `weather-alerts` | Open Government Licence – Canada |
| Deutscher Wetterdienst | Germany, by municipality | [DWD GeoServer](https://maps.dwd.de/) WFS | GeoNutzV, "Quelle: Deutscher Wetterdienst" |
| South African Weather Service | South Africa, by warning area | [CAP feed](https://caps.weathersa.co.za/Home/RssFeed), copied by Tempest (below) | Public domain (as stated in the feed) |

- Alerts appear as issued. Tempest shows the service's event name, its own severity, certainty and urgency terms, the issue, onset and end times (in the location's timezone), the area, the full text and a link to the official page. Nothing is re-graded or translated; DWD text is German and is marked as such.
- Each service confirms whether it covers the place. "No active warnings from …" appears only when a service that covers the place has none.
- A warning whose own text mentions hail is tagged "Mentions hail". Tempest adds no hail judgement of its own here.
- **SAWS:** its feed does not allow browser requests, so Tempest reads it through its own small relay, a Cloudflare Worker (see [SAWS relay](#saws-relay)), when a page needs warnings. The relay's answer is at most about two minutes old. If the relay is not set up or does not answer within 8 seconds, the app falls back to a copy: the deploy workflow also runs every 15 minutes (when GitHub starts it), reads the feed and the warning files from the last 7 days, and publishes the warnings still in force with the site as `data/saws-warnings.json`. "Checked" shows when SAWS was read, not when the page loaded. GitHub can start scheduled runs late and pauses them after 60 days without repository activity, so a copy older than two hours or a failed check is reported as an error, never as "no warnings". SAWS sometimes lists a warning whose file is missing from its own server. Tempest then shows every warning it can read and names the ones it cannot (event, the province the file is named after, date issued), and does not say "no warnings" while any are missing. A file named after one province can also cover its neighbours. SAWS marks re-issued warnings as "Update" without naming the one they replace, so where two warnings for the same event overlap in time at a place, the most recently issued one is shown. Under **Radar → Official warnings**, a switch outlines every SAWS warning area in force on the globe. Run `npm run saws` to make a local copy for `npm run dev`.
- Everywhere else, Tempest says no official feed is connected, notes that this does not mean there are no warnings, and links to the WMO list of national services. MeteoAlarm (Europe) and the WMO feeds do not allow browser requests either.
- Answers are cached for 5 minutes. Alerts past their stated end time are hidden. DWD lookups can take around 10 seconds.

### Model signals (Forecasts → This place)

Three stated rules, applied to the next 72 hours of the Open-Meteo forecast:

- **Thunderstorm in the model:** hours whose weather code is a thunderstorm (WMO 95, 96 or 99), with the highest CAPE (instability) as context. Most models infer thunderstorms from instability, not a storm forecast.
- **Heavy rain rate:** hours with more than 7.6 mm of precipitation, the AMS Glossary definition of heavy rain.
- **Gale-force wind:** hours with a mean wind of 34 knots (63 km/h) or more, Beaufort force 8. The strongest gust is shown for context.

A signal does not mean an event will happen, and no signal does not rule one out. Hours without data are counted and reported, never treated as calm. Models rarely forecast hail itself: Open-Meteo reports hail codes (96 and 99) only from models with an explicit hail forecast, such as DWD ICON over central Europe. Tempest rates the hail environment with a separate index instead.

## Hail risk

Hail risk is the **Significant Hail Parameter (SHIP)** from NOAA's Storm Prediction Center, which Tempest works out from Open-Meteo's model forecast. It is a **model-derived index, not a hail forecast or a warning**: it rates whether the air would support hail of 5 cm or larger *if* thunderstorms form. Below 1 the environment does not favour significant hail, above 1 it does, and above 4 it is very favourable. Smaller hail can fall at any value.

- **Forecasts** shows the highest value in the next 72 hours for the selected place, the highest per day (in words as well as numbers) and the ingredients behind the peak hour.
- **Radar** offers it as a globe layer on the same 11 × 11 grid as the other forecast layers, for the next 48 hours.
- The formula follows SHARPpy's implementation, which SPC checked: SHIP = −(MUCAPE × mixing ratio × 700–500 hPa lapse rate × 500 hPa temperature × 0–6 km shear) / 42,000,000, with SPC's limits and scaling.
- Approximations: Tempest uses model pressure levels, not a full sounding. The CAPE Open-Meteo reports does not say which parcel it lifts (SPC uses the most-unstable one). The parcel's moisture is the highest of the surface and the levels within 300 hPa above it, and the shear is from the 10 m wind to the wind interpolated to 6 km above ground.
- The index was developed from US hail reports and has not been tested for southern Africa. An hour with any missing ingredient has no value, never zero. Official warnings come first; SAWS warnings that mention hail are tagged as such.

## Fishing: sea conditions against your limits

**Fishing** checks the next seven days at sea for the selected place against limits you set yourself. Search for a harbour or coastal town, or select a point at sea on the Explore globe.

The page puts the answer first: one block for each of the first three days with daylight left, with its longest stretch within your limits and the wind, gust and wave ranges in it; the four days after that as single rows marked "less certain"; your limits folded into one line with an Edit button; then the hour-by-hour grid (48 hours at a time, from now or from any of the seven days), tides and moon side by side, and the longer explanations under "About this data".

**Compare saved spots** puts up to four saved places side by side for the same seven days, each in its own local time, and marks the one with the longest window within your limits each day. SAWS warnings count at every spot they cover; if some or all cannot be loaded, the page says they are not included. Saved places with no sea nearby are named and left out. Each spot costs about 28 Open-Meteo calls.

- **Data:** waves, swell, wind waves, surface current, sea temperature and sea level from Open-Meteo's [Marine API](https://open-meteo.com/en/docs/marine-weather-api), at the nearest sea cell. Wind, gusts and visibility come from Open-Meteo's weather model at its nearest sea cell. One check costs about 26 Open-Meteo calls (see open sea, below) and is cached for 10 minutes. The page shows where the sea forecast point is, how far it is from the selected point, and a warning when it is more than 25 km away.
- **Open sea:** the nearest sea cell can sit in a bay or behind a headland, where the sea is much calmer than where a boat goes. At Witsand, for example, the coastal cell gave 0.7 m while the open sea 20 km out gave 1.4 m, which matched an independent GFS-based forecast. So Tempest also samples waves 10, 20 and 40 km out in eight directions (points on land are dropped), and checks your wave-height and period limits against the roughest open sea within the distance you choose (10, 20 or 40 km; 20 by default), as well as at the coast. An hour with open-sea values missing cannot pass.
- **Inland:** where the marine model has no sea, the page says so. It never shows missing waves as calm.
- **Your limits:** highest mean wind, highest gust, highest significant wave height, shortest wave period (0 turns it off), how far out you go and daylight only. They are entered in your units, checked against sensible ranges, and stored in this browser's localStorage only. The starting values (25 km/h, 35 km/h, 1.5 m, 6 s, daylight only) are a starting point, not advice.
- **Each hour** is within your limits, outside them (with the reasons in words), under a SAWS marine warning, or "cannot check" when the model sent no value for something you set a limit on. An hour with missing data is never counted as within your limits, but a known breach still counts. The **hour grid** (hours across, Windfinder-style) has rows for your limits, sky, wind, gusts, open-sea waves, period, swell, the WW3 second opinion, tide, air temperature and rain. Each cell shows the value, with an arrow for direction and darker shading for stronger values; values over your limits get a bar and are read out as such. Status is shown by pattern as well as colour. A 1 h / 3 h switch sets the column width; in the 3 h view each column's limits mark is the worst of its three hours. Selecting a time opens that hour's full detail.
- **Windows:** runs of two or more consecutive hours within your limits are listed at the top.
- **SAWS marine warnings come first.** Tempest checks its SAWS copy at the selected place and at the sea forecast point, because SAWS marine warning areas reach offshore. A Damaging Waves, Damaging Winds or Storm Surge warning marks every hour it covers as outside your limits, whatever the forecast says. Other SAWS warnings for the place are listed. Outside South Africa the page says no official marine feed is connected.
- **Tides** are high and low water found in the model's hourly sea level (tide plus surge). Times are within about half an hour, heights are rough, and the page links to the SA Navy Hydrographic Office. They are not for navigation.
- **Second opinion** in the hour grid and the hour detail: NOAA's GFS wind and GFS-Wave (WAVEWATCH III) waves for the same spot, the models behind free forecasts such as Windfinder's (two more Open-Meteo calls). It is for comparison only; limits are checked against Tempest's own forecast, and values above your limits are flagged.
- **Moon and solunar times** for the week: moon phase, moonrise and moonset, major periods (two hours around the moon overhead or underfoot), minor periods (an hour around moonrise and moonset) and a 1–4 day rating (higher near new and full moon, and when a major period falls around sunrise or sunset). They are worked out in the browser with [SunCalc](https://github.com/mourner/suncalc), within about 10 minutes of almanac times, and are labelled as a traditional guide, not a forecast.
- **Limits of the data:** wave models work on cells several kilometres wide and do not resolve harbour mouths, river bars, reefs or the surf line. Tempest only compares the forecast with your limits. It does not decide what is safe, and the page points to the SAWS marine forecast and the NSRI.

## Insights: history, anomalies and forecast verification

**Insights** covers the selected place's recent climate and how well recent forecasts did. All history is **ERA5 reanalysis** from Open-Meteo's [Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api). ERA5 blends observations with a weather model on a 0.25° grid (about 25 km); it is not station data, and the page says so.

- **Last 12 months:** monthly mean temperature and precipitation totals, plus the last four complete seasons. Seasons are named by their months ("Dec 2025 – Feb 2026"), so they read the same in both hemispheres.
  - A month counts only when ERA5 has every one of its days. ERA5 runs about 5 days behind, so the current month appears once it is complete. Partial months are left out, never estimated.
- **Compared with 1991–2020:** the WMO standard reference period. Temperature is shown as a difference; precipitation as a percent of the average, left blank where the average is near zero.
  - Thirty years of daily data costs about 800 of the 10,000 free Open-Meteo calls a day. It loads only when you press the button, and the result is saved in this browser (localStorage, per place, up to 24 places).
  - If any month has fewer than 30 complete years, the page says so.
- **How recent forecasts did:** hourly 2 m temperature forecasts as issued 1–7 days ahead, from Open-Meteo's [Previous Runs](https://open-meteo.com/en/docs/previous-runs-api) archive, compared with ERA5 for the same hours over the last 40 days.
  - Each lead day shows mean absolute error, bias (forecast minus ERA5), and the number of hours and days compared. Only hours with both values count.
  - The page states the method and its limits: reanalysis is not a thermometer, the two grids differ, consecutive hours are not independent, and one place over one month says little about a model in general.
- **Reproducible:** every section links to the exact request it used, and both grid cells (with elevation) are shown.
- **Grid cell:** ERA5 is requested with Open-Meteo's default land-preferring cell. The plain nearest cell can be sea for a coastal place; for Cape Town it lies in False Bay and reads about 1.6 °C cooler in November.
- **No forecast archive of its own:** Tempest has no server, and Open-Meteo's terms neither allow nor forbid storing responses, while its archive (from 2024) already records forecasts as issued.

## SAWS relay

`relay/` is a Cloudflare Worker on the free plan (no card needed: 100,000 requests a day). It shares the SAWS reading code with the GitHub copy (`build/sawsWarnings.ts`) and answers `GET /saws-warnings.json` with the same JSON.

- It keeps its answer in Cloudflare's edge cache for 2 minutes (30 seconds when something failed that is worth retrying), so SAWS is asked at most about once every 2 minutes per Cloudflare data centre.
- SAWS never changes a published warning file, so the relay keeps parsed files in Workers KV and fetches only new ones. That keeps each request under the free plan's 50 subrequests. A file that cannot be read is not kept, so it is tried again. A long backlog is read over a few requests. Until everything is read the answer has the status `partial` and names what is missing.
- Only Tempest's own origins get CORS access. The relay stores and logs nothing about visitors, and never receives a location: the app matches warning areas in the browser. Cloudflare sees visitors' IP addresses, as any web host does.
- Its tests and type checks run with the rest of the project (`npm test`, `npm run typecheck`).

Deploying it (once, from `relay/`):

1. Create a free Cloudflare account and open **Workers & Pages** once, which asks you to pick a `workers.dev` subdomain.
2. `npm install`, then `npx wrangler login` and approve in the browser.
3. `npx wrangler kv namespace create SAWS` and put the id it prints in `wrangler.toml` (the id is not a secret).
4. `npx wrangler deploy`, then set `SAWS_RELAY_URL` in `src/services/warnings.ts` to the printed URL plus `/saws-warnings.json`.

## Install and offline use

Tempest has a web app manifest and a small service worker (written for this project, no library), so supporting browsers offer to install it.

- The service worker stores only Tempest's own files: the page, its scripts, styles, fonts and icons, and Cesium's static files when first used. Each deploy gets a new cache and the old one is deleted.
- Weather, warning, place-search and Cesium ion requests go to other sites and are never stored by the service worker. Offline, Tempest opens and shows the bundled low-resolution globe, and every data view says it could not reach its source. It never shows old data as current.
- The page itself is always fetched fresh when online, so a new deploy is picked up on the next visit.

## Privacy

Tempest has no accounts, no server of its own and no analytics or tracking.

- Your browser sends search text and selected coordinates directly to Open-Meteo for place search and weather data. Search text also goes to Photon (run by komoot), with the selected place rounded to 0.1° (about 10 km) so nearby streets come first. Your browser sends the coordinates to the US, Canadian or German weather service when Tempest checks warnings for a place they might cover. South African warnings come from Tempest's own relay on Cloudflare (or its copy on GitHub Pages), which return every warning in force, so no coordinates are sent for them. Those services see your IP address, as with any website.
- Globe imagery is loaded from Cesium ion when a token is configured. The rain-now and satellite layers load map tiles from LibreWXR for the area in view; your selected place is not sent.
- "Use my location" asks the browser for permission, and only when chosen. The position is rounded to about 1 km and then used like any other selected place.
- Share links carry the place's name and coordinates after the `#`, which browsers do not send to the host. A link to an address shows that address.
- Units, the last selected place, saved places, display settings, fishing limits, the spots you compare and loaded climate normals are stored in this browser's localStorage only. Clearing site data removes them.

## Browser support and testing

Tempest targets browsers from about 2022 onwards with WebGL 2: Chrome and Edge 107+, Firefox 104+ and Safari 16+. Newer features such as `:has()` and `text-wrap` only refine the styling.

Beyond the unit tests (`npm test`), the production build has been checked in real browser engines with scripted runs. The engines were Chromium, Firefox and WebKit (Safari's engine), all headless and using software WebGL.

- **Screen sizes and devices:** every view at five widths from 1440 to 360 px, plus emulated iPhone 13, iPad and Pixel 7. An [axe-core](https://github.com/dequelabs/axe-core) accessibility scan finds no violations, and no view scrolls sideways.
- **Touch:** taps, one-finger drags, two-finger pinches and sheet drags. A drag rotates the globe without selecting, a pinch never zooms the page, and every touch target is at least 24 px.
- **Network faults on every view:** overloaded server (503), rate limiting (429), dropped connection, unreadable and wrongly shaped responses, 30–90 % of values missing, slow 3G, and an outage followed by recovery. Each view shows its own error with "Try again", missing values stay missing (never zero), and Try again recovers once the service is back. Temporary failures are retried twice automatically, and requests time out after 20 seconds.
- **Out-of-order answers:** a slow answer for a place the user has already left never replaces the newer place's data.
- **Awkward places:** both poles, polar night and midnight sun, both sides of the date line, UTC+14, half-hour and 45-minute offsets, open ocean, 0° 0°, below sea level and Everest.
- **Browser conditions:** device time zone and language (the place's own time zone is always used), storage that is corrupted, full or blocked, Windows high contrast and reduced motion.
- **Long sessions:** 30 cycles through every view with layer playback, place changes and chart switching. Memory levels off, and event listeners and page elements do not grow.
- **Installability and offline use:** checked in Chromium against the live site.

Not yet checked: Safari itself and real phones and tablets. WebKit is Safari's engine but not Safari, touch was emulated, and frame rates were measured only with software rendering.

## Known limitations

- **Model data, not observations.** "Now" is the model's estimate for the grid point, not a station reading. Forecast layers are model fields on a 1° grid.
- **Observed rain over southern Africa is a satellite estimate, not radar,** because no South African radar data is openly available. It comes from a free best-effort service (LibreWXR) that may slow down or stop.
- **Official warnings for four countries only:** the US, Canada, Germany and South Africa. Elsewhere Tempest says no feed is connected and links to the national services. South African warnings come through Tempest's relay, at most a few minutes old; when the relay is down they come from a copy that GitHub refreshes every 15 minutes at best and often later.
- **Open-Meteo free tier.** Non-commercial use only, up to 600 calls a minute and 10,000 a day per IP address. Forecast layers use about 121 calls per grid, and climate normals about 800 calls, once per place. Heavy use can hit the limits, and Tempest then shows the error.
- **No forecast archive of its own.** Verification relies on Open-Meteo's archive, which starts in 2024 and compares with ERA5 reanalysis, not stations.
- **Large globe download.** CesiumJS is about 1 MB gzipped, and Cesium's static files take 7.6 MB on the server. They load only when the globe is shown. The rest of the app is about 120 KB gzipped, plus about 190 KB for charts when first used.
- **The Cesium ion token is visible** in the shipped JavaScript, as on any static site. It is limited by scope and allowed URLs (see above).
- **Sea forecasts are coarse.** Wave models do not resolve harbours, bars, reefs or the surf line, and tides come from model sea level, not tide tables.
- **English only,** with times in each place's own time zone.

## Future work

- More official warning feeds, which would need a small server for providers that block browser requests.
- Testing on Safari and on real phones and tablets.
- A forecast archive, if Tempest ever gets a server, to verify forecasts against stations as well as reanalysis.

## Deployment

Pushes to `main` run `.github/workflows/deploy.yml`, which type-checks, lints, tests, builds and publishes `dist/` to GitHub Pages at <https://jancocalitz.github.io/Tempest/>.

One-time setup: GitHub → Settings → Pages → Build and deployment → Source: **GitHub Actions**.

## Data and attribution

The globe is rendered with [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0). Imagery credits are shown on the globe as each provider requires; Natural Earth imagery is public domain.

Suburbs, streets and addresses in the place search are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), found through [Photon](https://photon.komoot.io/).

Weather data is provided by [Open-Meteo.com](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tempest is not a warning authority — always follow your national meteorological service and local emergency guidance.
