import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FieldHistoryPoint, TimeRange } from '../../api/types';
import { hasAnyMetricValue, type HistoryMetric } from '../../lib/series';
import { SimulatedTag } from '../Badge';
import { EmptyState } from '../StateViews';
import {
  formatAxisTimestamp,
  formatTooltipTimestamp,
  formatTooltipValue,
  formatYAxisTick,
  TOOLTIP_CONTENT_STYLE,
  TOOLTIP_LABEL_STYLE,
} from './chartUtils';

interface MetricConfig {
  key: HistoryMetric;
  label: string;
  unit: string;
  digits: number;
  color: string;
  simulated?: boolean;
  optional?: boolean;
  domain?: [number, 'auto'];
}

const METRICS: MetricConfig[] = [
  {
    key: 'soil_moisture_pct',
    label: 'Soil moisture',
    unit: '%',
    digits: 1,
    color: '#2f7a4d',
    simulated: true,
  },
  { key: 'temperature_c', label: 'Temperature', unit: '°C', digits: 1, color: '#c05621' },
  { key: 'humidity_pct', label: 'Humidity', unit: '%', digits: 1, color: '#2f6f9f' },
  {
    key: 'rainfall_mm_h',
    label: 'Rainfall rate',
    unit: 'mm/h',
    digits: 2,
    color: '#4f86b8',
    domain: [0, 'auto'],
  },
  {
    key: 'light_level_pct',
    label: 'Light level',
    unit: '%',
    digits: 1,
    color: '#b7791f',
    optional: true,
  },
];

type ChartRow = { timestampMs: number } & Partial<Record<HistoryMetric, number | null>>;

/**
 * Single-field history charts. Every metric gets its own chart and Y axis so
 * values with different units (for example °C and %) are never mixed.
 */
export function HistoryCharts({
  points,
  range,
}: {
  points: FieldHistoryPoint[];
  range: TimeRange;
}) {
  if (points.length === 0) {
    return (
      <EmptyState
        title="No history available"
        message="The backend returned no historical points for this field and time range."
      />
    );
  }

  const data: ChartRow[] = points.map((point) => ({
    timestampMs: Date.parse(point.timestamp),
    soil_moisture_pct: point.soil_moisture_pct,
    temperature_c: point.temperature_c,
    humidity_pct: point.humidity_pct,
    rainfall_mm_h: point.rainfall_mm_h,
    light_level_pct: point.light_level_pct,
  }));

  const visibleMetrics = METRICS.filter(
    (metric) => !metric.optional || hasAnyMetricValue(points, metric.key),
  );

  return (
    <div className="chart-grid">
      {visibleMetrics.map((metric) => {
        const hasData = hasAnyMetricValue(points, metric.key);
        return (
          <section className="chart-card" key={metric.key} aria-label={`${metric.label} history chart`}>
            <header className="chart-card__head">
              <div className="chart-card__title">
                <h3>{metric.label}</h3>
                {metric.simulated ? <SimulatedTag /> : null}
              </div>
              <span className="unit-pill" aria-label={`Unit: ${metric.unit}`}>
                {metric.unit}
              </span>
            </header>
            {hasData ? (
              <div className="chart-card__body">
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={data} margin={{ top: 10, right: 14, bottom: 4, left: -6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8dd" vertical={false} />
                    <XAxis
                      dataKey="timestampMs"
                      type="number"
                      scale="time"
                      domain={['dataMin', 'dataMax']}
                      tickFormatter={(value) => formatAxisTimestamp(Number(value), range)}
                      tick={{ fontSize: 11, fill: '#5b6b60' }}
                      tickMargin={8}
                      minTickGap={28}
                      stroke="#c6d0c0"
                    />
                    <YAxis
                      width={54}
                      domain={metric.domain}
                      tickFormatter={(value) => formatYAxisTick(Number(value), metric.unit)}
                      tick={{ fontSize: 11, fill: '#5b6b60' }}
                      stroke="#c6d0c0"
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_CONTENT_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      labelFormatter={(label) => formatTooltipTimestamp(Number(label))}
                      formatter={(value) => [
                        formatTooltipValue(value, metric.unit, metric.digits),
                        metric.label,
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey={metric.key}
                      name={metric.label}
                      stroke={metric.color}
                      strokeWidth={2.2}
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 0 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="chart-empty">
                No {metric.label.toLowerCase()} values were returned for this field and range.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
