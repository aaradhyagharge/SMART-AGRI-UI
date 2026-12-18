import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Field, FieldHistoryResponse, TimeRange } from '../../api/types';
import { alignComparisonSeries, historyHasMetric, type HistoryMetric } from '../../lib/series';
import { SimulatedTag } from '../Badge';
import {
  formatAxisTimestamp,
  formatTooltipTimestamp,
  formatTooltipValue,
  formatYAxisTick,
  getFieldColor,
  TOOLTIP_CONTENT_STYLE,
  TOOLTIP_LABEL_STYLE,
} from './chartUtils';

interface CompareMetric {
  key: HistoryMetric;
  label: string;
  unit: string;
  digits: number;
  simulated?: boolean;
  optional?: boolean;
  domain?: [number, 'auto'];
  connectNulls: boolean;
}

const COMPARE_METRICS: CompareMetric[] = [
  {
    key: 'soil_moisture_pct',
    label: 'Soil moisture',
    unit: '%',
    digits: 1,
    simulated: true,
    connectNulls: true,
  },
  { key: 'temperature_c', label: 'Temperature', unit: '°C', digits: 1, connectNulls: true },
  { key: 'humidity_pct', label: 'Humidity', unit: '%', digits: 1, connectNulls: true },
  {
    key: 'rainfall_mm_h',
    label: 'Rainfall rate',
    unit: 'mm/h',
    digits: 2,
    domain: [0, 'auto'],
    connectNulls: false,
  },
  {
    key: 'light_level_pct',
    label: 'Light level',
    unit: '%',
    digits: 1,
    optional: true,
    connectNulls: true,
  },
];

/**
 * Multi-field comparison charts. Each chart shows one metric (one unit) across
 * the selected fields, with a separate Y axis per chart.
 */
export function ComparisonCharts({
  fields,
  histories,
  range,
  colorIndexForField,
}: {
  fields: Field[];
  histories: Record<string, FieldHistoryResponse>;
  range: TimeRange;
  colorIndexForField?: (fieldId: string) => number;
}) {
  const colorIndex = (fieldId: string, fallbackIndex: number) =>
    colorIndexForField ? colorIndexForField(fieldId) : fallbackIndex;
  const fieldIds = fields.map((field) => field.field_id);
  const metrics = COMPARE_METRICS.filter(
    (metric) =>
      !metric.optional ||
      fields.some((field) => historyHasMetric(histories[field.field_id] ?? null, metric.key)),
  );

  return (
    <div className="chart-grid">
      {metrics.map((metric) => {
        const rows = alignComparisonSeries(histories, fieldIds, range, metric.key);
        const hasData = rows.some((row) =>
          fields.some((field) => typeof row[field.field_id] === 'number'),
        );
        return (
          <section
            className="chart-card chart-card--compare"
            key={metric.key}
            aria-label={`${metric.label} comparison chart`}
          >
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
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={rows} margin={{ top: 10, right: 14, bottom: 4, left: -6 }}>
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
                      formatter={(value, name) => [
                        formatTooltipValue(value, metric.unit, metric.digits),
                        name,
                      ]}
                    />
                    {fields.map((field, index) => (
                      <Line
                        key={field.field_id}
                        type="monotone"
                        dataKey={field.field_id}
                        name={field.name}
                        stroke={getFieldColor(colorIndex(field.field_id, index))}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 3.5, strokeWidth: 0 }}
                        connectNulls={metric.connectNulls}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="chart-empty">
                No {metric.label.toLowerCase()} values were returned for the selected fields and range.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
