import os
import sys
from pathlib import Path
import tempfile
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ['DATABASE_URL'] = 'sqlite:///' + tempfile.mktemp(suffix='.sqlite')
os.environ['MQTT_ENABLED'] = 'false'
os.environ['DEMO_MODE'] = 'true'
os.environ['ADMIN_API_TOKEN'] = 'test-admin-token'

@pytest.fixture(scope='session', autouse=True)
def configured_database():
    pass

@pytest.fixture(scope='session')
def api(configured_database):
    from app.db import Base, engine, Session, seed
    from app.main import app
    from fastapi.testclient import TestClient
    Base.metadata.create_all(engine)
    with Session() as db: seed(db)
    return TestClient(app)

@pytest.fixture
def session(configured_database):
    from app.db import Base, engine, Session, seed
    Base.metadata.create_all(engine)
    with Session() as db:
        seed(db)
        yield db
        db.query(__import__('app.db', fromlist=['Alert']).Alert).delete()
        db.query(__import__('app.db', fromlist=['Reading']).Reading).delete()
        db.query(__import__('app.db', fromlist=['DemoRain']).DemoRain).delete()
        for field in db.query(__import__('app.db', fromlist=['Field']).Field).all():
            field.profile = {}
            field.name = f'Field {field.id[-2:].lstrip("0")}'
        db.commit()
