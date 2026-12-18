# Smart Agri Dashboard — Backend API Contract

This frontend is a **read-only HTTP client** for the Smart Agri FastAPI backend.
It never talks to the MQTT broker, never writes to the database and never
generates sensor readings, alerts, recommendations, forecasts or averages in
the browser. Everything below describes what the dashboard expects from the
backend and how missing data is handled.

The canonical TypeScript shapes live in [`src/api/types.ts`](src/api/types.ts);
tolerant parsing lives in [`src/api/normalize.ts`](src/api/normalize.ts).

---

## 1. Transport conventions

| Topic | Contract |
| --- | --- |
| Base URL | `VITE_API_URL` (trimmed, trailing slashes removed). If unset or blank, requests use same-origin relative paths (`/api/...`), e.g. behind a reverse proxy. |
| Methods | `GET` only. No request bodies, no writes. |
| Headers sent | `Accept: application/json`. |
| Timeout | 10 seconds per request (client aborts and reports a timeout). |
| Content type | `application/json`. |
| Field names | `snake_case` is canonical. A small set of aliases is accepted (listed per endpoint). |
| Units | Units are explicit in key names (`_pct`, `_c`, `_mm_h`, `_l`, `_min`, `_m2`). Never send unit-less values. |
| Timestamps | ISO-8601 strings parseable by `Date` (e.g. `2026-12-18T10:00:00Z`). Invalid timestamps become `null`. |
| Numbers | JSON numbers are preferred. Numeric strings (`"33.3"`) and booleans-as-strings (`"true"`) are accepted. |
| Missing values | Send `null` or omit the key. The UI shows **Not available** / **Insufficient data** and never invents values. |
| Empty arrays | Valid. They produce explicit empty states ("The backend returned no recommendations…", "No fields returned", etc.). |
| Array envelopes | List endpoints accept either the documented envelope object or a bare JSON array (the array form yields `generated_at: null`). |
| Error body | Non-2xx responses may include `{ "detail": "..." }` or `{ "message": "..." }`. The string is shown with the HTTP status. |
| 404 | Means "this data is not provided by the backend" and is surfaced honestly per endpoint (no fabricated fallback except the documented `/health` probe). |
| CORS | The FastAPI app must allow the dashboard origin (e.g. `CORSMiddleware` with the Render static-site URL and `http://localhost:5173`) for cross-origin `VITE_API_URL` deployments. |

If a 2xx response has an empty body, the payload is treated as an empty object,
which normalizes to safe "not available" values.

---

## 2. Endpoint summary

| Method & path | Used by | Purpose |
| --- | --- | --- |
| `GET /health/status` (fallback `GET /health` on 404) | Every screen (topbar, connection panel, dashboard, devices) | Frontend→backend, database, MQTT and weather service indicators |
| `GET /api/dashboard/summary` | Dashboard | KPI counts, farm conditions, recent alerts, upcoming irrigation |
| `GET /api/fields` | Dashboard, Fields, Field detail, Analytics, Alerts, Recommendations, Devices, Settings | Field metadata, thresholds, embedded latest readings, device info |
| `GET /api/fields/{fieldId}/latest` | Field detail (polls every 5 s) | Latest reading for one field |
| `GET /api/fields/{fieldId}/history?range=24h\|7d\|30d` | Field detail, Analytics | Historical series for charts |
| `GET /api/alerts` | Dashboard, Alerts, Field detail | Alert feed (read-only) |
| `GET /api/fields/{fieldId}/recommendations` | Recommendations, Field detail | Per-field recommendations (rule-engine or model output) |
| `GET /api/irrigation/forecast` | Dashboard, Irrigation, Field detail | Per-field irrigation decisions and estimates |

`{fieldId}` values are URL-encoded path segments (for example `field-01`).

### Chosen request paths

The frontend requests these exact paths. If the backend mounts routes under a
different prefix, either add these routes or place the API behind a proxy that
maps them.

