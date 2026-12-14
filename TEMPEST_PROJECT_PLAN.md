# Tempest — Project Plan & Coding-Agent Brief

> **Tagline:** Explore the weather. Understand the world.  
> **Repository:** https://github.com/JancoCalitz/Tempest  
> **Initial hosting target:** GitHub Pages  
> **Initial scope:** Personal, non-commercial project; browser-based responsive web application.

---

## 1. Instructions for the coding agents

You are helping build **Tempest**, a feature-rich global weather exploration and forecasting application.

Treat this document as the product direction and working specification. Before making changes:

1. Inspect the entire existing repository, including its current branch, files, package manager, scripts, configuration, and uncommitted changes.
2. Report what already exists and identify the smallest safe next step.
3. Do not overwrite, delete, rename, or replace existing files or functionality without first understanding their purpose.
4. Do not assume the repository is empty. Adapt the plan to the actual codebase.
5. Do not generate a huge implementation in one step. Work in small, reviewable phases.
6. After each phase, run the relevant checks (type-check, lint, tests, and production build where available) and report the results.
7. Do not claim a feature works unless it has actually been implemented and tested.
8. If a requirement is ambiguous or a dependency/API has changed, explain the issue and propose the safest option before making a consequential choice.
9. Keep dependencies purposeful. Avoid adding multiple libraries that solve the same problem.
10. Do not introduce secrets, private API keys, personal tokens, or credentials into frontend code, Git history, or committed configuration.

### Expected agent workflow

For each task:
- State the intended change and the files likely to be affected.
- Inspect relevant existing files before editing.
- Implement only the agreed scope.
- Add or update tests where practical.
- Run checks and fix regressions caused by the change.
- Summarise what changed, what was tested, any limitations, and the recommended next task.

If the repository has no agent-specific instruction file, create a concise `AGENTS.md` that captures these working rules and points to this project plan. Do not create a second conflicting set of instructions if one already exists.

---

## 2. Product vision

Tempest is a global weather exploration and forecasting platform. It should feel like an interactive weather instrument, not a basic weather app with a map placed behind a forecast card.

The defining experience is a **real, interactive 3D Earth** that users can rotate, zoom, explore, and use to select locations. Weather information and visual layers should be connected to the globe and to a clear forecast timeline.

The product should combine:
- A polished, interactive 3D globe.
- Current conditions and forecasts for locations worldwide.
- Animated weather layers and a time-control timeline.
- Detailed local weather dashboards.
- Severe-weather awareness, including thunderstorms and hail-risk information where reliable data exists.
- Comparison of numerical weather prediction models.
- Historical weather analysis and, eventually, forecast-accuracy tracking.
- Saved locations, comparisons, alerts, and personal weather insights.

### Product principles

1. **Globe-first:** the globe is a central interactive feature, not a decorative background.
2. **Evidence-aware:** distinguish measured/observed data, model forecasts, nowcasts, derived risk estimates, and official warnings.
3. **Honest uncertainty:** forecast confidence decreases with lead time and varies by location and weather variable. Do not present uncertain predictions as facts.
4. **Global, but locally useful:** support worldwide exploration while making local conditions easy to understand.
5. **Responsive by design:** one application should adapt to desktop, tablet, and mobile.
6. **Performance-conscious:** maintain smooth interaction and provide lower-cost rendering options for less capable devices.
7. **Incremental delivery:** establish a dependable core before adding complex overlays and advanced modelling.

---

## 3. Target users and use cases

The initial user is someone who enjoys exploring weather globally and wants more depth than a standard daily forecast.

Key use cases:
- Open Tempest and explore the Earth by rotating and zooming the globe.
- Search for a city, town, or place and inspect its current weather.
- Select a location on the globe and see its forecast.
- Play through a weather timeline to understand how conditions change.
- Inspect rain, cloud, wind, temperature, and other available weather layers.
- Compare the forecasts of different weather models.
- Investigate potential thunderstorms and hail risk without confusing model guidance with official warnings.
- Compare weather between saved locations.
- Explore historical weather and seasonal patterns.

