# Smart Agri — Virtual Farm Dashboard

A responsive React + TypeScript dashboard for the Smart Agri virtual farm:
four simulated fields (`field-01` … `field-04`) equipped with Wokwi-simulated
ESP32 devices. The dashboard is a **read-only HTTP client for the FastAPI
backend** — it never talks to MQTT, never writes to the database and never
generates sensor readings, alerts, recommendations or forecasts in the browser.

- Soil moisture is always labeled **Simulated (potentiometer)** — it is not a
  physical soil-probe measurement.
- Rainfall is **backend weather-service data** (mm/h; forecast in mm over a
  window), never ESP32 telemetry.
- Missing backend data is shown as **Not available** / **Insufficient data**;
  nothing is averaged, predicted or fabricated client-side.
- Rule-based recommendations are labeled **"Rule engine (not an AI prediction)"**;
  AI/ML wording appears only when the backend reports such a method.
- **Demo mode** is opt-in (`VITE_DEMO_MODE=true` only), visibly labeled
  **DEMO DATA** everywhere, and fully isolated in its own fixture client.

The exact request/response contract is documented in
[`API_CONTRACT.md`](API_CONTRACT.md).

---

## Routes and pages

| Route | Page | What it shows |
| --- | --- | --- |
| `/` | Redirect | Redirects to `/dashboard`. |
| `/dashboard` | **Farm overview** | Connection panel (frontend→backend, database, MQTT, weather service), KPI cards from the backend summary (with honest fallbacks where derivable), current farm conditions from `farm_conditions` only, field cards with latest readings and freshness, recent alerts, upcoming irrigation. |
| `/fields` | **Fields** | Search, status/crop filters, sorting, desktop table + mobile cards, links to each field. |
| `/fields/:fieldId` | **Field detail** | Latest reading (`/latest`, polling every 5 s) with units and simulation/weather labeling, history charts with `24h`/`7d`/`30d` selector, this field's alerts and recommendations, irrigation status, crop/area/soil/device info and configured thresholds (read-only). Unknown IDs get a "Field not found" state. |
| `/analytics` | **Analytics** | Time-range selector, field comparison chips, one chart per metric (soil moisture, temperature, humidity, rainfall rate, optional light level) with **separate axes and units**, legend, latest snapshot table. Partial field-history failures keep the other fields visible with a warning. |
| `/irrigation` | **Irrigation** | Forecast summary KPIs (recommended / not required / insufficient data / total estimated water), per-field decision cards with estimates only when the backend supplies them, explicit empty/404 states. |
| `/alerts` | **Alerts** | Read-only alert feed with severity, status and field filters. No acknowledge/dismiss/resolve buttons. |
| `/recommendations` | **Recommendations** | Per-field recommendations grouped by field, with priority/field filters, "based on" reasons and honest source labels. Partial per-field failures are reported without hiding other fields. |
| `/devices` | **Devices** | Device associations derived from `/api/fields` (`device_id`, `device_model`, `latest`), latest reading times and telemetry freshness (separate from backend connection status), plus the connection panel. |
| `/settings` | **Settings** | Read-only configuration from `/api/fields` (crop, variety, growth stage, area, soil, location, planted date, device, thresholds). Explains that saving requires a backend endpoint and that photo-based crop-health analysis is not implemented. |
| anything else | **404** | Useful not-found page showing the attempted path with links back to Dashboard and Fields. |

All routes are real client-side routes (React Router v6): direct URLs,
browser back/forward and refresh all work. The sidebar shows the active route
(with `/fields` remaining active on `/fields/:fieldId`), collapses into a
mobile drawer under 960 px, and includes a skip link.

---

## Tech stack

- **React 18** + **TypeScript 5.7** (strict, `noUnusedLocals`/`noUnusedParameters`)
- **Vite 6** (dev server, build, preview, SPA fallback in dev/preview)
- **React Router 6** (`BrowserRouter`)
- **Recharts 2** (single-metric charts with dedicated axes/units; manual
  chunk split for `recharts` and vendor code)
- **Plain CSS** with design tokens (green / earth tones, responsive breakpoints,
  reduced-motion support, visible focus states) — no CSS framework
- **Vitest 2** + **Testing Library** + **jsdom** + **jest-dom**
- **ESLint 9** flat config with TypeScript, React Hooks and React Refresh plugins

