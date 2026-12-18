import { useId } from 'react';
import type { TimeRange } from '../api/types';

const TIME_RANGE_OPTIONS: Array<{ value: TimeRange; label: string }> = [
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

export function RangeSelector({
  value,
  onChange,
  label = 'Time range',
  disabled = false,
}: {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
  label?: string;
  disabled?: boolean;
}) {
  const groupId = useId();
  return (
    <div className="segmented" role="group" aria-labelledby={groupId}>
      <span id={groupId} className="segmented__label">
        {label}
      </span>
      <div className="segmented__buttons">
        {TIME_RANGE_OPTIONS.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              className={`segmented__btn ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
