# Backend API contract for the existing dashboard

Canonical field names are snake_case. Timestamps are ISO-8601 UTC. Responses use real database readings only; absent values are `null`, not fabricated. The frontend's `src/api/client.ts` calls the listed dashboard endpoints, and its normalizers expect collection envelopes. This service was added without frontend changes.

## UI endpoints

- `GET /health/live`: process liveness only (`{"status":"ok"}`).
- `GET /health/status`: overall API state plus independent `database`, `mqtt`, and `weather` `{status,detail}`; also per-field freshness. HTTP 200 does not imply MQTT/weather is live.
- `GET /api/dashboard/summary`: `{generated_at, monitored_fields, fields_needing_attention, fields_irrigation_recommended, active_alerts, farm_conditions, recent_alerts, upcoming_irrigation}`. Unknown aggregates remain null.
- `GET /api/fields`: `{generated_at,fields:[...]}`. Each field has `field_id,name,crop,growth_stage,location,area_m2,soil_type,thresholds,latest,freshness`; unconfigured profile values and no-reading values are null.
- `GET /api/fields/{field_id}`: one field detail.
- `GET /api/fields/{field_id}/latest`: current reading object or explicit `status:no_reading` with null measures.
- `GET /api/fields/{field_id}/history?range=24h&limit=100`: `{field_id,range,points:[...]}`; points are chronological and contain timestamp, moisture, temperature, humidity, source/simulated flag, rainfall null. Supported ranges: 24h, 7d, 30d; max limit 1000.
- `GET /api/alerts`: `{generated_at,alerts,total,limit,offset}`; filters `field_id,type,severity,status,start,end,limit,offset`; newest first. Alert includes immutable trigger snapshot, condition reason, count, status and resolution data. `GET /api/alerts/{alert_id}` gives full detail.
- `GET /api/fields/{field_id}/recommendations`: `{field_id,generated_at,recommendations:[...]}` with evidence, priority and configured crop/stage. A generic missing-profile/readings caution is explicit; logic is rules, not AI.
- `GET /api/fields/{field_id}/irrigation`: one field estimate plus missing inputs and prediction. `GET /api/irrigation/forecast`: `{generated_at,fields,total_estimated_water_l}`. Volume is null unless every required setting, fresh current reading and relevant rain forecast exist; demo volume is expressly illustrative.
- `GET /api/devices`: device IDs based on persisted readings and last-reading freshness.

## Configuration / restricted operations

`GET /api/fields/{id}/profile` and `PUT /api/fields/{id}/profile` read/update profile. Update requires `X-Admin-Token`; similarly `POST /api/alerts/{id}/acknowledge` and demo rain POST/DELETE. Missing server admin token denies these writes; never place it in React. Acknowledgement preserves active status and does not resolve. Configure fields only from verified agronomic/device data. No crop or thresholds are seeded. Profile schema supports field name/location, crop/growth stage, soil type/area/root depth, target and alert moisture thresholds, temperature/humidity bounds, efficiency, effective rain fraction and moisture basis.

Rain POST body is `{"rainfall_mm":number,"forecast_hours":number}`. It only works in `DEMO_MODE=true`, must be admin-authorized, expires, and is labeled `demo`. DELETE removes it. It does not replace real-provider data. The current weather interface is unavailable/null, because no provider contract has been supplied. Required teammate contract fields are specified in `backend/README.md`.

## Data provenance and calculation

MQTT telemetry is validated and written to PostgreSQL/SQLite with server receive timestamp. Moisture 0–100, temperature -40–80 C, humidity 0–100; DHT nulls accepted. Exactly four field IDs are accepted and topic/payload must agree. No rainfall from device. Alert rows capture condition and trigger-time profile + measured values; updates never rewrite snapshot. Repeated active rules increment count, safe return resolves and later recurrence opens a fresh row.

For complete inputs, estimate uses configured target deficit × root depth, subtracts only effective future forecast rain, clamps at zero, divides by efficiency, multiplies by area (1 mm·m² = 1 L). Forecast is not subtracted from already observed moisture. Uncalibrated Wokwi moisture makes result an illustrative simulated estimate, not a prescription. Trend prediction requires configurable minimum samples; it is a transparent linear first-to-last heuristic and reports unavailable where history/configuration is inadequate.

## MQTT contract

Backend demo default is public `broker.hivemq.com:1883` (plain MQTT; do not use for sensitive/production data) and pattern `agri/srujan-agri-team42/v1/fields/+/telemetry`. Expected message and Wokwi consistency notes are in `backend/README.md`. Repository inspection found no Wokwi files or firmware contract; this backend default is not evidence that a simulator or broker is connected.