---

## Getting started

Requirements: Node.js 18.18+ (developed on Node 24) and npm.

```powershell
npm install
Copy-Item .env.example .env    # then edit VITE_API_URL if needed
npm run dev                    # http://localhost:5173
```

`.env.example` defaults to `VITE_API_URL=http://localhost:8000` and
`VITE_DEMO_MODE=false`.

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_URL` | *(unset)* | Base URL of the FastAPI backend, e.g. `https://smart-agri-api.onrender.com` (no trailing slash needed; it is trimmed). If unset or blank, requests use same-origin relative URLs (`/api/...`, `/health/status`), which suits a reverse proxy or serving the SPA from the same origin. |
| `VITE_DEMO_MODE` | `false` | Demo fixtures are enabled **only** when this is exactly `true` (case-sensitive). Any other value or unset uses the live HTTP client. |

> Vite inlines `VITE_*` variables at **build time**. Restart the dev server
> after changing `.env`, and rebuild/redeploy after changing variables on
> Render.

### Running demo mode (no backend required)

Demo mode is meant for previewing the UI when FastAPI is unavailable.

PowerShell:

```powershell
$env:VITE_DEMO_MODE = 'true'; npm run dev
# or a production demo build:
$env:VITE_DEMO_MODE = 'true'; npm run build; npm run preview
```

bash:

```bash
VITE_DEMO_MODE=true npm run dev
```

Demo mode uses `src/api/demoFixtures.ts` + `src/api/demoClient.ts` (an
`AgriApi` implementation completely separate from the HTTP client) and serves
four deterministic synthetic fields: `field-01` Tomato needing moisture
attention, `field-02` Sugarcane optimal, `field-03` Cotton with heat attention,
`field-04` Wheat with stale telemetry (freshness derived from a 7-minute-old
timestamp). Recommendations, alerts, history and irrigation forecasts are
deterministic fixtures. Unknown field IDs return 404.

When active, the UI displays a **DEMO DATA** banner, a demo sidebar note, a
"DEMO DATA" topbar pill with "Fixture mode · no live API or MQTT", and marks
backend/database/MQTT as **Not applicable** — it never pretends a live backend
or broker is connected. Never enable demo mode for production: `render.yaml`
pins `VITE_DEMO_MODE` to `"false"`.

---

## Backend integration

The dashboard calls only the FastAPI backend over HTTP (GET + JSON, 10 s
timeout, abortable polls). It never connects to MQTT directly.

| Endpoint | Notes |
| --- | --- |
| `GET /health/status` | Falls back to `GET /health` **only** on HTTP 404. Reports backend, database, MQTT and optional weather status separately. Polled every 10 s. |
| `GET /api/dashboard/summary` | KPI counts, `farm_conditions`, `recent_alerts`, `upcoming_irrigation`. |
| `GET /api/fields` | Field metadata, thresholds, embedded latest readings and device info. |
| `GET /api/fields/{fieldId}/latest` | Latest reading for one field (direct or wrapped in `latest`/`latest_reading`/`reading`). |
| `GET /api/fields/{fieldId}/history?range=24h\|7d\|30d` | Historical points for charts. |
| `GET /api/alerts` | Read-only alert feed. |
| `GET /api/fields/{fieldId}/recommendations` | Per-field recommendations with `method` (e.g. `rule_engine`, `ml_model`). |
| `GET /api/irrigation/forecast` | Per-field irrigation decisions, estimates and forecast rainfall. |

See [`API_CONTRACT.md`](API_CONTRACT.md) for every field, accepted alias,
normalization rule, freshness rule and error semantic. The backend must allow
the dashboard origin via CORS when `VITE_API_URL` points to a different origin.

### Refresh and failure behavior

`usePolledResource` handles every resource:

- **No overlapping requests**: a new poll is skipped while the previous request
  for that resource is still in flight.
- **History is slower than live data**:

  | Data | Interval |
  | --- | --- |
  | Health, dashboard summary, fields list, latest readings, alerts (Alerts/Dashboard), devices, irrigation forecast (Irrigation page) | 5 s |
  | Field detail: field metadata, recommendations, alerts, irrigation forecast | 10–30 s |
  | Field detail: history | 60 s |
  | Analytics history | 60 s |
  | Fields list on Alerts / Settings / Recommendations / Analytics | 30 s |