---

## 3. `GET /health/status`

Also tried: **`GET /health`** only when `/health/status` returns HTTP 404.
Other errors (500, 503, network, timeout) do **not** trigger the fallback. Both
endpoints may return the same payload shape.

```json
{
  "status": "ok",
  "timestamp": "2026-12-18T10:00:00Z",
  "version": "1.0.0",
  "uptime_s": 1200,
  "database": { "status": "ok", "detail": "Database reachable" },
  "mqtt": { "status": "degraded", "detail": "MQTT broker reconnecting" },
  "weather": { "status": "ok", "detail": "Weather service reachable" }
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `status` | string | Overall backend status. Unknown strings are shown as returned; missing becomes `unknown`. |
| `timestamp` | ISO string \| null | Optional health check time. |
| `version` | string \| null | Optional. |
| `uptime_s` | number \| null | Optional. |
| `database` | string \| object \| null | Component status. Object form: `{ "status": string, "detail"?: string, "message"?: string }`. |
| `mqtt` | string \| object \| null | Component status. |
| `weather` | string \| object \| null | Component status, optional. |

**Separate indicators.** The UI renders four independent rows/pills:

1. **Frontend → FastAPI backend** — derived from whether this request succeeds and the top-level `status` value.
2. **Database** — `database.status` only.
3. **MQTT broker** — `mqtt.status` only (never inferred from API or DB status).
4. **Weather service (rainfall)** — `weather.status` only, when reported.

`database` and `mqtt` must be reported separately by the backend; the frontend
does not infer one from another. If a component is omitted, its indicator
shows **Not reported**.

Status vocabulary recognized by the indicator mapping (`mapHealthStatus`):

| Backend value | Indicator |
| --- | --- |
| `ok`, `online`, `healthy`, `connected`, `up`, `running`, `ready` | Online (green) |
| `degraded`, `warning`, `warn`, `reconnecting`, `starting`, `partial` | Degraded (amber) |
| `down`, `offline`, `error`, `unhealthy`, `failed`, `disconnected` | Offline (red) |
| `not_applicable`, `na`, `disabled` | Not applicable |
| `simulated`, `demo` | Simulated |

The frontend polls health every **10 seconds** independently of page content
polls.

---

## 4. `GET /api/dashboard/summary`

```json
{
  "generated_at": "2026-12-18T10:00:00Z",
  "monitored_fields": 4,
  "fields_needing_attention": 2,
  "fields_irrigation_recommended": 1,
  "active_alerts": 3,
  "farm_conditions": {
    "avg_soil_moisture_pct": 48.7,
    "avg_temperature_c": 28.1,
    "avg_humidity_pct": 55.8,
    "total_rainfall_mm_h": 0.4,
    "rainfall_source": "Open-Meteo",
    "rainfall_timestamp": "2026-12-18T09:55:00Z"
  },
  "recent_alerts": [ /* Alert objects, see §9 */ ],
  "upcoming_irrigation": [ /* Irrigation field entries, see §11 */ ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `generated_at` | ISO string \| null | Optional. |
| `monitored_fields` | number \| null | KPI. Fallback: length of the `/api/fields` list when loaded. |
| `fields_needing_attention` | number \| null | KPI. Fallback: count of fields in `/api/fields` whose `status` is `attention` or `critical`. |
| `fields_irrigation_recommended` | number \| null | KPI. Fallback: count of `/api/irrigation/forecast` entries with `recommended === true`. |
| `active_alerts` | number \| null | KPI. Fallback: count of active alerts from `/api/alerts`. |
| `farm_conditions` | object \| null | **Shown only from this summary payload; never derived or averaged in the browser.** Missing → "Farm conditions not available". |
| `recent_alerts` | Alert[] \| null | Fallback: first 4 newest alerts from `/api/alerts` (the dashboard requests it directly). |
| `upcoming_irrigation` | IrrigationFieldStatus[] \| null | Fallback: entries from `/api/irrigation/forecast` with `recommended === true` or a non-null `predicted_irrigation_at`. |

Farm conditions fields:

| Field | Type | Notes |
| --- | --- | --- |
| `avg_soil_moisture_pct` | number \| null | Must be computed by the backend. Labeled **Simulated** in the UI because soil moisture comes from a potentiometer. |
| `avg_temperature_c` | number \| null | °C |
| `avg_humidity_pct` | number \| null | % |
| `total_rainfall_mm_h` | number \| null | mm/h, weather-service data (not ESP32) |
| `rainfall_source` | string \| null | Shown as "Source: …" |
| `rainfall_timestamp` | ISO string \| null | Optional |

If a KPI is missing from the summary and no fallback resource loaded, the card
shows **Not available**. If every endpoint on the dashboard fails, a single
retryable error state is shown instead.

---

## 5. `GET /api/fields`

Envelope (or bare array):

```json
{
  "generated_at": "2026-12-18T10:00:00Z",
  "fields": [
    {
      "field_id": "field-01",
      "name": "North Block — Tomato",
      "crop": "Tomato",
      "variety": "Determinate hybrid",
      "growth_stage": "Fruiting",
      "location": "North Block",
      "area_m2": 2400,
      "soil_type": "Loam",
      "planted_on": "2026-10-01",
      "device_id": "wokwi-field-01",
      "device_model": "ESP32 DevKit + DHT22 + potentiometer (simulated, Wokwi)",
      "status": "attention",
      "status_reason": "Soil moisture is below the 42% minimum target.",
      "thresholds": {
        "soil_moisture_min_pct": 42,
        "soil_moisture_max_pct": 65,
        "temperature_min_c": 18,
        "temperature_max_c": 32,
        "humidity_min_pct": 45,
        "humidity_max_pct": 80
      },
      "latest": { /* LatestReading, see §6 */ }
    }
  ]
}
```

Field object:

| Field | Type | Notes / aliases |
| --- | --- | --- |
| `field_id` | string (**required**) | Aliases: `fieldId`, `id`. Entries without an identifier are rejected as a malformed payload (HTTP 200 → parse error). |
| `name` | string \| null | Aliases: `label`; defaults to `field_id` if missing. |
| `crop` | string \| null | |
| `variety` | string \| null | Alias: `crop_variety`. |
| `growth_stage` | string \| null | |
| `location` | string \| null | |
| `area_m2` | number \| null | Square metres. |
| `soil_type` | string \| null | |
| `planted_on` | ISO date \| null | |
| `device_id` | string \| null | Alias: `deviceId`. Required for the Devices page to show an association; missing → "Not assigned". |
| `device_model` | string \| null | |
| `status` | string \| null | Backend-evaluated field condition. Aliases accepted by value: `optimal`/`ok`/`normal`/`healthy`/`good` → `optimal`; `attention`/`warning`/`warn`/`needs_attention`/`monitor`/`moderate` → `attention`; `critical`/`alert`/`danger`/`error`/`severe`/`high` → `critical`; anything else → `unknown`. Missing/`null` is shown as "Status not available". |
| `status_reason` | string \| null | Tooltip on the status badge. |
| `thresholds` | object \| null | See below. Alias for the whole object: `ideal_thresholds`; aliases inside: `ideal_moisture_min`, `ideal_moisture_max`, `ideal_temperature_min_c`, `ideal_temperature_max_c`. All six keys are optional; a thresholds object with no numbers is treated as `null`. |
| `latest` | LatestReading \| null | Aliases: `latest_reading`, `reading`. `null` allowed — the UI shows "No latest reading available from the backend". |

Threshold keys: `soil_moisture_min_pct`, `soil_moisture_max_pct`,
`temperature_min_c`, `temperature_max_c`, `humidity_min_pct`,
`humidity_max_pct`. Partially-provided ranges are displayed as "Minimum 42%"
or "Maximum 32 °C"; missing ones as "Not available".

**Devices page:** there is no `/api/devices` call. Devices are derived from
`/api/fields` using `device_id`, `device_model` and `latest` per field.

---

## 6. `GET /api/fields/{fieldId}/latest`

Returns a LatestReading directly, or nested under `latest`, `latest_reading`
or `reading` (optional top-level `field_id`, `rainfall_source`,
`rainfall_timestamp` are merged in when nested).

```json
{
  "field_id": "field-01",
  "device_id": "wokwi-field-01",
  "timestamp": "2026-12-18T09:59:40Z",
  "soil_moisture_pct": 33.3,
  "temperature_c": 28.4,
  "humidity_pct": 55.5,
  "rainfall_mm_h": 0.6,
  "rainfall_timestamp": "2026-12-18T10:00:00Z",
  "rainfall_source": "Open-Meteo",
  "light_level_pct": 68,
  "simulated": true,
  "moisture_simulated": true,
  "device_status": "online"
}
```

| Field | Type | Notes / aliases |
| --- | --- | --- |
| `field_id` | string | Falls back to the requested ID. If the response includes a different `field_id`, the Field detail page rejects it as mismatched data and displays an error instead. |
| `device_id` | string \| null | Alias: `deviceId`. |
| `timestamp` | ISO string \| null | Reading time. Aliases: `reading_at`, `last_reading_at`. |
| `soil_moisture_pct` | number \| null | **Simulated via potentiometer.** Aliases: `soil_moisture`, `moisture_pct`. Always labeled "Simulated (potentiometer)" regardless of flags. |
| `temperature_c` | number \| null | Alias: `temperature`. |
| `humidity_pct` | number \| null | Alias: `humidity`. |
| `rainfall_mm_h` | number \| null | **Weather-service data, never ESP32.** Alias: `rainfall_rate_mm_h`. |
| `rainfall_timestamp` | ISO string \| null | Alias: `weather_timestamp`. |
| `rainfall_source` | string \| null | Alias: `weather_source`. |
| `light_level_pct` | number \| null | Alias: `light_pct`. |
| `simulated` | boolean \| null | Backend simulation flag ("true"/"false"/1/0 accepted). |
| `moisture_simulated` | boolean \| null | Alias: `soil_moisture_simulated`. |
| `device_status` | string \| null | Backend-reported freshness. If omitted, freshness is derived from `timestamp` (see §12). Alias: `status` inside a reading. |

**Field detail fallback:** if `/latest` fails with a non-404 error but
`/api/fields` already supplied an embedded `latest` for the field, the page
shows that embedded reading with a "Latest reading endpoint unavailable"
notice and a retry button. 404 from `/latest` is not treated as "no reading".

---

## 7. `GET /api/fields/{fieldId}/history?range=24h|7d|30d`

`range` is one of `24h` (default in UI), `7d`, `30d`. The frontend always sends
`range` explicitly. Range selector changes reset the resource and refetch.

Response envelope (or bare point array; `points` aliases: `history`,
`readings`):

```json
{
  "field_id": "field-01",
  "range": "24h",
  "rainfall_source": "Open-Meteo",
  "points": [
    {
      "timestamp": "2026-12-18T09:55:00Z",
      "soil_moisture_pct": 33.3,
      "temperature_c": 28.4,
      "humidity_pct": 55.5,
      "rainfall_mm_h": 0.6,
      "light_level_pct": 68
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `field_id` | string \| null | If present and different from the requested ID, the history is rejected for that field (parse error / partial warning). |
| `range` | string \| null | The requested range is echoed by the client regardless of response value. |
| `points[].timestamp` | ISO string (**required**) | Aliases: `ts`, `time`. Points without a valid timestamp are dropped. Points are sorted ascending by timestamp client-side. |
| `points[].soil_moisture_pct` | number \| null | Aliases: `soil_moisture`, `moisture_pct`. |
| `points[].temperature_c` | number \| null | Alias: `temperature`. |
| `points[].humidity_pct` | number \| null | Alias: `humidity`. |
| `points[].rainfall_mm_h` | number \| null | Alias: `rainfall_rate_mm_h`. |
| `points[].light_level_pct` | number \| null | Alias: `light_pct`. Optional metric: its chart is hidden if no point has a numeric value. |
| `rainfall_source` | string \| null | Shown in chart footnotes. |

Charts plot **one metric per chart with its own Y-axis and unit pill**
(`%`, `°C`, `mm/h`). Soil moisture charts are labeled "Simulated
(potentiometer)". Empty `points` yields an explicit "No historical data in
this range" empty state. In Analytics, if only some selected fields fail,
charts still render for the others with a partial-failure warning listing each
failed field and error message.

---

## 8. `GET /api/alerts`

```json
{
  "generated_at": "2026-12-18T10:00:00Z",
  "alerts": [
    {
      "id": "alert-01",
      "field_id": "field-01",
      "severity": "warning",
      "title": "Low soil moisture in North Block",
      "message": "Simulated soil moisture 33.3% is below the 42% minimum threshold for Tomato.",
      "timestamp": "2026-12-18T09:57:00Z",
      "status": "active"
    }
  ]
}
```

| Field | Type | Notes / aliases |
| --- | --- | --- |
| `id` | string | Aliases: `alert_id`. Deterministic fallback if omitted. |
| `field_id` | string \| null | Alias: `fieldId`. `null` = farm-wide alert. |
| `severity` | string | `critical`/`high`/`severe`/`error` → Critical; `warning`/`warn`/`medium`/`moderate` → Warning; `info`/`low`/`informational` → Info; anything else → Unknown. |
| `title` | string | Aliases: `type`, `name`; fallback "Alert". |
| `message` | string \| null | Aliases: `description`, `explanation`. |
| `timestamp` | ISO string \| null | Aliases: `created_at`, `time`. |
| `status` | string | `active`/`open`/`triggered`/`new` → Active; `acknowledged` or `acknowledged: true` → Acknowledged; `resolved`/`cleared`/`closed`/`dismissed` → Resolved; anything else → Unknown. Alias: `acknowledged` (boolean). |

**Read-only:** the backend has no alert action endpoints, so the UI has no
acknowledge, dismiss or resolve buttons and only displays a read-only notice.
`GET /api/alerts` returning 404 shows "Alerts are not available from this
backend" with a retry button.

---

## 9. `GET /api/fields/{fieldId}/recommendations`

Envelope (or bare array; `field_id` then falls back to the requested ID):

```json
{
  "field_id": "field-01",
  "generated_at": "2026-12-18T10:00:00Z",
  "recommendations": [
    {
      "id": "rec-01-irrigate",
      "title": "Irrigate Tomato block before evening",
      "description": "Apply about 4200 L over 35 minutes…",
      "category": "Irrigation",
      "priority": "high",
      "crop": "Tomato",
      "growth_stage": "Fruiting",
      "based_on": ["Soil moisture 33.3% is below the 42% minimum target"],
      "method": "rule_engine",
      "timestamp": "2026-12-18T09:50:00Z"
    }
  ]
}
```

| Field | Type | Notes / aliases |
| --- | --- | --- |
| `field_id` | string \| null | Mismatch with requested field → "Recommendation response could not be used". |
| `recommendations[].id` | string | Alias: `recommendation_id`; deterministic fallback if omitted. |
| `recommendations[].title` | string | Fallback "Recommendation". |
| `recommendations[].description` | string | Aliases: `advice`, `message`; fallback `""`. |
| `recommendations[].category` | string \| null | |
| `recommendations[].priority` | string \| null | `high`/`urgent`/`critical` → High; `medium`/`moderate`/`normal` → Medium; `low`/`info` → Low; other string → Unknown (`null` when omitted). |
| `recommendations[].crop`, `.growth_stage` | string \| null | |
| `recommendations[].based_on` | string[] | Aliases: `reasons`, `triggered_by` (string or array). Shown as "Why / based on". |
| `recommendations[].method` | string \| null | **Controls AI wording.** Aliases: `generated_by`, `source`. Values containing `rule` (e.g. `rule_engine`, `rule`, `rule_based`) are labeled **"Rule engine (not an AI prediction)"**. Other reported methods are labeled "Backend model (`<method>`)". Missing → "Source not specified by backend". The frontend never labels a rule-engine output as AI. |
| `recommendations[].timestamp` | ISO string \| null | Alias: `generated_at`. |

The Recommendations page requests this endpoint once per field from
`/api/fields`. An empty list for one field shows "The backend returned no
recommendations for this field." A 404 for some fields shows partial-failure
notices; 404 for every field shows "Recommendations are not available from
this backend".

---

## 10. `GET /api/irrigation/forecast`

Envelope (or bare entry array):

```json
{
  "generated_at": "2026-12-18T10:00:00Z",
  "total_estimated_water_l": 4200,
  "fields": [
    {
      "field_id": "field-01",
      "recommended": true,
      "status": "recommended",
      "reason": "Simulated soil moisture 33.3% is below the 42% minimum and little rain is forecast.",
      "estimated_water_l": 4200,
      "estimated_duration_min": 35,
      "predicted_irrigation_at": "2026-12-18T12:00:00Z",
      "rainfall_forecast_mm": 0.4,
      "rainfall_forecast_window_h": 6,
      "forecast_source": "Open-Meteo",
      "forecast_timestamp": "2026-12-18T10:00:00Z",
      "confidence_pct": 82
    }
  ]
}
```

Envelope fields:

| Field | Type | Notes |
| --- | --- | --- |
| `generated_at` | ISO string \| null | Optional. |
| `total_estimated_water_l` | number \| null | Litres. If omitted, the Irrigation page shows a clearly labeled "Sum of the listed field estimates (backend total not supplied)" computed only from non-null `estimated_water_l` values, or "Not available" if none exist. |
| `fields[]` | object[] | One entry per field. Missing field IDs show "not included" blocks / "not available" notes on Field detail. |

Entry fields:

| Field | Type | Notes / aliases |
| --- | --- | --- |
| `field_id` | string (**required**) | Aliases: `fieldId`, `id`. Missing ID → malformed payload (parse error). |
| `recommended` | boolean \| null | `true` = irrigation recommended, `false` = not required, `null` = cannot be determined. Aliases: string values like `"recommended"`, `"not_required"`. |
| `status` | string | `recommended`, `not_required`, `insufficient_data`, or `unknown`/`cannot_determine` (→ insufficient data). If omitted, derived from `recommended` when possible, else `insufficient_data`. |
| `reason` | string \| null | Alias: `explanation`. |
| `estimated_water_l` | number \| null | Litres. Alias: `water_required_l`. **Never invented**: missing with `recommended: true` shows "Not available"; `not_required` shows "Not required". |
| `estimated_duration_min` | number \| null | Minutes. Alias: `duration_min`. |
| `predicted_irrigation_at` | ISO string \| null | Alias: `next_irrigation_at`. |
| `rainfall_forecast_mm` | number \| null | mm in the forecast window. Alias: `forecast_rain_mm`. |
| `rainfall_forecast_window_h` | number \| null | Hours. Alias: `forecast_window_h`. Rendered as "0.4 mm within 6 h". |
| `forecast_source` | string \| null | Weather source label. |
| `forecast_timestamp` | ISO string \| null | Optional. |
| `confidence_pct` | number \| null | Percent. If only `confidence` is sent as a 0–1 fraction, it is converted to percent. |

**Missing/invalid combinations:** `recommended: true` with `status:
insufficient_data` (or `unknown`) is normalized to `recommended: null` and
`insufficient_data`. If the entire endpoint returns 404, the Irrigation page
shows "Irrigation forecast is not available" and fabricates no volumes or
timings.

---

## 11. Freshness vs. connection status (client rules)

Device freshness is **separate** from backend/DB/MQTT connection indicators
and is computed per field by `deriveDeviceFreshness` in
[`src/lib/fieldStatus.ts`](src/lib/fieldStatus.ts):

1. If the reading carries a recognized `device_status`, that **backend value
   wins** (`online`, `stale`, `offline`; `unknown` stays `unknown`).
2. Otherwise, freshness is derived from the age of `latest.timestamp` relative
   to the client clock:
   - age ≤ **2 minutes** → `online`
   - 2 minutes < age ≤ **15 minutes** → `stale`
   - age > **15 minutes** → `offline`
   - missing or invalid timestamp → `unknown`
3. Missing reading entirely → `unknown` ("Device status unknown").

The Devices page shows which basis was used: "(backend-reported)" vs
"(from timestamp)".

---

## 12. Data provenance rules enforced in the UI

- **Soil moisture is always simulated** via a potentiometer. Every value,
  chart and table labels it "Simulated (potentiometer)" / "Simulated"; it is
  never presented as a physical soil-probe reading.
- **Rainfall is weather-service data** supplied through the backend, never
  ESP32 telemetry. Units are `mm/h` (history/current values; forecasts in
  `mm` over a window).
- **No fabrication on missing data.** Null/missing numbers become "Not
  available" (or a dash inside dense chart axes), totals fall back only to
  explicit sums of backend-provided numbers with a label saying so, and text
  fields show explicit missing copies. Frontend code never averages readings,
  derives alerts, predicts irrigation, estimates water volumes, or computes
  recommendations.
- **No "AI" label unless the backend says so.** Rule-based recommendations are
  labeled "Rule engine (not an AI prediction)".
- **Farm overview vs. health diagnosis.** The dashboard is a crop-agnostic
  environmental overview; no plant-health diagnosis is inferred. Photo-based
  crop-health analysis is intentionally omitted until a backend image-analysis
  endpoint exists.
- **Read-only surfaces.** Alerts and Settings expose no write actions.

---

## 13. Backend capabilities still needed (not wired / not present)

| Capability | Status in this frontend | Backend work required |
| --- | --- | --- |
| Settings editing | Settings page is read-only; values come from `GET /api/fields`. | A real persisted save endpoint (for example `PUT /api/fields/{fieldId}/settings` or `PUT /api/settings`) with validation/auth. Then the UI can be wired to it. |
| Photo-based crop-health analysis | Omitted from the UI; Settings explains why. | Image upload endpoint, model/service, and a JSON result contract (with explicit confidence/diagnosis fields). |
| Alert acknowledgement / dismissal | Not shown; alerts are a read-only feed. | `POST /api/alerts/{id}/acknowledge` (or similar) and persisted alert state. |
| Dedicated devices endpoint | Devices page derives device info from `/api/fields`. | Optional `GET /api/devices` if richer device inventory/freshness is needed. |
| Health/database/MQTT separation | UI already renders separate indicators. | Ensure `/health/status` (or `/health`) actually probes DB and MQTT independently and reports `database` and `mqtt` objects. |
| Weather component in health | Shown only when reported. | Optionally include `weather` in the health payload. |
| Summary, forecast, recommendations endpoints | UI expects the paths in §2. | If existing FastAPI routes differ, add these paths (or align them) and return the documented fields. |
| History endpoint `range` values | `24h`, `7d`, `30d`. | Return points for each requested range, ideally with `rainfall_source`. |

No ESP32 firmware, MQTT broker, database schema or FastAPI business logic was
modified by this frontend work.
