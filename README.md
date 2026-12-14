# Tempest

Explore the weather. Understand the world.

Tempest is a browser-based weather explorer built around an interactive 3D Earth. Pick any place on the globe and inspect its current conditions, forecast, weather layers, model guidance and history — with every value labelled by source, time and uncertainty.

It is a personal, non-commercial project under active development. See [TEMPEST_PROJECT_PLAN.md](TEMPEST_PROJECT_PLAN.md) for the roadmap.

## Stack

React · TypeScript · Vite · CSS Modules · CesiumJS · Vitest · oxlint. Open-Meteo (weather data) is added in a later phase.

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

| Input | Action |
|---|---|
| Drag / one-finger drag | Rotate |
| Scroll / pinch | Zoom |
| Click / tap | Select a point |
| Arrow keys (globe focused) | Rotate |
| `+` / `−` | Zoom in / out |
| Enter or Space | Select the point at the centre |
| Home or `0` | Reset the view |

The day/night shading follows the current UTC time. CesiumJS is about 1 MB gzipped and is loaded after the interface appears.

## Deployment

Pushes to `main` run `.github/workflows/deploy.yml`, which type-checks, lints, tests, builds and publishes `dist/` to GitHub Pages at <https://jancocalitz.github.io/Tempest/>.

One-time setup: GitHub → Settings → Pages → Build and deployment → Source: **GitHub Actions**.

## Data and attribution

The globe is rendered with [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0). Imagery credits are shown on the globe as each provider requires; Natural Earth imagery is public domain.

Weather data (from Phase 3) is provided by [Open-Meteo.com](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tempest is not a warning authority — always follow your national meteorological service and local emergency guidance.
