from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='../.env', extra='ignore')
    database_url: str = 'sqlite:///./smart_agri.db'
    mqtt_enabled: bool = False
    mqtt_host: str = 'broker.hivemq.com'
    mqtt_port: int = 1883
    mqtt_username: str = ''
    mqtt_password: str = ''
    mqtt_tls: bool = False
    mqtt_client_id: str = ''
    mqtt_subscribe_topic: str = 'agri/srujan-agri-team42/v1/fields/+/telemetry'
    demo_mode: bool = False
    admin_api_token: str = ''
    cors_origins: str = 'http://localhost:5173,http://127.0.0.1:5173'
    reading_stale_seconds: int = 300
    prediction_min_readings: int = 3
    prediction_history_hours: int = 24
    prediction_horizon_hours: int = 24
    demo_rain_max_mm: float = 200
    demo_rain_max_hours: float = 72

settings = Settings()
