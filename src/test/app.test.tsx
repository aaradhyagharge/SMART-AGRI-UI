import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { DemoApiClient } from '../api';
import type { AgriApi, DashboardSummary, LatestReading, TimeRange } from '../api/types';
import {
  apiError,
  createMockApi,
  makeFields,
  makeHistory,
} from './mockApi';

function renderApp(path: string, apiClient: AgriApi = createMockApi()) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App apiClient={apiClient} />
    </MemoryRouter>,
  );
}

function kpiValue(label: string): string {
  const labelEl = screen.getByText(label, { selector: '.kpi-card__label' });
  const card = labelEl.closest('article');
  if (!card) throw new Error(`KPI card not found for ${label}`);
  return card.querySelector('.kpi-card__value')?.textContent?.trim() ?? '';
}

function sectionByHeading(name: string | RegExp): HTMLElement {
  const heading = screen.getByRole('heading', { name });
  const section = heading.closest('section');
  if (!section) throw new Error(`Section not found for heading ${String(name)}`);
  return section;
}

function chartRegion(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

const emptySummary: DashboardSummary = {
  generated_at: null,
  monitored_fields: null,
  fields_needing_attention: null,
  fields_irrigation_recommended: null,
  active_alerts: null,
  farm_conditions: null,
  recent_alerts: null,
  upcoming_irrigation: null,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('routing and layout', () => {
  it('redirects / to /dashboard and renders the live overview with separate status indicators', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Farm overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');

    for (const name of [
      'North Block — Tomato',
      'Riverside — Sugarcane',
      'East Plot — Cotton',
      'South Terrace — Wheat',
    ]) {
      expect(await screen.findByRole('heading', { level: 3, name })).toBeInTheDocument();
    }

    // KPI cards reflect backend summary values.
    expect(kpiValue('Monitored fields')).toBe('4');
    expect(kpiValue('Fields needing attention')).toBe('2');
    expect(kpiValue('Irrigation recommended')).toBe('1');
    expect(kpiValue('Active alerts')).toBe('3');

    // Farm conditions come from the backend summary and label simulated moisture and weather rainfall.
    await screen.findByText('48.7%');
    const conditions = sectionByHeading('Current farm conditions');
    expect(within(conditions).getByText('48.7%')).toBeInTheDocument();
    expect(within(conditions).getByText('28.1 °C')).toBeInTheDocument();
    expect(within(conditions).getByText('55.8%')).toBeInTheDocument();
    expect(within(conditions).getByText('0.4 mm/h')).toBeInTheDocument();
    expect(within(conditions).getByText('Simulated')).toBeInTheDocument();
    expect(within(conditions).getByText('Source: Test Weather Service')).toBeInTheDocument();

    // Field cards show each field's own latest readings with units and simulation labels.
    const field01Card = screen
      .getByRole('heading', { level: 3, name: 'North Block — Tomato' })
      .closest('article')!;
    expect(within(field01Card).getByText('33.3%')).toBeInTheDocument();
    expect(within(field01Card).getByText('28.4 °C')).toBeInTheDocument();
    expect(within(field01Card).getByText('55.5%')).toBeInTheDocument();
    expect(within(field01Card).getByText('0.6 mm/h')).toBeInTheDocument();
    expect(within(field01Card).getByText('Simulated (potentiometer)')).toBeInTheDocument();
    expect(within(field01Card).getByText('Device online')).toBeInTheDocument();
    expect(within(field01Card).queryByText('61.2%')).not.toBeInTheDocument();

    const field03Card = screen
      .getByRole('heading', { level: 3, name: 'East Plot — Cotton' })
      .closest('article')!;
    expect(within(field03Card).getByText('47.7%')).toBeInTheDocument();
    expect(within(field03Card).getByText('33.8 °C')).toBeInTheDocument();
    expect(within(field03Card).queryByText('33.3%')).not.toBeInTheDocument();

    // Field-04 has no backend device_status: freshness is derived from its 7-minute-old timestamp.
    const field04Card = screen
      .getByRole('heading', { level: 3, name: 'South Terrace — Wheat' })
      .closest('article')!;
    expect(within(field04Card).getByText('Device stale')).toBeInTheDocument();

    // Recent alerts and upcoming irrigation from the API are listed.
    const recentAlerts = sectionByHeading('Recent alerts');
    expect(
      await within(recentAlerts).findByText('Low soil moisture in North Block'),
    ).toBeInTheDocument();
    const upcoming = sectionByHeading('Upcoming irrigation');
    expect(await within(upcoming).findByText(/Estimated water: 4,200 L/)).toBeInTheDocument();
    expect(await within(upcoming).findByText(/Suggested time:/)).toBeInTheDocument();

    // Connection indicators: distinct frontend->backend, DB, MQTT and weather rows.
    const panel = sectionByHeading(/Backend & service status/);
    expect(within(panel).getByText('Frontend → FastAPI backend')).toBeInTheDocument();
    expect(within(panel).getByText('Database')).toBeInTheDocument();
    expect(within(panel).getByText('MQTT broker')).toBeInTheDocument();
    expect(within(panel).getByText('Weather service (rainfall)')).toBeInTheDocument();
    expect(await screen.findByText('API online')).toBeInTheDocument();
    expect(await screen.findByText('DB: Online')).toBeInTheDocument();
    expect(await screen.findByText('MQTT: Degraded')).toBeInTheDocument();

    // Live mode never shows the DEMO DATA banner.
    expect(screen.queryByText('DEMO DATA')).not.toBeInTheDocument();
  });

  it('shows a useful 404 page for unknown routes with links back to known pages', async () => {
    renderApp('/does-not-exist');

    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('/does-not-exist')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to dashboard/i })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Browse fields/i })).toHaveAttribute('href', '/fields');
  });

  it('supports direct nested field URLs with browser back/forward navigation', async () => {
    window.history.replaceState({}, '', '/fields/field-01');
    render(
      <BrowserRouter>
        <App apiClient={createMockApi()} />
      </BrowserRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Alerts' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Alerts' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alerts' })).toHaveAttribute('aria-current', 'page');

    await act(async () => {
      window.history.back();
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();

    await act(async () => {
      window.history.forward();
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Alerts' })).toBeInTheDocument();

    window.history.replaceState({}, '', '/');
  });
});

describe('field detail page', () => {
  it('shows only the selected field with its units, charts, alerts, recommendations and irrigation', async () => {
    renderApp('/fields/field-03');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'East Plot — Cotton' }),
    ).toBeInTheDocument();

    // Breadcrumbs and active nested navigation.
    const breadcrumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(breadcrumbs).getByRole('link', { name: 'Fields' })).toHaveAttribute('href', '/fields');
    expect(within(breadcrumbs).getByText('East Plot — Cotton')).toBeInTheDocument();
    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primaryNav).getByRole('link', { name: 'Fields' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Current conditions: only field-03 values, moisture clearly marked simulated, units per metric.
    const conditions = sectionByHeading('Current conditions');
    await within(conditions).findByText('47.7%');
    expect(within(conditions).getByText('33.8 °C')).toBeInTheDocument();
    expect(within(conditions).getByText('43.3%')).toBeInTheDocument();
    expect(within(conditions).getByText('0 mm/h')).toBeInTheDocument();
    expect(within(conditions).getAllByText('Simulated (potentiometer)').length).toBeGreaterThanOrEqual(1);
    expect(within(conditions).getByText(/Potentiometer input — simulated/)).toBeInTheDocument();
    expect(within(conditions).getByText('Source: Test Weather Service')).toBeInTheDocument();
    expect(within(conditions).queryByText('33.3%')).not.toBeInTheDocument();
    expect(within(conditions).queryByText('28.4 °C')).not.toBeInTheDocument();
    expect(screen.queryByText('North Block — Tomato')).not.toBeInTheDocument();

    // History: separate charts/axes per unit.
    const moistureChart = await waitFor(() => chartRegion('Soil moisture history chart'));
    expect(within(moistureChart).getByRole('heading', { level: 3, name: 'Soil moisture' })).toBeInTheDocument();
    expect(within(moistureChart).getByText('Simulated (potentiometer)')).toBeInTheDocument();
    expect(within(moistureChart).getByText('%', { selector: '.unit-pill' })).toBeInTheDocument();

    const temperatureChart = chartRegion('Temperature history chart');
    expect(within(temperatureChart).getByText('°C', { selector: '.unit-pill' })).toBeInTheDocument();
    expect(within(temperatureChart).queryByText('Simulated (potentiometer)')).not.toBeInTheDocument();

    const rainfallChart = chartRegion('Rainfall rate history chart');
    expect(within(rainfallChart).getByText('mm/h', { selector: '.unit-pill' })).toBeInTheDocument();
    expect(chartRegion('Humidity history chart')).toBeInTheDocument();
    expect(chartRegion('Light level history chart')).toBeInTheDocument();

    // Alerts are filtered to this field (field-01 alert must not appear).
    const fieldAlerts = sectionByHeading('Alerts for this field');
    expect(
      await within(fieldAlerts).findByRole('heading', {
        level: 3,
        name: 'Heat stress watch in East Plot',
      }),
    ).toBeInTheDocument();
    expect(
      within(fieldAlerts).queryByText('Low soil moisture in North Block'),
    ).not.toBeInTheDocument();

    // Recommendations for this field only, with rule engine labeled honestly.
    const recs = sectionByHeading('Recommendations for this field');
    const recHeading = await within(recs).findByRole('heading', {
      level: 3,
      name: 'Cool the Cotton canopy before 14:00',
    });
    const recCard = recHeading.closest('article')!;
    expect(within(recCard).getByText('Rule engine (not an AI prediction)')).toBeInTheDocument();
    expect(
      within(recCard).getByText('Temperature 33.8 °C is near the 35 °C upper threshold'),
    ).toBeInTheDocument();
    expect(
      within(recs).queryByText('Irrigate Tomato block before evening'),
    ).not.toBeInTheDocument();

    // Irrigation status side card.
    const irrigation = sectionByHeading('Irrigation status');
    expect(await within(irrigation).findByText('6 mm within 12 h')).toBeInTheDocument();
    expect(within(irrigation).getAllByText('Not required').length).toBeGreaterThanOrEqual(3);
    expect(within(irrigation).getByText(/Test Weather Service/)).toBeInTheDocument();
    expect(within(irrigation).getByText('70%')).toBeInTheDocument();

    // Crop & field configuration.
    const info = sectionByHeading('Crop & field information');
    expect(within(info).getByText('Cotton (Bt hybrid)')).toBeInTheDocument();
    expect(within(info).getByText('Flowering')).toBeInTheDocument();
    expect(within(info).getByText('3,800 m²')).toBeInTheDocument();
    expect(within(info).getByText('Black soil')).toBeInTheDocument();
    expect(within(info).getByText('45–70%')).toBeInTheDocument();
    expect(within(info).getByText('22–35 °C')).toBeInTheDocument();
    expect(within(info).getByText('45–80%')).toBeInTheDocument();
  });

  it('requests history for the selected range and updates the range buttons', async () => {
    const baseFields = makeFields();
    const historySpy = vi.fn(async (fieldId: string, range: TimeRange) =>
      makeHistory(baseFields.find((field) => field.field_id === fieldId)!, range),
    );
    renderApp('/fields/field-01', createMockApi({ history: historySpy }));

    await waitFor(() => chartRegion('Soil moisture history chart'));
    expect(historySpy).toHaveBeenCalledWith('field-01', '24h');
    expect(screen.getByRole('button', { name: '24 hours' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    await waitFor(() => expect(historySpy).toHaveBeenCalledWith('field-01', '7d'));
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '24 hours' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(historySpy).toHaveBeenCalledWith('field-01', '30d'));
  });

  it('shows a field-not-found state for unknown field IDs', async () => {
    renderApp('/fields/field-99');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Field not found' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/We couldn't find that field/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to fields' })).toHaveAttribute('href', '/fields');
    expect(screen.queryByRole('heading', { name: 'Current conditions' })).not.toBeInTheDocument();
  });

  it('falls back to the reading embedded in /api/fields when /latest fails, with a retry', async () => {
    const latestSpy = vi.fn(async () => {
      throw apiError('http', {
        status: 500,
        endpoint: '/api/fields/field-01/latest',
        message: 'Latest endpoint temporarily unavailable',
      });
    });
    renderApp('/fields/field-01', createMockApi({ latest: latestSpy }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Latest reading endpoint unavailable')).toBeInTheDocument();
    expect(screen.getByText(/Showing the reading embedded in \/api\/fields instead/)).toBeInTheDocument();

    const conditions = sectionByHeading('Current conditions');
    expect(within(conditions).getByText('33.3%')).toBeInTheDocument();

    const callsBefore = latestSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Retry latest reading' }));
    await waitFor(() => expect(latestSpy.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it('shows Not available instead of fabricated values when reading metrics and thresholds are missing', async () => {
    const baseFields = makeFields();
    const fieldsNoData = baseFields.map((field) =>
      field.field_id === 'field-01'
        ? { ...field, latest: null, status: null, status_reason: null, thresholds: null }
        : field,
    );
    const emptyReading: LatestReading = {
      field_id: 'field-01',
      device_id: 'wokwi-field-01',
      timestamp: null,
      soil_moisture_pct: null,
      temperature_c: null,
      humidity_pct: null,
      rainfall_mm_h: null,
      rainfall_timestamp: null,
      rainfall_source: null,
      light_level_pct: null,
      simulated: null,
      moisture_simulated: null,
      device_status: null,
    };
    const api = createMockApi({
      fields: async () => ({ generated_at: null, fields: fieldsNoData }),
      latest: async () => emptyReading,
    });
    renderApp('/fields/field-01', api);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();
    const conditions = sectionByHeading('Current conditions');
    await within(conditions).findByText('No timestamp provided by backend');
    expect(within(conditions).getAllByText('Not available').length).toBeGreaterThanOrEqual(4);
    expect(within(conditions).getByText('No timestamp provided by backend')).toBeInTheDocument();
    expect(within(conditions).queryByText(/\d+\.\d+\s?(%|°C|mm\/h)/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Device status unknown').length).toBeGreaterThanOrEqual(1);

    const info = sectionByHeading('Crop & field information');
    expect(within(info).getByText(/No thresholds were provided by the backend/)).toBeInTheDocument();
  });
});

describe('fields page', () => {
  it('lists all fields with units, supports search/status filters, and links to field details', async () => {
    renderApp('/fields');
    expect(await screen.findByRole('heading', { level: 1, name: 'Fields' })).toBeInTheDocument();

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getByText(/Simulated \(potentiometer\)/)).toBeInTheDocument();
    expect(within(table).getByText(/Weather service · mm\/h/)).toBeInTheDocument();

    expect(within(table).getByRole('link', { name: 'North Block — Tomato' })).toHaveAttribute(
      'href',
      '/fields/field-01',
    );
    expect(within(table).getByText('33.3%')).toBeInTheDocument();
    expect(within(table).getByText('28.4 °C')).toBeInTheDocument();
    expect(within(table).getByText('0.6 mm/h')).toBeInTheDocument();
    expect(within(table).getAllByText('Needs attention')).toHaveLength(2);
    const field04Row = within(table).getByText('wokwi-field-04').closest('tr')!;
    expect(within(field04Row).getByText('Device stale')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search fields'), { target: { value: 'cotton' } });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('East Plot — Cotton')).toBeInTheDocument();
    expect(within(table).queryByText('North Block — Tomato')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 4 fields/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(within(table).getAllByRole('row')).toHaveLength(5);

    fireEvent.change(screen.getByLabelText('Field status'), { target: { value: 'optimal' } });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('Riverside — Sugarcane')).toBeInTheDocument();
    expect(within(table).getByText('South Terrace — Wheat')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search fields'), { target: { value: 'zzzz' } });
    expect(screen.getByRole('heading', { level: 3, name: 'No fields match these filters' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    const tableAfterClear = screen.getByRole('table');
    expect(within(tableAfterClear).getAllByRole('row')).toHaveLength(5);

    // Follow a field link, then use the breadcrumb to return to the list.
    fireEvent.click(within(tableAfterClear).getByRole('link', { name: 'North Block — Tomato' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', {
        name: 'Fields',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Fields' })).toBeInTheDocument();
  });

  it('shows a retryable error state when fields cannot be loaded', async () => {
    const fieldsSpy = vi.fn(async () => {
      throw apiError('network', { endpoint: '/api/fields' });
    });
    renderApp('/fields', createMockApi({ fields: fieldsSpy }));

    expect(await screen.findByText('Fields could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Test network failure for /api/fields')).toBeInTheDocument();
    expect(screen.getByText('/api/fields')).toBeInTheDocument();
    const callsBefore = fieldsSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(fieldsSpy.mock.calls.length).toBeGreaterThan(callsBefore));
  });
});

describe('alerts page', () => {
  it('lists alerts read-only with severity, status and filters and no action buttons', async () => {
    renderApp('/alerts');
    expect(await screen.findByRole('heading', { level: 1, name: 'Alerts' })).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Low soil moisture in North Block' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Heat stress watch in East Plot' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Irrigation deferred for forecast rain' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Showing 4 of 4 alerts/)).toBeInTheDocument();

    // Read-only notice and no acknowledge/dismiss/resolve buttons.
    expect(screen.getByText('Read-only alert feed')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /acknowledge|dismiss|resolve|mark/i }),
    ).not.toBeInTheDocument();

    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(4);
    const criticalCard = screen
      .getByRole('heading', { level: 3, name: 'Heat stress watch in East Plot' })
      .closest('article')!;
    expect(within(criticalCard).getByText('Critical')).toBeInTheDocument();
    expect(within(criticalCard).getByText('Active')).toBeInTheDocument();
    expect(within(criticalCard).getByText(/East Plot — Cotton \(field-03\)/)).toBeInTheDocument();

    const resolvedCard = screen
      .getByRole('heading', { level: 3, name: 'Irrigation deferred for forecast rain' })
      .closest('article')!;
    expect(within(resolvedCard).getByText('Resolved')).toBeInTheDocument();

    // Severity filter.
    fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'critical' } });
    expect(
      screen.queryByRole('heading', { level: 3, name: 'Low soil moisture in North Block' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Heat stress watch in East Plot' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 4 alerts/)).toBeInTheDocument();

    // Combined filter with no matches shows a clear empty state.
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'resolved' } });
    expect(
      screen.getByRole('heading', { level: 3, name: 'No alerts match these filters' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Low soil moisture in North Block' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(4);

    // Field filter.
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'field-02' } });
    expect(
      screen.getByRole('heading', { level: 3, name: 'Irrigation deferred for forecast rain' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('explains when the alerts endpoint is not available (404)', async () => {
    renderApp(
      '/alerts',
      createMockApi({
        alerts: async () => {
          throw apiError('http', { status: 404, endpoint: '/api/alerts', message: 'Not Found' });
        },
      }),
    );

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Alerts are not available from this backend' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/GET \/api\/alerts returned HTTP 404/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('recommendations page', () => {
  it('groups recommendations per field, labels rule-engine and model sources honestly, and filters', async () => {
    renderApp('/recommendations');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Recommendations' }),
    ).toBeInTheDocument();

    const ruleHeading = await screen.findByRole('heading', {
      level: 3,
      name: 'Irrigate Tomato block before evening',
    });
    const ruleCard = ruleHeading.closest('article')!;
    expect(within(ruleCard).getByText('High priority')).toBeInTheDocument();
    expect(within(ruleCard).getByText('Rule engine (not an AI prediction)')).toBeInTheDocument();
    expect(within(ruleCard).queryByText(/Backend model/)).not.toBeInTheDocument();
    expect(
      within(ruleCard).getByText('Soil moisture 33.3% is below the 42% minimum target'),
    ).toBeInTheDocument();

    const modelCard = screen
      .getByRole('heading', { level: 3, name: 'Hold the current Sugarcane schedule' })
      .closest('article')!;
    expect(within(modelCard).getByText('Backend model (ml_model)')).toBeInTheDocument();

    // Field-04 returned an empty list: show per-field empty copy, not a fake recommendation.
    const field04Group = screen
      .getByRole('heading', { level: 2, name: 'South Terrace — Wheat' })
      .closest('section')!;
    expect(
      within(field04Group).getByText('The backend returned no recommendations for this field.'),
    ).toBeInTheDocument();

    expect(screen.getAllByRole('article')).toHaveLength(4);
    expect(screen.getByText('4 recommendations')).toBeInTheDocument();

    // Priority filter.
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
    expect(
      screen.queryByRole('heading', { level: 3, name: 'Hold the current Sugarcane schedule' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Irrigate Tomato block before evening' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Cool the Cotton canopy before 14:00' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText(/Showing 2 recommendations across 4 fields/)).toBeInTheDocument();

    // Priority with no matches.
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'other' } });
    expect(
      screen.getByRole('heading', { level: 3, name: 'No recommendations match these filters' }),
    ).toBeInTheDocument();

    // Filtering to field-04 still explains that this field has no recommendations.
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'field-04' } });
    expect(
      screen.getByRole('heading', { level: 2, name: 'South Terrace — Wheat' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The backend returned no recommendations for this field.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 3, name: 'No recommendations match these filters' }),
    ).not.toBeInTheDocument();
  });

  it('reports partial field failures and keeps other fields visible', async () => {
    renderApp(
      '/recommendations',
      createMockApi({
        recommendations: async (fieldId) => {
          if (fieldId === 'field-02') {
            throw apiError('http', {
              status: 404,
              endpoint: '/api/fields/field-02/recommendations',
              message: 'Not Found',
            });
          }
          return {
            field_id: fieldId,
            generated_at: null,
            recommendations:
              fieldId === 'field-01'
                ? [
                    {
                      id: 'r1',
                      title: 'Irrigate Tomato block before evening',
                      description: 'Apply water.',
                      category: null,
                      priority: 'high',
                      crop: 'Tomato',
                      growth_stage: 'Fruiting',
                      based_on: [],
                      method: 'rule_engine',
                      timestamp: null,
                    },
                  ]
                : [],
          };
        },
      }),
    );

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Irrigate Tomato block before evening' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Recommendations are not available for some fields')).toBeInTheDocument();
    const group = screen
      .getByRole('heading', { level: 2, name: 'Riverside — Sugarcane' })
      .closest('section')!;
    expect(within(group).getByText('Recommendations not available for this field.')).toBeInTheDocument();
    expect(within(group).getByText(/returned 404 for \/api\/fields\/field-02\/recommendations/)).toBeInTheDocument();
  });
});

describe('irrigation page', () => {
  it('shows recommended, not-required and insufficient-data decisions without invented volumes', async () => {
    renderApp('/irrigation');
    expect(await screen.findByRole('heading', { level: 1, name: 'Irrigation' })).toBeInTheDocument();

    const summary = await screen.findByRole('region', { name: 'Irrigation forecast summary' });
    await waitFor(() => expect(kpiValue('Total estimated water')).toBe('4,200 L'));
    expect(kpiValue('Irrigation recommended')).toBe('1');
    expect(kpiValue('Not required')).toBe('2');
    expect(kpiValue('Insufficient data')).toBe('1');
    expect(
      within(summary).getByText('Total supplied by the backend forecast'),
    ).toBeInTheDocument();

    // Field-01: recommended with backend-supplied estimates.
    const field01Card = (
      await screen.findByRole('heading', { level: 2, name: 'North Block — Tomato' })
    ).closest('article')!;
    expect(within(field01Card).getByText('Irrigation recommended')).toBeInTheDocument();
    expect(within(field01Card).getByText('4,200 L')).toBeInTheDocument();
    expect(within(field01Card).getByText('35 min')).toBeInTheDocument();
    expect(within(field01Card).getByText('0.4 mm within 6 h')).toBeInTheDocument();
    expect(within(field01Card).getByText('82%')).toBeInTheDocument();
    expect(within(field01Card).getByText(/Test Weather Service/)).toBeInTheDocument();
    expect(within(field01Card).getByRole('link', { name: 'Open field details' })).toHaveAttribute(
      'href',
      '/fields/field-01',
    );

    // Field-02: not required, no water volume or duration shown as numbers.
    const field02Card = screen
      .getByRole('heading', { level: 2, name: 'Riverside — Sugarcane' })
      .closest('article')!;
    expect(within(field02Card).getAllByText('Not required').length).toBeGreaterThanOrEqual(3);
    expect(within(field02Card).queryByText(/\d[\d,]* L/)).not.toBeInTheDocument();
    expect(within(field02Card).getByText('0.2 mm within 6 h')).toBeInTheDocument();
    expect(within(field02Card).getByText('Not available')).toBeInTheDocument();

    // Field-04: insufficient data, with explicit copy and no estimates.
    const field04Card = screen
      .getByRole('heading', { level: 2, name: 'South Terrace — Wheat' })
      .closest('article')!;
    expect(within(field04Card).getAllByText('Insufficient data').length).toBeGreaterThanOrEqual(3);
    expect(
      within(field04Card).getByText(/Water volume and timing are not shown because the backend could not determine/),
    ).toBeInTheDocument();
    expect(within(field04Card).queryByText(/\d[\d,]* L/)).not.toBeInTheDocument();
  });

  it('shows an honest empty state when the forecast endpoint is missing (404)', async () => {
    renderApp(
      '/irrigation',
      createMockApi({
        forecast: async () => {
          throw apiError('http', {
            status: 404,
            endpoint: '/api/irrigation/forecast',
            message: 'Not Found',
          });
        },
      }),
    );

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Irrigation forecast is not available' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/GET \/api\/irrigation\/forecast \(HTTP 404\)/)).toBeInTheDocument();
    expect(screen.getByText(/No water volumes, timing or recommendations are fabricated/)).toBeInTheDocument();
    expect(screen.queryByText(/\d[\d,]* L/)).not.toBeInTheDocument();
  });
});

describe('devices page', () => {
  it('derives field device associations and freshness separately from backend connection status', async () => {
    renderApp('/devices');
    expect(await screen.findByRole('heading', { level: 1, name: 'Devices' })).toBeInTheDocument();

    expect(await screen.findByText('3 online')).toBeInTheDocument();
    expect(screen.getByText('1 stale')).toBeInTheDocument();
    expect(screen.getByText('0 offline')).toBeInTheDocument();
    expect(screen.getByText('0 unknown')).toBeInTheDocument();

    expect(
      screen.getByText('Device freshness is separate from backend status'),
    ).toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(5);

    const row01 = within(table).getByText('wokwi-field-01').closest('tr')!;
    expect(within(row01).getByRole('link', { name: 'North Block — Tomato' })).toHaveAttribute(
      'href',
      '/fields/field-01',
    );
    expect(within(row01).getByText('Device online')).toBeInTheDocument();
    expect(within(row01).getByText(/Moisture 33\.3% \(sim\)/)).toBeInTheDocument();

    const row04 = within(table).getByText('wokwi-field-04').closest('tr')!;
    expect(within(row04).getByText('Device stale')).toBeInTheDocument();
    expect(within(row04).getByText(/\(from timestamp\)/)).toBeInTheDocument();
    expect(within(row04).getByText(/Moisture 52\.5% \(sim\)/)).toBeInTheDocument();

    const panel = sectionByHeading(/Backend & service status/);
    expect(await within(panel).findByText('Database')).toBeInTheDocument();
    expect(within(panel).getByText('MQTT broker')).toBeInTheDocument();
    expect(await screen.findByText('MQTT: Degraded')).toBeInTheDocument();
  });
});

describe('settings page', () => {
  it('is read-only: displays configuration with no inputs or save controls', async () => {
    renderApp('/settings');
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Editing is not supported by the backend yet')).toBeInTheDocument();

    const field01Card = (
      await screen.findByRole('heading', { level: 2, name: 'North Block — Tomato' })
    ).closest('article')!;
    expect(within(field01Card).getByText('Tomato')).toBeInTheDocument();
    expect(within(field01Card).getByText('Determinate hybrid')).toBeInTheDocument();
    expect(within(field01Card).getByText('Fruiting')).toBeInTheDocument();
    expect(within(field01Card).getByText('2,400 m²')).toBeInTheDocument();
    expect(within(field01Card).getByText('Loam')).toBeInTheDocument();
    expect(within(field01Card).getByText('wokwi-field-01 · ESP32 DevKit + DHT22 + potentiometer (simulated, Wokwi)')).toBeInTheDocument();
    expect(within(field01Card).getByText('42% – 65%')).toBeInTheDocument();
    expect(within(field01Card).getByText('18 °C – 32 °C')).toBeInTheDocument();
    expect(within(field01Card).getByText('45% – 80%')).toBeInTheDocument();
    expect(within(field01Card).getByText('Read-only')).toBeInTheDocument();

    const main = document.getElementById('main-content')!;
    expect(main.querySelectorAll('input, select, textarea, button')).toHaveLength(0);

    expect(screen.getByText('Photo-based crop health analysis:')).toBeInTheDocument();
    expect(screen.getByText(/not implemented here\. It requires a backend image-analysis endpoint/)).toBeInTheDocument();
    expect(screen.getByText(/PUT \/api\/settings/)).toBeInTheDocument();
  });
});

describe('analytics page', () => {
  it('compares selected fields per metric with separate units, snapshot table and filters', async () => {
    const baseFields = makeFields();
    const historySpy = vi.fn(async (fieldId: string, range: TimeRange) =>
      makeHistory(baseFields.find((field) => field.field_id === fieldId)!, range),
    );
    renderApp('/analytics', createMockApi({ history: historySpy }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Analytics' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Field comparison · 24 hours' }),
    ).toBeInTheDocument();

    // One chart per metric; each has its own unit pill.
    const moistureChart = chartRegion('Soil moisture comparison chart');
    expect(within(moistureChart).getByText('%', { selector: '.unit-pill' })).toBeInTheDocument();
    expect(within(moistureChart).getByText('Simulated (potentiometer)')).toBeInTheDocument();
    expect(
      within(chartRegion('Temperature comparison chart')).getByText('°C', { selector: '.unit-pill' }),
    ).toBeInTheDocument();
    expect(
      within(chartRegion('Humidity comparison chart')).getByText('%', { selector: '.unit-pill' }),
    ).toBeInTheDocument();
    expect(
      within(chartRegion('Rainfall rate comparison chart')).getByText('mm/h', {
        selector: '.unit-pill',
      }),
    ).toBeInTheDocument();
    expect(
      within(chartRegion('Light level comparison chart')).getByText('%', { selector: '.unit-pill' }),
    ).toBeInTheDocument();

    const legend = screen.getByRole('list', { name: 'Chart legend' });
    expect(within(legend).getAllByRole('listitem')).toHaveLength(4);
    expect(within(legend).getByText('North Block — Tomato')).toBeInTheDocument();
    expect(within(legend).getByText('South Terrace — Wheat')).toBeInTheDocument();

    // Snapshot table contains the four fields' latest readings and units.
    const snapshot = sectionByHeading('Latest snapshot of selected fields');
    const snapshotTable = within(snapshot).getByRole('table');
    expect(within(snapshotTable).getByText('33.3%')).toBeInTheDocument();
    expect(within(snapshotTable).getByText('61.2%')).toBeInTheDocument();
    expect(within(snapshotTable).getByText('47.7%')).toBeInTheDocument();
    expect(within(snapshotTable).getByText('52.5%')).toBeInTheDocument();
    expect(within(snapshotTable).getByText(/Simulated · %/)).toBeInTheDocument();

    // Toggle fields off; requests are only made for the remaining selected field.
    const chip02 = screen.getByRole('button', { name: /Riverside — Sugarcane/ });
    const chip03 = screen.getByRole('button', { name: /East Plot — Cotton/ });
    const chip04 = screen.getByRole('button', { name: /South Terrace — Wheat/ });
    for (const chip of [chip02, chip03, chip04]) {
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'false');
    }
    const singleLegend = await screen.findByRole('list', { name: 'Chart legend' });
    expect(within(singleLegend).getAllByRole('listitem')).toHaveLength(1);
    await waitFor(() => {
      const lastCall = historySpy.mock.calls[historySpy.mock.calls.length - 1];
      expect(lastCall[0]).toBe('field-01');
      expect(lastCall[1]).toBe('24h');
    });

    // Deselect all -> explicit empty state; select all restores charts.
    fireEvent.click(screen.getByRole('button', { name: /North Block — Tomato/ }));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Select at least one field' }),
    ).toBeInTheDocument();
    const selectAll = screen
      .getAllByRole('button', { name: 'Select all fields' })
      .find((button) => !button.hasAttribute('disabled'))!;
    fireEvent.click(selectAll);
    await waitFor(() => {
      for (const chip of [
        screen.getByRole('button', { name: /Riverside — Sugarcane/ }),
        screen.getByRole('button', { name: /East Plot — Cotton/ }),
        screen.getByRole('button', { name: /South Terrace — Wheat/ }),
      ]) {
        expect(chip).toHaveAttribute('aria-pressed', 'true');
      }
    });
    await waitFor(() => expect(chartRegion('Soil moisture comparison chart')).toBeInTheDocument());

    // Range change updates heading and refetches histories.
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Field comparison · 7 days' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(historySpy).toHaveBeenCalledWith('field-04', '7d'),
    );
  });

  it('shows partial history failures while keeping charts for the other fields', async () => {
    const baseFields = makeFields();
    renderApp(
      '/analytics',
      createMockApi({
        history: async (fieldId, range) => {
          if (fieldId === 'field-02') {
            throw apiError('http', {
              status: 500,
              endpoint: '/api/fields/field-02/history',
              message: 'History store unavailable',
            });
          }
          return makeHistory(baseFields.find((field) => field.field_id === fieldId)!, range);
        },
      }),
    );

    expect(await screen.findByText('Some selected fields could not be loaded')).toBeInTheDocument();
    expect(screen.getByText(/History store unavailable/)).toBeInTheDocument();
    expect(chartRegion('Soil moisture comparison chart')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Chart legend' })).getAllByRole('listitem')).toHaveLength(4);
  });
});

describe('missing data, failure and stale states', () => {
  it('shows Not available and per-section errors instead of fabricated values on the dashboard', async () => {
    const baseFields = makeFields();
    const emptyFields = baseFields.map((field) => ({
      ...field,
      latest: null,
      status: null,
      status_reason: null,
      thresholds: null,
    }));
    const alertsSpy = vi.fn(async () => {
      throw apiError('http', {
        status: 500,
        endpoint: '/api/alerts',
        message: 'Alerts backend down',
      });
    });
    const api = createMockApi({
      fields: async () => ({ generated_at: null, fields: emptyFields }),
      summary: async () => emptySummary,
      alerts: alertsSpy,
      forecast: async () => {
        throw apiError('network', { endpoint: '/api/irrigation/forecast' });
      },
    });
    renderApp('/dashboard', api);

    expect(
      await screen.findByRole('heading', { level: 3, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();

    // Only the field count can be derived from the returned list; the rest are unavailable.
    expect(kpiValue('Monitored fields')).toBe('4');
    expect(kpiValue('Fields needing attention')).toBe('Not available');
    expect(kpiValue('Irrigation recommended')).toBe('Not available');
    expect(kpiValue('Active alerts')).toBe('Not available');

    // Field cards contain no readings or statuses.
    const fieldCard = screen
      .getByRole('heading', { level: 3, name: 'North Block — Tomato' })
      .closest('article')!;
    expect(
      within(fieldCard).getByText('No latest reading is available for this field from the backend.'),
    ).toBeInTheDocument();
    expect(within(fieldCard).getByText('Device status unknown')).toBeInTheDocument();
    expect(within(fieldCard).getByText('Not available')).toBeInTheDocument();
    expect(screen.queryByText('33.3%')).not.toBeInTheDocument();
    expect(screen.queryByText(/4,200 L/)).not.toBeInTheDocument();

    // Farm conditions missing from summary.
    const conditions = sectionByHeading('Current farm conditions');
    expect(within(conditions).getByText('Farm conditions not available')).toBeInTheDocument();
    expect(within(conditions).getByText(/responded without farm_conditions/)).toBeInTheDocument();

    // Alerts failure with retry.
    const recentAlerts = sectionByHeading('Recent alerts');
    expect(await within(recentAlerts).findByText('Alerts not available.')).toBeInTheDocument();
    expect(within(recentAlerts).getByText(/Alerts backend down/)).toBeInTheDocument();
    const alertCallsBefore = alertsSpy.mock.calls.length;
    fireEvent.click(within(recentAlerts).getByRole('button', { name: 'Retry alerts' }));
    await waitFor(() => expect(alertsSpy.mock.calls.length).toBeGreaterThan(alertCallsBefore));

    // Irrigation forecast failure.
    const upcoming = sectionByHeading('Upcoming irrigation');
    expect(
      await within(upcoming).findByText('Irrigation forecast not available.'),
    ).toBeInTheDocument();
    expect(
      within(upcoming).getByText(/Test network failure for \/api\/irrigation\/forecast/),
    ).toBeInTheDocument();
    expect(within(upcoming).getByRole('button', { name: 'Retry forecast' })).toBeInTheDocument();
  });

  it('shows a retryable error state when every dashboard endpoint fails', async () => {
    const fieldsSpy = vi.fn(async () => {
      throw apiError('network', { endpoint: '/api/fields' });
    });
    const api = createMockApi({
      fields: fieldsSpy,
      summary: async () => {
        throw apiError('network', { endpoint: '/api/dashboard/summary' });
      },
      alerts: async () => {
        throw apiError('network', { endpoint: '/api/alerts' });
      },
      forecast: async () => {
        throw apiError('network', { endpoint: '/api/irrigation/forecast' });
      },
    });
    renderApp('/dashboard', api);

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Unable to load the farm overview' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Test network failure for /api/fields')).toBeInTheDocument();
    expect(screen.getByText('/api/fields')).toBeInTheDocument();
    const callsBefore = fieldsSpy.mock.calls.length;
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(fieldsSpy.mock.calls.length).toBeGreaterThan(callsBefore));
  });
});

describe('demo mode', () => {
  it('labels demo fixtures everywhere and never pretends to have a live backend or MQTT connection', async () => {
    renderApp('/dashboard', new DemoApiClient());

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Farm overview' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 3, name: 'North Block — Tomato' }),
    ).toBeInTheDocument();

    // Banner + sidebar + topbar labels.
    const banner = document.querySelector('.demo-banner');
    expect(banner).not.toBeNull();
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveTextContent('DEMO DATA');
    expect(screen.getAllByText(/VITE_DEMO_MODE=true/).length).toBeGreaterThanOrEqual(1);
    expect(banner).toHaveTextContent(/synthetic\s+fixtures, not live sensor or backend data/);
    expect(screen.getByText('DEMO DATA is active')).toBeInTheDocument();
    expect(screen.getByText('Fixture mode · no live API or MQTT')).toBeInTheDocument();
    expect(screen.getByText('DEMO DATA is active')).toBeInTheDocument();
    expect(screen.getByText('Fixture mode · no live API or MQTT')).toBeInTheDocument();

    // Topbar does not show live API/DB/MQTT badges.
    const topbarStatus = document.querySelector('.topbar-status')!;
    expect(within(topbarStatus as HTMLElement).getByText('DEMO DATA')).toBeInTheDocument();
    expect(
      within(topbarStatus as HTMLElement).queryByText(/API online|API unreachable|DB:|MQTT:/),
    ).not.toBeInTheDocument();

    // Connection panel marks backend, database and MQTT as not applicable in demo mode.
    const panel = sectionByHeading(/Backend & service status/);
    expect(within(panel).getAllByText('Not applicable').length).toBeGreaterThanOrEqual(2);
    expect(within(panel).getByText(/Not applicable in demo mode — no database is connected/)).toBeInTheDocument();
    expect(within(panel).getByText(/Not applicable in demo mode — no MQTT broker is connected/)).toBeInTheDocument();
    expect(within(panel).getByText('Demo fixtures (no backend)')).toBeInTheDocument();
  }, 15_000);
});