---

## 4. Main application areas

The intended top-level navigation has five sections. The first release does not need to implement all five completely; the structure can be introduced progressively.

### 4.1 Explore

The primary landing experience:
- Interactive 3D Earth.
- Drag/pointer rotation and touch rotation.
- Scroll/pinch zoom.
- Smooth zoom from global view to a selected region.
- Search for a location.
- Select a location on the globe.
- Show a compact weather summary for the selected location.
- Show saved/favourite locations.
- Day/night terminator if it can be implemented cleanly.
- Layer controls for available weather visualisations.

### 4.2 Radar

A weather-visualisation workspace:
- Precipitation/radar imagery where a suitable provider offers coverage.
- Cloud and satellite imagery where available.
- Forecast precipitation overlays where supported.
- Timeline with play, pause, step backward/forward, and speed control.
- Clear labels for observation time, forecast time, and data source.
- Layer opacity and visibility controls.
- A visible indication when data is unavailable or coverage is limited.

**Important:** radar/satellite observations, numerical model forecasts, and nowcasts are different data types. Never label forecast precipitation as live radar. Global radar coverage is not uniform; show provider coverage and timestamp information.

### 4.3 Forecasts

Location-focused weather information:
- Current temperature and feels-like temperature.
- Daily high/low.
- Precipitation probability and amount.
- Wind speed, direction, and gusts.
- Humidity, cloud cover, pressure, UV, visibility, and other available variables.
- Sunrise and sunset.
- Hourly forecast.
- Daily forecast.
- Extended forecast up to the provider's supported range.
- Units and timezone appropriate to the selected location, with user-configurable preferences.

Do not imply that a long-range forecast is equally reliable at every lead time. Show forecast horizons and uncertainty clearly.

### 4.4 Lab

A weather-model exploration area:
- Compare model outputs for a selected location or region.
- Candidate models include ECMWF IFS/AIFS, NOAA GFS, DWD ICON, and other models available through the chosen provider.
- Compare temperature, precipitation, wind, and other common variables where comparable data exists.
- Show model run/initialisation time, valid time, update time, and source.
- Show model disagreement as disagreement, not automatically as a probability of severe weather.
- Later: allow a user-defined weighted estimate, model-agreement indicators, and historical model performance.

Only compare values that are meaningfully comparable. Document differences in resolution, update frequency, coverage, and variable definitions.

### 4.5 Insights

Historical and analytical tools:
- Historical temperature and rainfall.
- Monthly and seasonal comparisons.
- Temperature/rainfall anomalies relative to a clearly stated baseline.
- Historical extremes where supported by the source.
- Location-to-location comparisons.
- Later: forecast accuracy tracking using archived forecasts and subsequent observations.

Do not call a climate average a forecast. Keep historical observations, reanalysis, and future forecasts clearly distinguished.

---

## 5. Severe weather and safety-related information

Severe weather is an important part of Tempest, but it must be represented responsibly.

Potential features:
- Thunderstorm potential/probability where a provider supplies a suitable variable.
- Hail-risk guidance only where a defensible source or documented model-derived method exists.
- Heavy-rainfall indicators.
- Strong-wind indicators.
- Heat/cold indicators.
- Flood guidance where an appropriate source is available.
- Cyclone/tropical-storm information from authoritative sources.
- Official weather warnings from national meteorological services where accessible.

### Required presentation rules

- Separate **official warnings** from **Tempest/model-derived risk estimates**.
- Identify the provider/source and the time the data was issued or retrieved.
- Display the valid period and geographic coverage.
- Explain that a model-derived hail or thunderstorm indicator is not confirmation that an event will occur.
- Do not invent warning levels, probabilities, or severity classifications.
- If no authoritative warning feed is available for a region, say so instead of implying there are no risks.
- Link to the relevant official source when possible.
- Avoid presenting Tempest as an emergency-warning authority. Users should follow local official alerts and emergency guidance.

---

## 6. Responsive experience

