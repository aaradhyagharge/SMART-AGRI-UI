# Smart Agri API (FastAPI)

Backend is an independent service under `backend/`; the existing React dashboard is unchanged. This implementation follows the frontend's API client and `API_CONTRACT.md`. MQTT and PostgreSQL are optional for local development; weather is deliberately reported unavailable because no teammate provider contract or credentials were present.

## Local setup

```sh
cd backend
python -m venv .venv
. .venv/bin/activate                 # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example ../.env           # fill local settings; never commit .env
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

SQLite is the safe local default. For PostgreSQL, configure `DATABASE_URL=postgresql+psycopg://...`. Schema changes are Alembic-managed; do not rely on auto-create in production. `python -m app.seed` idempotently inserts Field 1–4 with no crop, location, or thresholds. Run tests from repository root with `backend/.venv/bin/pytest -q backend/tests` (the conftest supplies an isolated SQLite DB; no network credentials required).

## Configuration and admin writes

See root `.env.example` for names and placeholders. `ADMIN_API_TOKEN` must be set for profile writes, acknowledgement, and demo rainfall operations. Send `X-Admin-Token: <secret>` from a trusted operator tool only. Do not add the token to React/browser settings. There is no user authentication system in this project, so the frontend remains read-only for profiles and alerts. Configure field profiles via `PUT /api/fields/{field_id}/profile`; send only known settings. Values remain absent until explicitly configured. Example (trusted shell; token not in frontend):

```sh
curl -X PUT "$API/api/fields/field-01/profile" -H "X-Admin-Token: $ADMIN_API_TOKEN" \
 -H 'Content-Type: application/json' \
 -d '{"crop":"configured crop","growth_stage":"configured stage","soil_type":"configured soil","area_m2":100,"root_depth_mm":250,"target_moisture_pct":45,"soil_moisture_min_pct":25,"soil_moisture_max_pct":65,"temperature_max_c":38,"irrigation_efficiency":0.8,"effective_rainfall_fraction":0.7,"moisture_basis":"calibrated sensor description"}'
```

Never copy example agronomic values without local validation. `moisture_basis` is required for irrigation calculations to make assumptions explicit. A Wokwi potentiometer is uncalibrated; calculations based on it are labelled illustrative only. Alerts are evaluated only for explicitly configured bounds. Alerts snapshot profile, sensor values, condition and reason at trigger time; repeated active conditions increment occurrences, safe values resolve, recurrence gets a new alert. Acknowledgement does not resolve.

## MQTT/Wokwi contract

Backend broker defaults are `broker.hivemq.com:1883` (plain MQTT, demo-only; no production reliability or privacy guarantee) and topic `agri/srujan-agri-team42/v1/fields/+/telemetry`; field set is exactly `field-01` through `field-04`. No Wokwi diagram/firmware was present to verify or modify, so configure the simulator to this host/port/topic (or set `MQTT_HOST`, `MQTT_PORT`, and `MQTT_SUBSCRIBE_TOPIC` to the simulator's actual broker settings). Payload example:

```json
{"device_id":"wokwi-esp32-s3-01","field_id":"field-01","sequence":1,"soil_moisture_pct":42.5,"temperature_c":28.1,"humidity_pct":61.0,"simulated":true}
```

Required keys are `device_id`, `field_id`, `soil_moisture_pct`, and `simulated`; sequence is optional and non-unique. Temperature/humidity may be null. Moisture/humidity must be 0–100; temperature -40–80 C. Rainfall and timestamp are not accepted in this message: timestamp is assigned server-side in UTC. The topic's field must match JSON. Malformed/invalid payloads are rejected and logged without secret material. Sequence resets are permitted. MQTT uses a separate DB session for every payload.

Set `MQTT_ENABLED=true`, the same broker host/port/TLS/auth and topic in Wokwi and backend. The repository contains no Wokwi files, so the stated default topic is the only source contract. Test with `mosquitto_pub` (installed separately):

```sh
mosquitto_pub -h "$MQTT_HOST" -p "$MQTT_PORT" -t 'agri/srujan-agri-team42/v1/fields/field-01/telemetry' \
 -m '{"device_id":"wokwi-esp32-s3-01","field_id":"field-01","sequence":1,"soil_moisture_pct":42.5,"temperature_c":28.1,"humidity_pct":61,"simulated":true}'
curl "$API/api/fields/field-01/latest"
```

This does not establish any broker availability or Wokwi connection by itself. Public HiveMQ, if selected for a demo, is public/demo-only: no sensitive data, use no credentials in firmware/repository, and ensure broker and topic settings match. API startup does not depend on MQTT. `/health/status` reports disabled/disconnected/connected honestly. The in-process subscriber is single-instance: on Render use **one service instance and one Uvicorn worker** to prevent duplicate subscriptions/inserts. Continuous ingestion requires an always-running service. Do not use artificial pings to prevent sleeping.

## Rain and irrigation

No real weather integration contract or credentials were found. `WeatherProvider` in `app/weather.py` is the adapter boundary; it returns null unless a valid demo forecast exists. Do not interpret null as zero rain. Teammate must specify: actual rainfall amount (not probability), units, field/location association and location identifier, observation vs forecast, forecast period start/end/time zone, issue/expiry times, provider provenance, authentication/secret handling, and a sample response/schema/error and freshness semantics. A probability-only forecast cannot be substituted for amount.

Demo only (`DEMO_MODE=true`): protected `POST /api/demo/fields/{id}/rainfall-forecast` JSON `{"rainfall_mm":12,"forecast_hours":6}`; protected DELETE clears it; expiry follows forecast hours, and max amount/window are configured. Source always says `demo`. Demo values do not overwrite an external provider. Example calculation: with explicitly configured profile and fresh reading, inspect `/api/fields/{id}/irrigation`; `effective_forecast_rain_mm = rainfall_mm * effective_rainfall_fraction`, net deficit is clamped at zero, gross depth is divided by efficiency, then litres = mm × m². Rain that fully covers a deficit produces zero immediate volume. In absence of complete profile, fresh reading, or forecast, estimate is null with missing-input details. Prediction is a simple linear history heuristic, not AI; its rationale and sample sufficiency are returned. Forecast rain is reported, not mechanically applied to an uncalibrated future moisture trend.

## Render

Add/configure an independent Python web service for `backend/` (the existing `render.yaml` remains the frontend static site). Build command: `pip install -r backend/requirements.txt`. **Exact start command:**

```sh
cd backend && alembic upgrade head && python -m app.seed && uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1
```

Set `DATABASE_URL` to a managed PostgreSQL URL, admin token as a Render secret, and appropriate MQTT settings. Set `CORS_ORIGINS` to the deployed dashboard origin (comma-separated exact origins, no wildcard with credentials); local Vite origins are defaults. Set the frontend's `VITE_API_URL` to the API service base URL and rebuild the static site. Render free/limited services may sleep; sleeping stops continuous MQTT ingestion. Use an always-on instance for reliable telemetry; no keepalive pings are implemented.

## Frontend/API contract

OpenAPI is at `/docs`. See `../API_CONTRACT.md` and `../docs/backend-api-contract.md`. In brief: field/history/alerts/recommendation collections are wrapped in `{fields}`, `{points}`, `{alerts}`, `{recommendations}` matching current TypeScript normalizers. History is chronological. Weather/rain fields stay null unless demo rain is active. No simulator fixtures are fabricated by this service.
