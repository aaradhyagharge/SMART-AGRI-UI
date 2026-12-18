import json, logging, re
from pydantic import BaseModel, ConfigDict, Field as PField, ValidationError
from sqlalchemy import select
from .db import Session, Field, Reading, Alert, now
from .config import settings

log = logging.getLogger(__name__)
class Telemetry(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    device_id: str = PField(min_length=1, max_length=100)
    field_id: str
    sequence: int | None = PField(default=None, ge=0)
    soil_moisture_pct: float = PField(ge=0, le=100)
    temperature_c: float | None = PField(ge=-40, le=80)
    humidity_pct: float | None = PField(ge=0, le=100)
    simulated: bool

RULES = [('soil_moisture_pct','soil_moisture_min_pct','<','%'), ('soil_moisture_pct','soil_moisture_max_pct','>','%'), ('temperature_c','temperature_min_c','<','°C'), ('temperature_c','temperature_max_c','>','°C'), ('humidity_pct','humidity_min_pct','<','%'), ('humidity_pct','humidity_max_pct','>','%')]

def ingest(topic, payload):
    try:
        pattern = '^' + re.escape(settings.mqtt_subscribe_topic).replace(r'\+', r'([^/]+)') + '$'
        match = re.fullmatch(pattern, topic)
        if not match or len(match.groups()) != 1: raise ValueError('invalid topic')
        msg = Telemetry.model_validate_json(payload)
        if msg.field_id not in {f'field-{i:02}' for i in range(1,5)} or match.group(1) != msg.field_id: raise ValueError('field mismatch or unknown field')
        with Session() as db:
            field = db.get(Field, msg.field_id)
            if field is None: raise ValueError('field not seeded')
            t = now()
            reading = Reading(**msg.model_dump(), timestamp=t)
            db.add(reading)
            for param, key, op, unit in RULES:
                val, threshold = getattr(msg, param), field.profile.get(key)
                active = db.scalars(select(Alert).where(Alert.field_id == field.id, Alert.rule == key, Alert.status.in_(['active','acknowledged']))).first()
                # Missing values or rules cannot prove recovery.
                if val is None or threshold is None: continue
                violated = val < threshold if op == '<' else val > threshold
                if violated and active:
                    active.last_seen_at = t; active.occurrences += 1
                elif violated:
                    reason = f'{param} {val:g} {unit} {op} configured threshold {threshold:g} {unit}'
                    snap = {'field_name': field.name, 'location': field.profile.get('location'), 'crop': field.profile.get('crop'), 'growth_stage': field.profile.get('growth_stage'), 'device_id': msg.device_id, 'simulated': msg.simulated, 'source': 'simulated' if msg.simulated else 'device', 'parameter': param, 'operator': op, 'threshold': threshold, 'observed_value': val, 'unit': unit, 'reason': reason, 'soil_moisture_pct': msg.soil_moisture_pct, 'temperature_c': msg.temperature_c, 'humidity_pct': msg.humidity_pct, 'weather': None}
                    db.add(Alert(field_id=field.id, rule=key, triggered_at=t, last_seen_at=t, snapshot=snap))
                elif active:
                    active.status = 'resolved'; active.resolved_at = t; active.resolution_reason = 'Reading returned to configured safe range'
            db.commit()
        return True
    except (ValueError, ValidationError, json.JSONDecodeError):
        log.warning('Rejected invalid telemetry on topic %s', topic)
    except Exception:
        log.exception('Telemetry processing failed')
    return False