Build **one responsive web application**, not separate desktop and mobile applications.

The same core application state and weather services should power all screen sizes. Layout and interaction controls should adapt.

### Desktop

- Large central globe/map workspace.
- Search and navigation accessible without obscuring the globe.
- Side panel for selected location and weather details.
- Layer controls.
- Timeline near the bottom of the globe workspace.
- Keyboard and mouse support.

### Tablet

- Globe remains the primary workspace.
- Panels become narrower, collapsible, or overlay-based.
- Controls remain touch-friendly.
- Avoid forcing the desktop layout onto a narrow tablet.

### Mobile

- Globe can use most of the available screen.
- Floating search and layer controls.
- Bottom navigation.
- Selected-location details in a swipeable or expandable bottom sheet.
- Compact timeline with touch-friendly controls.
- Support drag, pinch, and tap interactions.
- Avoid tiny controls and panels that cover the entire globe unnecessarily.

### Responsive implementation guidance

Use CSS breakpoints and layout capabilities rather than relying only on user-agent detection. Consider viewport dimensions, orientation, pointer/touch input, and rendering capability when choosing presentation and graphics quality.

---

## 7. Recommended technical direction

This is the proposed starting stack. Inspect the repository before introducing or changing dependencies.

### Frontend

- **React** for the UI.
- **TypeScript** for type safety.
- **Vite** for development and production builds.
- **CesiumJS** as the initial 3D globe engine because the globe is a defining product feature.
- A consistent styling approach (for example, CSS modules or Tailwind CSS). Choose one based on the existing repository; do not add both without a clear reason.
- **Apache ECharts** or another single charting library for forecast and historical charts, if/when needed.
- A lightweight, maintainable state-management approach. Start with React state/context where sufficient; add a dedicated library only when real complexity justifies it.

### Globe and mapping

Start with CesiumJS. Validate:
- Globe rendering in supported desktop browsers.
- Mouse drag, scroll zoom, touch drag, and pinch zoom.
- Selecting locations.
- Smooth camera transitions.
- Rendering performance on a typical mobile device.

Do not add a second map engine immediately. Consider MapLibre later only if a concrete requirement for detailed 2D local maps or a particular overlay cannot be met cleanly with the initial approach.

### Weather data

Start with **Open-Meteo** for initial weather data integration:
- Forecasts and current conditions.
- Hourly and daily variables.
- Geocoding/location search.
- Historical weather and model-related endpoints where appropriate.
- Air quality or other additional datasets only when needed.

Open-Meteo is a starting provider, not a guarantee that every desired layer or warning is available. Check current API documentation, limits, terms, attribution, and variable availability before implementing each feature.

Required attribution: display an appropriate “Weather data by Open-Meteo.com” attribution with a link wherever its data is presented, in accordance with its data licence.

Potential later data sources:
- ECMWF Open Data for direct model datasets.
- National meteorological services for official warnings.
- A radar/satellite provider with suitable geographic coverage and permitted use.
- Other providers for specialist data when licensing, availability, and reliability are understood.

Do not scrape websites or use undocumented endpoints as a substitute for an approved data source.

### Backend and persistence

**Do not build a backend for the first milestone unless a real requirement makes it necessary.**

GitHub Pages is static hosting. It can host the built frontend but cannot run an ASP.NET Core server process or scheduled data collection.

For the first release:
- Call suitable public APIs from the browser if their CORS, usage terms, and security model permit it.
- Store simple user preferences and favourites locally using browser storage.
- Do not put secret API keys in the frontend.
- Do not claim that browser storage synchronises across devices.

Possible later backend:
- ASP.NET Core Web API.
- PostgreSQL, with PostGIS if spatial queries become necessary.
- Scheduled/background jobs for collecting forecast runs and observations.
- Server-side caching and provider integrations.
- User accounts and cross-device synchronisation, if genuinely needed.

A backend becomes important for private credentials, shared persistent data, scheduled collection, reliable forecast-verification history, or multi-device accounts.

---

## 8. Initial architecture boundaries

