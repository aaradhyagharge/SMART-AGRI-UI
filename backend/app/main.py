from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Annotated
import secrets
from fastapi import FastAPI, Depends, HTTPException, Header, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field as F, ConfigDict, model_validator
from sqlalchemy import select, func, text
from sqlalchemy.orm import Session as DBSession
from .config import settings
from .db import Session, Field, Reading, Alert, DemoRain, get_db, seed, now
from .mqtt import subscriber
from .weather import provider, aware

@asynccontextmanager
async def lifespan(app):
    # Migrations must be run before startup; seed is idempotent.
    with Session() as db: seed(db)
    subscriber.start()
    yield
    subscriber.stop()
app = FastAPI(title='Smart Agri API', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[s.strip() for s in settings.cors_origins.split(',') if s.strip() and s.strip() != '*'], allow_credentials=True, allow_methods=['GET','PUT','POST','DELETE'], allow_headers=['Content-Type','X-Admin-Token'])

def admin(x_admin_token: Annotated[str | None, Header()] = None):
    if not settings.admin_api_token or not x_admin_token or not secrets.compare_digest(x_admin_token, settings.admin_api_token):
        raise HTTPException(401, 'Admin token required')

def field_or_404(db, field_id):
    f = db.get(Field, field_id)
    if not f: raise HTTPException(404, 'Field not found')
    return f

def latest(db, field_id):
    return db.scalars(select(Reading).where(Reading.field_id == field_id).order_by(Reading.timestamp.desc(), Reading.id.desc()).limit(1)).first()
def freshness(r):
    if not r: return 'unknown'
    return 'online' if (now() - aware(r.timestamp)).total_seconds() <= settings.reading_stale_seconds else 'stale'
def reading_json(r, field_id=None):
    if not r: return {'field_id': field_id, 'device_id': None, 'timestamp': None, 'soil_moisture_pct': None, 'temperature_c': None, 'humidity_pct': None, 'simulated': None, 'device_status': 'unknown', 'status': 'no_reading'}
    return {'field_id': r.field_id, 'device_id': r.device_id, 'timestamp': aware(r.timestamp).isoformat(), 'soil_moisture_pct': r.soil_moisture_pct, 'temperature_c': r.temperature_c, 'humidity_pct': r.humidity_pct, 'sequence': r.sequence, 'simulated': r.simulated, 'moisture_simulated': r.simulated, 'source': 'simulated' if r.simulated else 'device', 'device_status': freshness(r), 'rainfall_mm_h': None}
def alert_json(a):
    return {'id': str(a.id), 'field_id': a.field_id, 'type': a.rule, 'severity': a.severity, 'status': a.status, 'title': a.rule.replace('_',' '), 'message': a.snapshot['reason'], 'timestamp': aware(a.triggered_at).isoformat(), 'triggered_at': aware(a.triggered_at).isoformat(), 'last_seen_at': aware(a.last_seen_at).isoformat(), 'acknowledged_at': aware(a.acknowledged_at).isoformat() if a.acknowledged_at else None, 'resolved_at': aware(a.resolved_at).isoformat() if a.resolved_at else None, 'resolution_reason': a.resolution_reason, 'occurrence_count': a.occurrences, 'snapshot': a.snapshot}
THRESHOLDS = ['soil_moisture_min_pct','soil_moisture_max_pct','temperature_min_c','temperature_max_c','humidity_min_pct','humidity_max_pct']
def field_json(db, f):
    p = f.profile
    r = latest(db, f.id)
    return {'field_id': f.id, 'name': f.name, **p, 'area_m2': p.get('area_m2'), 'thresholds': {k:p.get(k) for k in THRESHOLDS}, 'device_id': r.device_id if r else None, 'latest': reading_json(r) if r else None, 'freshness': freshness(r)}