- **Stale data is explicit**: when a background refresh fails, the last good
  data stays visible with a "Stale data…" notice and a Retry button.
- **Initial failures** show an error state with the HTTP status / error detail,
  the endpoint path and a Retry button.
- **Partial failures** on aggregate pages (Analytics histories,
  Recommendations per field, Field detail side resources, Dashboard sections)
  show warnings or "Not available" blocks only where data is missing.
- Requests abort on unmount or when a key changes (field ID, time range,
  selection, filters). Polling pauses while the browser tab is hidden and
  refreshes on return.

### Backend work still remaining

The frontend intentionally does **not** fake capabilities the backend does not
have yet:

1. **Settings save endpoint** — Settings is read-only until the API exposes a
   persisted write endpoint (e.g. `PUT /api/fields/{fieldId}/settings`).
2. **Photo-based crop-health analysis** — omitted; needs an image-upload /
   analysis endpoint and a result contract. Not replaced with guesses or
   "plant health" diagnosis.
3. **Alert acknowledgement / dismissal** — no action buttons because no action
   endpoints exist.
4. **Dedicated devices endpoint** — optional; Devices currently derives
   associations and freshness from `/api/fields`.
5. **Health separation** — `/health/status` (or `/health`) should probe
   database and MQTT independently and return `database`, `mqtt` and
   optionally `weather` objects.
6. **Endpoint alignment** — confirm FastAPI exposes the eight paths above with
   the documented snake_case fields, or adapt the backend/normalizers.

No ESP32 firmware, MQTT broker, DB schema or FastAPI business logic lives in
this repository.

---

## Deploying to Render (Static Site)

[`render.yaml`](render.yaml) is a Render Blueprint for a static site:

```yaml
services:
  - type: web
    name: smart-agri-dashboard
    runtime: static
    buildCommand: npm ci && npm run build
    staticPublishPath: ./dist
    envVars:
      - key: VITE_API_URL
        sync: false      # set in the Render Dashboard
      - key: VITE_DEMO_MODE
        value: "false"
    routes:
      - type: rewrite
        source: /*
        destination: /index.html
```

### SPA rewrite requirement

Client-side routes such as `/fields/field-01`, `/analytics` or `/alerts` must
return `index.html` on a hard refresh or direct visit; otherwise Render returns
404. The Blueprint adds the rewrite:

- **Source:** `/*`
- **Destination:** `/index.html`
- **Action:** Rewrite

If you configure the service manually in the Render Dashboard instead of using
the Blueprint:

1. **New → Static Site**, connect the repository.
2. Build command: `npm ci && npm run build`; publish directory: `dist`.
3. Add environment variables `VITE_API_URL` (your FastAPI URL) and
   `VITE_DEMO_MODE` = `false`.
4. Under **Redirects/Rewrites**, add a **Rewrite** with source `/*` and
   destination `/index.html`.

Vite's `dev` and `preview` servers already provide SPA fallback locally, so the
rewrite rule is only needed on the production host. Remember that `VITE_*`
variables are baked in at build time: after changing `VITE_API_URL`, trigger a
manual deploy (clear build cache if the old value persists).

---

## Scripts and verification

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 with SPA fallback |
| `npm run build` | `tsc --noEmit && vite build` → `dist/` |
| `npm run preview` | Serve the production build on port 4173 |
| `npm run lint` | ESLint across the project |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest run (single pass) |

### Automated test coverage

- `src/api/api.test.ts` — demo mode gating (only `"true"`), base URL
  normalization, HTTP methods/URLs/query encoding, envelope unwrapping,
  `/health/status` → `/health` 404 fallback, non-404 non-fallback, HTTP error
  detail, network/parse/timeout/abort errors, demo client fixtures, 404s and
  abort handling.
- `src/api/normalize.test.ts` — missing values stay null (never fabricated),
  alias handling, thresholds, history point filtering/sorting, alert and
  recommendation normalization, irrigation decision normalization, health
  components.
- `src/lib/fieldStatus.test.ts` — freshness precedence (`device_status` first,
  then 2 min / 15 min thresholds, unknown), attention counting, sorting, active
  alerts, "rule engine is not AI" labeling, simulated-moisture safety.
