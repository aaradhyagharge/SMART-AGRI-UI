import type { ReactNode } from 'react';
import type { BadgeTone } from '../lib/fieldStatus';

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
  title,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
  title?: string;
}) {
  return (
    <span className={`badge badge--${tone}`} title={title}>
      {dot ? <span className="badge__dot" aria-hidden="true" /> : null}
      <span className="badge__text">{children}</span>
    </span>
  );
}

/**
 * Soil moisture comes from a potentiometer simulating the sensor, so it is
 * always labeled as simulated rather than presented as a physical probe reading.
 */
export function SimulatedTag({ label = 'Simulated (potentiometer)' }: { label?: string }) {
  return (
    <span
      className="sim-tag"
      title="Simulated soil moisture from a potentiometer — not a physical soil-moisture probe."
    >
      {label}
    </span>
  );
}
