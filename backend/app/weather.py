"""Weather adapter boundary: no live provider contract has been supplied."""
from datetime import timezone
from .config import settings
from .db import DemoRain, now

def aware(dt): return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
class WeatherProvider:
    def forecast(self, db, field_id):
        rain = db.get(DemoRain, field_id) if settings.demo_mode else None
        if rain and aware(rain.expires_at) > now():
            return {'rainfall_mm': rain.rainfall_mm, 'forecast_hours': rain.forecast_hours, 'source': 'demo', 'timestamp': aware(rain.created_at).isoformat(), 'expires_at': aware(rain.expires_at).isoformat()}
        return None
provider = WeatherProvider()