- `src/lib/series.test.ts` — metric presence detection and comparison-series
  alignment.
- `src/hooks/usePolledResource.test.ts` — no overlapping requests, stale
  retention on background failure and recovery, abort on unmount, reset on key
  change, disabled state, manual refetch.
- `src/test/app.test.tsx` — routing (`/` redirect, deep links, browser
  back/forward, nested active state, 404 route), dashboard, field detail
  (field separation, charts units, range switching, latest fallback, not-found,
  missing data), fields filters/error retry, alerts read-only, recommendations
  labeling/filtering/partial failures, irrigation decisions/404, devices
  freshness, read-only settings, analytics comparison charts/toggles/partial
  failures, missing-data and total-failure states, demo mode labeling.

### Manual verification checklist

```powershell
npm run lint
npm test
npm run build

# Demo-mode visual check (PowerShell):
$env:VITE_DEMO_MODE = 'true'
npm run preview   # http://localhost:4173
```

1. Open `/` → redirects to `/dashboard`; all four field cards render with
   "DEMO DATA" banner/topbar pill; no live API/MQTT claims.
2. Visit `/fields/field-03` directly and refresh → field detail renders only
   field-03 values; charts show `%`, `°C`, `%`, `mm/h`, `%` unit pills.
3. Use sidebar navigation, browser Back/Forward; on narrow widths use the
   hamburger drawer.
4. Visit `/alerts` (no acknowledge/dismiss buttons), `/settings` (no inputs or
   save buttons), `/fields/unknown` ("Field not found"), `/nope` (404 page).
5. For live mode, run FastAPI at `VITE_API_URL` with `VITE_DEMO_MODE=false`;
   stop the backend and confirm error/stale/retry states (no fabricated
   values).

---

## Project structure

```text
.
├── API_CONTRACT.md            # Backend contract, aliases, missing-data + freshness rules
├── README.md
├── render.yaml                # Render Static Site Blueprint with SPA rewrite
├── .env.example
├── index.html
├── public/favicon.svg
├── vite.config.ts             # Vite config, vendor/charts chunk split, Vitest config
├── tsconfig.json / eslint.config.js
└── src/
    ├── main.tsx               # BrowserRouter + App + global styles
    ├── App.tsx                # Routes + providers (accepts optional apiClient for tests)
    ├── styles.css, styles/    # base.css, layout.css, pages.css
    ├── api/
    │   ├── types.ts           # Canonical API shapes
    │   ├── normalize.ts       # Tolerant normalizers (aliases, envelopes, missing data)
    │   ├── errors.ts          # ApiError + toApiError/isAbortError
    │   ├── client.ts          # HttpApiClient (fetch, timeout, abort, health fallback)
    │   ├── demoFixtures.ts    # Synthetic fixtures (demo mode only)
    │   ├── demoClient.ts      # DemoApiClient (latency, 404s)
    │   └── index.ts           # isDemoModeEnabled, createApiClient, default api
    ├── context/               # ApiProvider/useApi, StatusProvider/useStatus
    ├── hooks/                 # usePolledResource, useNow, useDocumentTitle
    ├── lib/                   # format, fieldStatus, errors, series helpers
    ├── components/            # Layout, StateViews, Badges, cards, charts, ConnectionIndicators
    ├── pages/                 # Dashboard, Fields, FieldDetail, Analytics, Irrigation,
    │                          # Alerts, Recommendations, Devices, Settings, NotFound
    └── test/                  # setup.ts, mockApi.ts, app.test.tsx
```

---

## Notes on accessibility and responsive design

- Semantic landmarks (`aside`, `nav`, `main`, `header`, `footer`), skip link,
  `aria-current` active nav links, breadcrumbs on field detail, labeled form
  controls, `aria-pressed` field chips, `aria-live` status summaries.
- Visible `:focus-visible` outlines, color contrast checked for green/earth
  palette, status badges pair color with text labels (never color alone).
- Desktop tables switch to stacked cards on small screens
  (`.mobile-card-list`); sidebar becomes an off-canvas drawer with overlay and
  Escape-to-close.
- Charts use units in labels and tooltips, and `isAnimationActive={false}` for
  predictable rendering; reduced-motion users get animations disabled via
  media query.
