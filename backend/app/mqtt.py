import logging
import paho.mqtt.client as mqtt
from .config import settings
from .ingest import ingest
log = logging.getLogger(__name__)
class Subscriber:
    connected = False
    client = None
    def start(self):
        if not settings.mqtt_enabled: return
        try:
            self.client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=settings.mqtt_client_id)
            if settings.mqtt_username: self.client.username_pw_set(settings.mqtt_username, settings.mqtt_password)
            if settings.mqtt_tls: self.client.tls_set()
            self.client.reconnect_delay_set(min_delay=1, max_delay=120)
            self.client.on_connect = self.on_connect
            self.client.on_disconnect = self.on_disconnect
            self.client.on_message = lambda client, userdata, message: ingest(message.topic, message.payload)
            self.client.connect_async(settings.mqtt_host, settings.mqtt_port, keepalive=60)
            self.client.loop_start()
        except Exception:
            log.exception('MQTT startup failed')
    def on_connect(self, client, userdata, flags, reason_code, properties):
        self.connected = not reason_code.is_failure
        if self.connected: client.subscribe(settings.mqtt_subscribe_topic, qos=1)
        else: log.warning('MQTT connection rejected: %s', reason_code)
    def on_disconnect(self, client, userdata, flags, reason_code, properties):
        self.connected = False
    def stop(self):
        if self.client:
            self.client.disconnect(); self.client.loop_stop()
        self.connected = False
subscriber = Subscriber()
