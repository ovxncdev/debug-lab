import { STATUSES, type StationStatus } from '../types';

const BADGE: Record<StationStatus, string> = {
  Available: 'bg-green-lt',
  Charging: 'bg-blue-lt',
  Offline: 'bg-secondary-lt',
  Faulted: 'bg-red-lt',
};

export function StatusBadge({ status }: { status: StationStatus }) {
  return <span className={`badge ${BADGE[status]}`}>{status}</span>;
}

interface SelectProps {
  value: StationStatus;
  disabled?: boolean;
  onChange: (status: StationStatus) => void;
}

export function StatusSelect({ value, disabled, onChange }: SelectProps) {
  return (
    <select
      className="form-select form-select-sm"
      style={{ width: 130 }}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as StationStatus)}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}
