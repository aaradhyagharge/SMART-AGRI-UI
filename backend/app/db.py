from datetime import datetime, timezone
from sqlalchemy import create_engine, String, Float, Integer, Boolean, DateTime, Text, ForeignKey, JSON
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from .config import settings

def now(): return datetime.now(timezone.utc)

class Base(DeclarativeBase): pass
class Field(Base):
    __tablename__ = 'fields'
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    profile: Mapped[dict] = mapped_column(JSON, default=dict)
class Reading(Base):
    __tablename__ = 'readings'
    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[str] = mapped_column(ForeignKey('fields.id'), index=True)
    device_id: Mapped[str] = mapped_column(String(100), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    soil_moisture_pct: Mapped[float] = mapped_column(Float)
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    humidity_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sequence: Mapped[int | None] = mapped_column(Integer, nullable=True)
    simulated: Mapped[bool] = mapped_column(Boolean)
class Alert(Base):
    __tablename__ = 'alerts'
    id: Mapped[int] = mapped_column(primary_key=True)
    field_id: Mapped[str] = mapped_column(ForeignKey('fields.id'), index=True)
    rule: Mapped[str] = mapped_column(String(64))
    severity: Mapped[str] = mapped_column(String(16), default='warning')
    status: Mapped[str] = mapped_column(String(20), default='active', index=True)
    triggered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    occurrences: Mapped[int] = mapped_column(Integer, default=1)
    snapshot: Mapped[dict] = mapped_column(JSON)
class DemoRain(Base):
    __tablename__ = 'demo_rain'
    field_id: Mapped[str] = mapped_column(ForeignKey('fields.id'), primary_key=True)
    rainfall_mm: Mapped[float] = mapped_column(Float)
    forecast_hours: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

url = settings.database_url
if url.startswith('postgres://'): url = 'postgresql+psycopg://' + url[len('postgres://'):]
elif url.startswith('postgresql://'): url = 'postgresql+psycopg://' + url[len('postgresql://'):]
engine = create_engine(url, connect_args={'check_same_thread': False} if url.startswith('sqlite') else {}, pool_pre_ping=True)
Session = sessionmaker(bind=engine, expire_on_commit=False)
def seed(db):
    for i in range(1, 5):
        key = f'field-{i:02}'
        if not db.get(Field, key): db.add(Field(id=key, name=f'Field {i}', profile={}))
    db.commit()
def get_db():
    with Session() as db: yield db
