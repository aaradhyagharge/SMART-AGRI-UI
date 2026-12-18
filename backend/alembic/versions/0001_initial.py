"""initial schema"""
from alembic import op
import sqlalchemy as sa
revision = '0001'
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    op.create_table('fields', sa.Column('id', sa.String(32), primary_key=True), sa.Column('name', sa.String(100), nullable=False), sa.Column('profile', sa.JSON(), nullable=False))
    op.create_table('readings', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('field_id', sa.String(32), sa.ForeignKey('fields.id'), nullable=False), sa.Column('device_id', sa.String(100), nullable=False), sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False), sa.Column('soil_moisture_pct', sa.Float(), nullable=False), sa.Column('temperature_c', sa.Float()), sa.Column('humidity_pct', sa.Float()), sa.Column('sequence', sa.Integer()), sa.Column('simulated', sa.Boolean(), nullable=False))
    for col in ('field_id','device_id','timestamp'): op.create_index('ix_readings_'+col, 'readings', [col])
    op.create_table('alerts', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('field_id', sa.String(32), sa.ForeignKey('fields.id'), nullable=False), sa.Column('rule', sa.String(64), nullable=False), sa.Column('severity', sa.String(16), nullable=False), sa.Column('status', sa.String(20), nullable=False), sa.Column('triggered_at', sa.DateTime(timezone=True), nullable=False), sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=False), sa.Column('acknowledged_at', sa.DateTime(timezone=True)), sa.Column('resolved_at', sa.DateTime(timezone=True)), sa.Column('resolution_reason', sa.Text()), sa.Column('occurrences', sa.Integer(), nullable=False), sa.Column('snapshot', sa.JSON(), nullable=False))
    for col in ('field_id','status','triggered_at'): op.create_index('ix_alerts_'+col, 'alerts', [col])
    op.create_table('demo_rain', sa.Column('field_id', sa.String(32), sa.ForeignKey('fields.id'), primary_key=True), sa.Column('rainfall_mm', sa.Float(), nullable=False), sa.Column('forecast_hours', sa.Float(), nullable=False), sa.Column('created_at', sa.DateTime(timezone=True), nullable=False), sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False))
def downgrade():
    op.drop_table('demo_rain'); op.drop_table('alerts'); op.drop_table('readings'); op.drop_table('fields')