Keep the application organised so UI components do not directly own API logic.

Suggested conceptual areas (adapt to the repository's conventions):

- `app/` — application shell, routing, global providers.
- `components/` — reusable UI components.
- `features/globe/` — Cesium viewer, camera controls, globe interactions.
- `features/search/` — location search and selection.
- `features/weather/` — current conditions and forecast presentation.
- `features/layers/` — map/weather layer controls and visualisations.
- `features/timeline/` — time selection and playback controls.
- `features/models/` — model comparison (later phase).
- `features/alerts/` — warning and risk presentation (later phase).
- `services/` — API clients and external provider adapters.
- `types/` — shared TypeScript types.
- `utils/` — unit conversion, formatting, date/time helpers.
- `config/` — safe public configuration.
- `styles/` — global design tokens and shared styles.

This is a guide, not a requirement to create every folder immediately. Avoid empty folders and premature abstraction.

### Data and UI separation

- Create typed data contracts for locations, current conditions, hourly forecasts, daily forecasts, and source metadata.
- Keep provider-specific response shapes inside provider adapters.
- Convert provider responses into application-level types before components consume them.
- Keep loading, empty, error, stale-data, and unavailable-coverage states explicit.
- Include source and timestamp metadata with weather data.
- Use a consistent unit-conversion/formatting layer rather than converting values in individual components.

---

## 9. Design direction and visual identity

Tempest should feel modern, atmospheric, technical, and slightly playful — professional enough to trust, but not sterile.

Suggested direction:
- Dark-first interface, with a carefully designed light theme considered later.
- Deep navy/charcoal surfaces.
- Atmospheric accent colours used with restraint.
- Clear contrast and readable typography.
- Subtle motion and transitions; avoid excessive visual effects.
- Weather visualisations should be legible and informative, not merely decorative.
- The globe should have visual priority.
- Panels should feel like instruments around the globe rather than a generic admin dashboard.

The name is **Tempest**. Use it consistently in the application title, README, and UI. Do not assume a domain name or social handle is available.

### UX requirements

- Always make the selected location obvious.
- Make the currently selected date/time obvious when using a timeline.
- Label units clearly.
- Distinguish local time from UTC when relevant.
- Provide loading and error feedback.
- Avoid sudden camera jumps; use controlled transitions.
- Respect reduced-motion preferences where possible.
- Ensure important information is not communicated by colour alone.
- Provide keyboard-accessible controls and sensible focus states.

---

## 10. Phased roadmap

Build and verify each phase before moving on. The order can be adjusted if repository inspection reveals existing work.

### Phase 0 — Repository assessment and foundation

1. Inspect repository and current project state.
2. Identify existing framework, package manager, scripts, and conventions.
3. Confirm default branch and current deployment configuration.
4. Identify any existing tests, linting, and type-checking.
5. Propose a minimal implementation plan based on the actual repository.
6. Establish or update project documentation and agent instructions without overwriting useful existing content.

**Exit criteria:** clear understanding of the repository and an agreed first implementation step.

### Phase 1 — Application shell and visual foundation

1. Ensure the app runs locally.
2. Establish the Tempest application shell and responsive layout.
3. Add navigation structure for Explore, Radar, Forecasts, Lab, and Insights (sections may be placeholders initially).
4. Establish typography, spacing, colours, panels, buttons, and responsive behaviour.
5. Add loading, error, and empty-state patterns.
6. Add application metadata and a suitable favicon/app identity if assets are available or can be created appropriately.

**Exit criteria:** a polished responsive shell that builds successfully on desktop and mobile.

### Phase 2 — Interactive 3D globe

1. Integrate CesiumJS.
2. Render a real interactive Earth.
3. Implement mouse and touch rotation.
4. Implement scroll and pinch zoom.
5. Add smooth camera transitions.
6. Add basic location selection.
7. Ensure globe controls do not conflict with page scrolling or other UI controls.
8. Add sensible rendering fallbacks or a clear unsupported-device message if WebGL is unavailable.

**Exit criteria:** globe interaction feels reliable on desktop and mobile, with no major layout or performance regressions.

### Phase 3 — Location search and first live weather

1. Add location search using a suitable geocoding provider.
2. Support selecting a search result and moving the globe camera to it.
3. Fetch current weather for the selected coordinates.
4. Display current conditions and a compact weather summary.
5. Add hourly and daily forecast data.
6. Display source attribution and data timestamps.
7. Add loading, error, and no-result handling.
8. Add unit preferences and local-time presentation.

**Exit criteria:** a user can search for a place, select it, and see correctly labelled live weather/forecast data.

### Phase 4 — Weather layers and timeline foundation

1. Define a layer interface and metadata contract.
2. Add the first genuinely data-backed visual layer that is feasible with the chosen provider.
3. Add layer visibility and opacity controls where applicable.
4. Add timeline selection and playback UI.
5. Make the selected valid time drive the displayed layer/data.
6. Label observation versus forecast time accurately.
7. Display coverage and source limitations.

**Exit criteria:** at least one weather layer is connected to real data and the timeline changes the displayed time correctly. Do not create fake radar imagery or pretend a static texture is live weather.

### Phase 5 — Detailed forecast experience

1. Build a detailed selected-location weather view.
2. Add hourly and daily charts.
3. Add precipitation, wind, humidity, UV, sunrise/sunset, and other supported variables.
4. Add saved locations and comparisons.
5. Refine responsive panels and mobile bottom-sheet behaviour.

**Exit criteria:** users can inspect and compare detailed forecasts for multiple locations.

### Phase 6 — Model comparison laboratory

1. Confirm which models and variables the chosen data provider exposes.
2. Build a model/source selector.
3. Compare common forecast variables.
4. Show run time, valid time, and source for each model.
5. Visualise disagreement carefully.
6. Add explanations of model differences and uncertainty.

**Exit criteria:** model comparisons use real, labelled, comparable data and do not imply certainty that the data cannot support.

### Phase 7 — Severe weather and official warnings

1. Identify authoritative warning sources and their geographic coverage.
2. Integrate official warnings only where permitted and technically reliable.
3. Add separate model-derived thunderstorm/rain/wind risk indicators where data supports them.
4. Investigate hail-risk data and methodology before exposing a hail indicator.
5. Clearly label source, issue time, valid time, confidence/limitations, and coverage.
6. Provide links to official sources.

**Exit criteria:** official alerts and model-derived risk are visibly distinct, sourced, timestamped, and appropriately qualified.

### Phase 8 — Historical insights and forecast verification

1. Add historical weather queries.
2. Build monthly and seasonal summaries.
3. Add anomaly comparisons with a stated reference period.
4. Design a forecast archive if provider terms and storage allow it.
5. Compare archived forecasts with subsequent observations.
6. Report verification metrics with transparent methodology and sample sizes.

**Exit criteria:** historical analysis is reproducible and forecast accuracy claims are backed by stored data and a documented method.

### Phase 9 — Polish, performance, and release

1. Test common desktop, tablet, and mobile sizes.
2. Test supported browsers and real touch devices.
3. Profile globe rendering and layer performance.
4. Add reduced-quality options for weaker devices.
5. Add PWA support only after the core application is stable.
6. Review accessibility, error states, privacy, and attribution.
7. Configure and test GitHub Pages deployment.
8. Document known limitations and future work.

**Exit criteria:** a reliable public static deployment with documented limitations and no known critical regressions.

---

## 11. GitHub Pages deployment requirements

The repository is named `Tempest`, so if it is deployed as a GitHub project site, the expected URL format is:

`https://jancocalitz.github.io/Tempest/`

For Vite, the project-site base path should therefore be:

`/Tempest/`

Before changing configuration, inspect the actual Vite config and merge the setting without removing existing plugins or options.

Deployment direction:
- Use GitHub Actions to install dependencies, build the application, upload the build output, and deploy to GitHub Pages.
- Configure repository Settings → Pages → Build and deployment → Source: GitHub Actions.
- Use the repository's actual default/deployment branch in the workflow.
- Keep the correct package-manager lockfile and use its matching install command.
- Confirm the built output path (normally `dist`) matches the workflow artifact path.
- Test the deployed URL, asset paths, refresh behaviour, and navigation.
- If client-side routing is used, choose a GitHub Pages-compatible strategy (for example, hash-based routing unless a deliberate fallback solution is configured).

GitHub Pages only serves static files. It does not run an ASP.NET Core backend or scheduled background jobs.

---

## 12. Data integrity, licensing, and security

- Check current provider documentation and terms before integration.
- Attribute Open-Meteo data as required by its CC BY 4.0 data licence.
- Respect provider rate limits and fair-use requirements.
- Cache requests appropriately; avoid firing API calls on every globe movement or render.
- Debounce location search.
- Do not commit secrets or credentials.
- Treat all external API responses as untrusted input and validate/normalise them.
- Do not imply that a missing data point means zero.
- Display timestamps and timezones correctly.
- Handle provider outages and partial data.
- Keep third-party asset, imagery, tile, and library licences in mind.
- Do not use a data source in a way its terms prohibit.
- Add attribution and licence notes to project documentation.

---

## 13. Quality requirements

### Functional
- Search and location selection work reliably.
- Globe controls work with mouse and touch.
- Weather values are correctly mapped and formatted.
- Timeline state and displayed data remain synchronised.
- Saved locations persist as expected.
- Errors and unavailable data are handled explicitly.

### Responsive
- No essential control is inaccessible on small screens.
- Globe remains usable in portrait and landscape.
- Panels do not permanently obscure the main interaction.
- Touch targets are appropriately sized.

### Performance
- Avoid unnecessary globe reinitialisation.
- Avoid excessive API requests.
- Debounce high-frequency user input where appropriate.
- Lazy-load heavy features when practical.
- Provide graceful behaviour on lower-powered devices.

### Maintainability
- TypeScript types should be meaningful, not bypassed with widespread `any`.
- Keep provider logic out of presentation components.
- Use reusable components where repetition is real.
- Avoid premature abstraction.
- Keep dependencies and configuration understandable.
- Add tests for important data transformations and calculations.

---

## 14. First task for the coding agents

**Do not start by implementing the entire roadmap.**

Start with this task:

1. Inspect the repository at its current state.
2. Report the existing structure, framework, package manager, scripts, and deployment setup.
3. Identify any risks or existing work that the plan must preserve.
4. Recommend the smallest set of changes needed to establish Phase 0 and Phase 1.
5. If the repository is empty, propose the initial React + TypeScript + Vite setup with CesiumJS planned for Phase 2; do not install a large collection of future dependencies yet.
6. Wait for approval before making broad structural changes if the repository contains existing code or configuration.

The first implementation milestone should be a responsive Tempest application shell that builds and runs cleanly. The 3D globe comes next.

---

## 15. Useful official documentation

Check these sources for current details when implementation begins:

- Repository: https://github.com/JancoCalitz/Tempest
- Vite static deployment / GitHub Pages: https://vite.dev/guide/static-deploy.html
- GitHub Pages documentation: https://docs.github.com/en/pages
- CesiumJS documentation: https://cesium.com/learn/cesiumjs/ref-doc/
- Open-Meteo documentation: https://open-meteo.com/en/docs
- Open-Meteo historical forecast API: https://open-meteo.com/en/docs/historical-forecast-api
- Open-Meteo data licence: https://creativecommons.org/licenses/by/4.0/

Documentation and provider terms can change. Verify the current guidance rather than relying on copied examples indefinitely.

---

## 16. Definition of success

Tempest succeeds when a user can open it on a desktop or phone, interact naturally with a real 3D Earth, explore a location, understand its current and forecast weather, and progressively investigate weather patterns and model guidance — all while being able to tell what is observed, what is forecast, where the information came from, and how uncertain it is.

**Build the foundation properly. Make the globe excellent. Add weather intelligence in layers.**