class Profile(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    name: str | None = F(default=None, min_length=1, max_length=100)
    location: str | None = F(default=None, max_length=200)
    crop: str | None = F(default=None, max_length=100)
    growth_stage: str | None = F(default=None, max_length=100)
    soil_type: str | None = F(default=None, max_length=100)
    moisture_basis: str | None = F(default=None, max_length=200)
    area_m2: float | None = F(default=None, gt=0)
    root_depth_mm: float | None = F(default=None, gt=0)
    target_moisture_pct: float | None = F(default=None, ge=0, le=100)
    soil_moisture_min_pct: float | None = F(default=None, ge=0, le=100)
    soil_moisture_max_pct: float | None = F(default=None, ge=0, le=100)
    temperature_min_c: float | None = F(default=None, ge=-40, le=80)
    temperature_max_c: float | None = F(default=None, ge=-40, le=80)
    humidity_min_pct: float | None = F(default=None, ge=0, le=100)
    humidity_max_pct: float | None = F(default=None, ge=0, le=100)
    irrigation_efficiency: float | None = F(default=None, gt=0, le=1)
    effective_rainfall_fraction: float | None = F(default=None, ge=0, le=1)
    @model_validator(mode='after')
    def ranges(self):
        for lo, hi in [('soil_moisture_min_pct','soil_moisture_max_pct'),('temperature_min_c','temperature_max_c'),('humidity_min_pct','humidity_max_pct')]:
            a,b = getattr(self,lo),getattr(self,hi)
            if a is not None and b is not None and a >= b: raise ValueError(f'{lo} must be below {hi}')
        return self
class RainInput(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)
    rainfall_mm: float = F(ge=0)
    forecast_hours: float = F(gt=0)

@app.get('/health/live')
def live(): return {'status':'ok'}
@app.get('/health/status')
def health(db: DBSession = Depends(get_db)):
    try: db.execute(text('SELECT 1')); database = {'status':'connected','detail':None}
    except Exception: database = {'status':'disconnected','detail':'Database query failed'}
    mqtt_status = 'disabled' if not settings.mqtt_enabled else ('connected' if subscriber.connected else 'disconnected')
    return {'status':'ok' if database['status']=='connected' else 'degraded', 'timestamp':now(), 'database':database, 'mqtt':{'status':mqtt_status,'detail':None}, 'weather':{'status':'unavailable','detail':'Live provider contract not configured'}, 'fields': [{'field_id': f'field-{i:02}', 'freshness': freshness(latest(db, f'field-{i:02}'))} for i in range(1,5)] if database['status']=='connected' else []}
@app.get('/api/fields')
def fields(db: DBSession = Depends(get_db)): return {'generated_at':now(), 'fields':[field_json(db,f) for f in db.scalars(select(Field).order_by(Field.id))]}
@app.get('/api/fields/{field_id}')
def field_detail(field_id: str, db: DBSession = Depends(get_db)): return field_json(db,field_or_404(db,field_id))
@app.get('/api/fields/{field_id}/profile')
def get_profile(field_id: str, db: DBSession = Depends(get_db)):
    f = field_or_404(db,field_id); return {'field_id':f.id, 'name':f.name, **f.profile}
@app.put('/api/fields/{field_id}/profile', dependencies=[Depends(admin)])
def update_profile(field_id: str, body: Profile, db: DBSession = Depends(get_db)):
    f = field_or_404(db,field_id); changes = body.model_dump(exclude_unset=True); name = changes.pop('name',None)
    merged = {**f.profile, **changes}; Profile.model_validate(merged)
    if name is not None: f.name = name
    f.profile = merged; db.commit(); return get_profile(field_id, db)
@app.get('/api/fields/{field_id}/latest')
def get_latest(field_id: str, db: DBSession = Depends(get_db)):
    field_or_404(db,field_id); return reading_json(latest(db,field_id),field_id)
@app.get('/api/fields/{field_id}/history')
def history(field_id: str, range: str = '24h', limit: int = Query(100, ge=1, le=1000), db: DBSession = Depends(get_db)):
    field_or_404(db,field_id)
    if range not in ('24h','7d','30d'): raise HTTPException(422,'range must be 24h, 7d or 30d')
    hours = {'24h':24,'7d':168,'30d':720}[range]
    rows = db.scalars(select(Reading).where(Reading.field_id==field_id, Reading.timestamp>=now()-timedelta(hours=hours)).order_by(Reading.timestamp.desc(), Reading.id.desc()).limit(limit)).all()
    return {'field_id':field_id,'range':range,'points':[reading_json(r) for r in reversed(rows)], 'rainfall_source':None}
@app.get('/api/alerts')
def alerts(field_id: str | None = None, type: str | None = None, severity: str | None = None, status: str | None = None, start: datetime | None = None, end: datetime | None = None, limit: int = Query(100,ge=1,le=1000), offset: int = Query(0,ge=0), db: DBSession = Depends(get_db)):
    q = select(Alert)
    for col, value in [(Alert.field_id,field_id),(Alert.rule,type),(Alert.severity,severity),(Alert.status,status)]:
        if value is not None: q=q.where(col==value)
    if start: q=q.where(Alert.triggered_at>=start)
    if end: q=q.where(Alert.triggered_at<=end)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    return {'generated_at':now(),'alerts':[alert_json(a) for a in db.scalars(q.order_by(Alert.triggered_at.desc(),Alert.id.desc()).offset(offset).limit(limit))], 'total':total, 'limit':limit, 'offset':offset}
@app.get('/api/alerts/{alert_id}')
def alert_detail(alert_id: int, db: DBSession = Depends(get_db)):
    a = db.get(Alert,alert_id)
    if not a: raise HTTPException(404,'Alert not found')
    return alert_json(a)
@app.post('/api/alerts/{alert_id}/acknowledge', dependencies=[Depends(admin)])
def acknowledge(alert_id: int, db: DBSession = Depends(get_db)):
    a = db.get(Alert,alert_id)
    if not a: raise HTTPException(404,'Alert not found')
    if a.status == 'resolved': raise HTTPException(409,'Alert already resolved')
    if a.status != 'acknowledged': a.status='acknowledged'; a.acknowledged_at=now(); db.commit()
    return alert_json(a)
@app.post('/api/demo/fields/{field_id}/rainfall-forecast', dependencies=[Depends(admin)])
def put_rain(field_id: str, body: RainInput, db: DBSession = Depends(get_db)):
    if not settings.demo_mode: raise HTTPException(404,'Demo mode disabled')
    field_or_404(db,field_id)
    if body.rainfall_mm > settings.demo_rain_max_mm or body.forecast_hours > settings.demo_rain_max_hours: raise HTTPException(422,'Demo limits exceeded')
    t=now(); r=db.get(DemoRain,field_id)
    if not r: r=DemoRain(field_id=field_id); db.add(r)
    r.rainfall_mm=body.rainfall_mm; r.forecast_hours=body.forecast_hours; r.created_at=t; r.expires_at=t+timedelta(hours=body.forecast_hours); db.commit()
    return provider.forecast(db,field_id)
@app.delete('/api/demo/fields/{field_id}/rainfall-forecast', dependencies=[Depends(admin)])
def delete_rain(field_id: str, db: DBSession = Depends(get_db)):
    if not settings.demo_mode: raise HTTPException(404,'Demo mode disabled')
    field_or_404(db,field_id); r=db.get(DemoRain,field_id)
    if r: db.delete(r); db.commit()
    return {'status':'cleared'}

def irrigation(db, f):
    p=f.profile; r=latest(db,f.id); rain=provider.forecast(db,f.id)
    required=['area_m2','root_depth_mm','target_moisture_pct','irrigation_efficiency','effective_rainfall_fraction','moisture_basis']
    missing=[k for k in required if p.get(k) is None or p.get(k)=='']
    if not r: missing.append('current_reading')
    elif freshness(r) != 'online': missing.append('fresh_reading')
    if not rain: missing.append('forecast_rainfall')
    result={'field_id':f.id,'status':'insufficient_data','recommended':None,'reason':'Insufficient configuration/data: '+', '.join(missing) if missing else None,'estimated_water_l':None,'rainfall_forecast_mm':rain['rainfall_mm'] if rain else None,'rainfall_forecast_window_h':rain['forecast_hours'] if rain else None,'forecast_source':rain['source'] if rain else None,'forecast_timestamp':rain['timestamp'] if rain else None,'missing':missing}
    if not missing:
        deficit=max(0,(p['target_moisture_pct']-r.soil_moisture_pct)/100*p['root_depth_mm'])
        effective=rain['rainfall_mm']*p['effective_rainfall_fraction']; net=max(0,deficit-effective); volume=net/p['irrigation_efficiency']*p['area_m2']
        result.update(status='recommended' if volume>0 else 'not_required',recommended=volume>0,estimated_water_l=round(volume,2),reason='Forecast rain reduces the estimated deficit; no immediate irrigation if it covers it.',calculation={'moisture_deficit_mm':deficit,'effective_forecast_rain_mm':effective,'net_irrigation_depth_mm':net,'gross_irrigation_depth_mm':net/p['irrigation_efficiency']}, assumptions=['Illustrative simulated estimate; potentiometer is uncalibrated, not a real-world prescription.' if r.simulated else 'Estimate depends on the configured moisture measurement basis; not a prescription.','Forecast is total future rainfall for its stated period, not observed rainfall.'])
    rows=db.scalars(select(Reading).where(Reading.field_id==f.id,Reading.timestamp>=now()-timedelta(hours=settings.prediction_history_hours)).order_by(Reading.timestamp.asc(),Reading.id.asc())).all()
    prediction={'status':'insufficient_history','sample_count':len(rows),'minimum_samples':settings.prediction_min_readings,'forecast':rain,'horizon_hours':settings.prediction_horizon_hours,'hours_to_threshold':None,'explanation':'Not enough valid history.'}
    if len(rows)>=settings.prediction_min_readings:
        threshold=p.get('soil_moisture_min_pct'); elapsed=(aware(rows[-1].timestamp)-aware(rows[0].timestamp)).total_seconds()/3600
        prediction.update(status='cannot_determine',explanation='A fresh reading, configured low threshold, forecast and nonzero history span are required.')
        if threshold is not None and elapsed>0 and rain and r and freshness(r)=='online':
            slope=(rows[-1].soil_moisture_pct-rows[0].soil_moisture_pct)/elapsed
            hours=max(0,(rows[-1].soil_moisture_pct-threshold)/(-slope)) if slope<0 else (0 if rows[-1].soil_moisture_pct<threshold else None)
            status='needed_now' if hours==0 else ('may_be_needed_soon' if hours is not None and hours<=settings.prediction_horizon_hours else 'cannot_determine')
            prediction.update(status=status,hours_to_threshold=hours,trend_pct_per_hour=slope,explanation='Linear first-to-last moisture trend; forecast rain is reported but its effect on the uncalibrated sensor cannot be predicted.')
    result['prediction']=prediction
    return result
@app.get('/api/fields/{field_id}/irrigation')
def field_irrigation(field_id: str, db: DBSession = Depends(get_db)): return irrigation(db,field_or_404(db,field_id))
@app.get('/api/irrigation/forecast')
def forecast(db: DBSession = Depends(get_db)):
    fs=[irrigation(db,f) for f in db.scalars(select(Field).order_by(Field.id))]; values=[x['estimated_water_l'] for x in fs]
    return {'generated_at':now(),'fields':fs,'total_estimated_water_l':sum(values) if all(v is not None for v in values) else None}
@app.get('/api/fields/{field_id}/recommendations')
def recommendations(field_id: str, db: DBSession = Depends(get_db)):
    f=field_or_404(db,field_id); p=f.profile; r=latest(db,field_id); irr=irrigation(db,f); t=now(); items=[]
    def add(title,reason,priority='medium'):
        items.append({'id':f'{field_id}-{len(items)}','field_id':field_id,'title':title,'description':reason,'priority':priority,'crop':p.get('crop'),'growth_stage':p.get('growth_stage'),'based_on':[reason],'method':'rule_engine','timestamp':t})
    if not p.get('crop') or not p.get('growth_stage'): add('Crop profile unavailable','Crop-specific configuration is unavailable; verify field conditions and configure the crop and growth stage.','low')
    if not r or freshness(r)!='online': add('Reading unavailable','No fresh sensor reading; inspect the device before making irrigation decisions.','high')
    else:
        if p.get('soil_moisture_min_pct') is not None and r.soil_moisture_pct<p['soil_moisture_min_pct']:
            add('Low moisture',f"Moisture {r.soil_moisture_pct:g}% is below configured minimum {p['soil_moisture_min_pct']:g}%. {irr['reason']}",'high')
        if p.get('soil_moisture_max_pct') is not None and r.soil_moisture_pct>p['soil_moisture_max_pct']: add('High moisture',f"Moisture {r.soil_moisture_pct:g}% exceeds configured maximum {p['soil_moisture_max_pct']:g}%; consider pausing irrigation and checking drainage.",'high')
        if r.temperature_c is not None and p.get('temperature_max_c') is not None and r.temperature_c>p['temperature_max_c']: add('Heat warning',f"Temperature {r.temperature_c:g}°C exceeds configured maximum {p['temperature_max_c']:g}°C; assess moisture and forecast before irrigating.")
        if irr['forecast_source'] and irr['estimated_water_l']==0 and irr.get('calculation',{}).get('moisture_deficit_mm',0)>0: add('Consider delaying irrigation',f"{irr['rainfall_forecast_mm']:g} mm {irr['forecast_source']} forecast rain covers the estimated deficit.")
    return {'field_id':field_id,'generated_at':t,'recommendations':items}
@app.get('/api/devices')
def devices(db: DBSession = Depends(get_db)):
    rows=db.scalars(select(Reading).order_by(Reading.timestamp.desc(),Reading.id.desc())).all(); seen={}
    for r in rows:
        if r.device_id not in seen: seen[r.device_id]={'device_id':r.device_id,'last_reading_at':aware(r.timestamp).isoformat(),'status':freshness(r),'field_id':r.field_id}
    return {'devices':list(seen.values())}
@app.get('/api/dashboard/summary')
def summary(db: DBSession = Depends(get_db)):
    fs=list(db.scalars(select(Field).order_by(Field.id))); active=list(db.scalars(select(Alert).where(Alert.status.in_(['active','acknowledged'])))); recent=db.scalars(select(Alert).order_by(Alert.triggered_at.desc(),Alert.id.desc()).limit(5)).all(); irrs=[irrigation(db,f) for f in fs]
    readings=[latest(db,f.id) for f in fs]; readings=[r for r in readings if r and freshness(r)=='online']
    def avg(key):
        vals=[getattr(r,key) for r in readings if getattr(r,key) is not None]; return sum(vals)/len(vals) if vals else None
    return {'generated_at':now(),'monitored_fields':len(fs),'fields_needing_attention':len(set(a.field_id for a in active)),'fields_irrigation_recommended':sum(x['recommended'] is True for x in irrs) if all(x['recommended'] is not None for x in irrs) else None,'active_alerts':len(active),'recent_alerts':[alert_json(a) for a in recent],'upcoming_irrigation':irrs,'farm_conditions':{'avg_soil_moisture_pct':avg('soil_moisture_pct'),'avg_temperature_c':avg('temperature_c'),'avg_humidity_pct':avg('humidity_pct'),'total_rainfall_mm_h':None}}
