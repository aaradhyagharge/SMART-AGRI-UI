import json
from datetime import timedelta
import pytest
from sqlalchemy import select
from app.db import Field, Reading, Alert, DemoRain, now
from app import ingest
from app.config import settings


def message(field='field-01', **changes):
    body={'device_id':'wokwi-esp32-s3-01','field_id':field,'sequence':1,'soil_moisture_pct':42.5,'temperature_c':28.1,'humidity_pct':61.0,'simulated':True}
    body.update(changes)
    return json.dumps(body)

def topic(field='field-01'):
    return f'agri/srujan-agri-team42/v1/fields/{field}/telemetry'

def configure(db, field='field-01', **values):
    f=db.get(Field,field); f.profile={**f.profile,**values}; db.commit()

@pytest.mark.parametrize('i',range(1,5))
def test_valid_all_fields_and_null_dht_and_sequence_reset(session,i):
    field=f'field-{i:02}'
    ingest.ingest(topic(field),message(field,temperature_c=None,humidity_pct=None,sequence=5))
    ingest.ingest(topic(field),message(field,temperature_c=None,humidity_pct=None,sequence=1))
    rows=session.scalars(select(Reading).where(Reading.field_id==field).order_by(Reading.id)).all()
    assert len(rows)==2 and rows[0].timestamp and rows[1].sequence==1
    assert rows[0].temperature_c is None and rows[0].humidity_pct is None

@pytest.mark.parametrize('payload, mqtt_topic',[('not json',topic()),(message(soil_moisture_pct=101),topic()),(message('field-09'),topic('field-09')),(message('field-02'),topic('field-01')),(message(device_id='x',extra='nope'),topic())])
def test_invalid_messages_safe(session,payload,mqtt_topic):
    assert ingest.ingest(mqtt_topic,payload) is False
    assert session.scalars(select(Reading)).first() is None

def test_frontend_contract_history_chronological(api):
    ingest.ingest(topic(),message(sequence=1)); ingest.ingest(topic(),message(sequence=2,soil_moisture_pct=39))
    r=api.get('/api/fields/field-01/history?range=24h&limit=100').json()
    assert r['field_id']=='field-01' and isinstance(r['points'],list)
    assert r['points'][0]['timestamp'] <= r['points'][-1]['timestamp']
    assert {'soil_moisture_pct','temperature_c','humidity_pct','simulated'} <= r['points'][0].keys()

def test_alert_snapshot_repeat_resolve_recur_and_filter(session,api):
    configure(session,soil_moisture_min_pct=30,temperature_max_c=35)
    ingest.ingest(topic(),message(soil_moisture_pct=20,temperature_c=40))
    first=session.scalars(select(Alert).where(Alert.field_id=='field-01')).all()
    assert len(first)==2
    original=first[0].snapshot.copy()
    ingest.ingest(topic(),message(soil_moisture_pct=20,temperature_c=40))
    session.expire_all()
    assert session.scalars(select(Alert).where(Alert.field_id=='field-01')).all()[0].occurrences==2
    assert first[0].snapshot==original
    ingest.ingest(topic(),message(soil_moisture_pct=50,temperature_c=20))
    session.expire_all()
    assert all(a.status=='resolved' for a in session.scalars(select(Alert).where(Alert.field_id=='field-01')).all())
    ingest.ingest(topic(),message(soil_moisture_pct=20,temperature_c=40))
    assert len(session.scalars(select(Alert).where(Alert.field_id=='field-01')).all())==4
    response=api.get('/api/alerts?field_id=field-01&status=resolved&limit=2&offset=0').json()
    assert response['total']==2 and len(response['alerts'])==2
    assert response['alerts'][0]['snapshot']['soil_moisture_pct']==20 or response['alerts'][0]['snapshot']['temperature_c']==40

def test_demo_rain_protected_expires_clears_and_reduces_estimate(api,monkeypatch,session):
    monkeypatch.setattr(settings,'admin_api_token','test-admin-token'); monkeypatch.setattr(settings,'demo_mode',True)
    headers={'X-Admin-Token':'test-admin-token'}
    assert api.post('/api/demo/fields/field-01/rainfall-forecast',headers=headers,json={'rainfall_mm':30,'forecast_hours':6}).status_code==200
    assert api.post('/api/fields/field-01/profile',json={}).status_code==405
    assert api.put('/api/fields/field-01/profile',headers=headers,json={'area_m2':100,'root_depth_mm':200,'target_moisture_pct':50,'irrigation_efficiency':0.8,'effective_rainfall_fraction':0.8,'moisture_basis':'uncalibrated demo'}).status_code==200
    ingest.ingest(topic(),message(soil_moisture_pct=40))
    wet=api.get('/api/fields/field-01/irrigation').json()
    assert wet['forecast_source']=='demo' and wet['estimated_water_l']==0
    demo=session.get(DemoRain,'field-01'); demo.expires_at=now()-timedelta(seconds=1); session.commit()
    expired=api.get('/api/fields/field-01/irrigation').json()
    assert expired['forecast_source'] is None and expired['status']=='insufficient_data'
    assert api.delete('/api/demo/fields/field-01/rainfall-forecast',headers=headers).status_code==200
    absent=api.get('/api/fields/field-01/irrigation').json()
    assert absent['status']=='insufficient_data'
    assert api.post('/api/demo/fields/field-01/rainfall-forecast',headers=headers,json={'rainfall_mm':12,'forecast_hours':6}).status_code==200
    api.delete('/api/demo/fields/field-01/rainfall-forecast')
    monkeypatch.setattr(settings,'demo_mode',False)
    assert api.post('/api/demo/fields/field-01/rainfall-forecast',headers=headers,json={'rainfall_mm':1,'forecast_hours':1}).status_code==404

def test_missing_profile_history_recommendations_and_health(api,monkeypatch):
    irr=api.get('/api/fields/field-04/irrigation').json()
    assert irr['status']=='insufficient_data' and irr['estimated_water_l'] is None
    assert irr['prediction']['status']=='insufficient_history'
    rec=api.get('/api/fields/field-04/recommendations').json()['recommendations']
    assert any('Crop profile unavailable'==x['title'] for x in rec)
    assert api.get('/health/live').json()['status']=='ok'
    health=api.get('/health/status').json()
    assert health['weather']['status']=='unavailable' and health['mqtt']['status']=='disabled'
    monkeypatch.setattr(settings,'mqtt_enabled',True)
    from app.mqtt import subscriber
    monkeypatch.setattr(subscriber,'connected',False)
    disconnected=api.get('/health/status').json()
    assert disconnected['mqtt']['status']=='disconnected'
    assert api.get('/health/live').status_code==200

def test_protected_profiles_and_recommendation_evidence(api):
    assert api.put('/api/fields/field-02/profile',json={'crop':'configured crop','growth_stage':'stage','soil_moisture_min_pct':30}).status_code==401
    headers={'X-Admin-Token':'test-admin-token'}
    assert api.put('/api/fields/field-02/profile',headers=headers,json={'crop':'configured crop','growth_stage':'stage','soil_moisture_min_pct':30}).status_code==200
    ingest.ingest(topic('field-02'),message('field-02',soil_moisture_pct=20))
    result=api.get('/api/fields/field-02/recommendations').json()['recommendations']
    assert any('Low moisture'==x['title'] and x['crop']=='configured crop' for x in result)
