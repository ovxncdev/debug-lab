import type { Stats } from '../types';

interface Props {
  stats?: Stats;
  isLoading: boolean;
}

export function StatsCards({ stats, isLoading }: Props) {
  const fmt = (n?: number) => (n === undefined ? '—' : n.toLocaleString());
  const cards = [
    { label: 'Total stations', value: fmt(stats?.total_stations) },
    { label: 'Available', value: fmt(stats?.by_status.Available), color: 'text-green' },
    { label: 'Charging', value: fmt(stats?.by_status.Charging), color: 'text-blue' },
    {
      label: 'Offline / Faulted',
      value: stats ? fmt(stats.by_status.Offline + stats.by_status.Faulted) : '—',
      color: 'text-red',
    },
    { label: 'Online', value: stats ? `${stats.online_percent}%` : '—' },
    { label: 'Energy today (kWh)', value: fmt(stats?.energy_today_kwh) },
  ];

  return (
    <div className="row row-cards mb-3">
      {cards.map((card) => (
        <div className="col-6 col-md-4 col-xl-2" key={card.label}>
          <div className="card card-sm">
            <div className="card-body">
              <div className="subheader">{card.label}</div>
              <div className={`h2 mb-0 ${card.color ?? ''}`}>{isLoading ? '…' : card.value}</div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
