import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { ScenarioHeader } from '../components/ScenarioHeader';
import { StatsCards } from '../components/StatsCards';
import { StatusBadge, StatusSelect } from '../components/StatusControls';
import type { Station, StationStatus } from '../types';

// Hard cap so the exercise stays bounded. The backend enforces the same limit.
const ROW_LIMITS = [250, 500, 1000] as const;

function reliabilityScore(station: Station): number {
  let acc = 0;
  for (let i = 0; i < 25_000; i++) {
    acc += Math.sqrt(i * station.power_kw) % (station.connectors + 1);
  }
  return Math.round(acc % 100);
}

// Ticks every second in isolation: only this <span> re-renders, not the table.
function LoadedAgo({ updatedAt }: { updatedAt: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!updatedAt) return <span className="text-secondary small">Loading…</span>;
  return (
    <span className="text-secondary small">Loaded {Math.max(0, Math.round((now - updatedAt) / 1000))}s ago</span>
  );
}

interface RowProps {
  station: Station;
  score: number;
  pending: boolean;
  onStatusChange: (id: string, status: StationStatus) => void;
}

// Memoized row: re-renders only when its own station, score, pending flag or
// callback identity changes. All props are primitives or stable references.
const StationRow = memo(function StationRow({ station, score, pending, onStatusChange }: RowProps) {
  return (
    <tr>
      <td className="text-secondary">{station.id}</td>
      <td>{station.name}</td>
      <td>{station.city}</td>
      <td>{station.operator}</td>
      <td className="text-end">{station.power_kw}</td>
      <td className="text-end">{score}</td>
      <td>
        <StatusBadge status={station.status} />
      </td>
      <td>
        <StatusSelect
          value={station.status}
          disabled={pending}
          onChange={(status) => onStatusChange(station.id, status)}
        />
      </td>
    </tr>
  );
});

export function Lab2Rendering() {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState<number>(500);
  const [search, setSearch] = useState('');

  const stats = useQuery({ queryKey: ['lab2', 'stats'], queryFn: api.stats });
  const stations = useQuery({
    queryKey: ['lab2', 'stations', limit],
    queryFn: () => api.allStations('', limit),
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StationStatus }) => api.updateStatus(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lab2'] }),
  });

  // `mutate` is referentially stable in TanStack Query v5, so this callback
  // keeps the same identity across renders and doesn't defeat React.memo.
  const { mutate } = update;
  const handleStatusChange = useCallback(
    (id: string, status: StationStatus) => mutate({ id, status }),
    [mutate],
  );

  // Expensive scores are computed once per data load, not on every keystroke.
  const scored = useMemo(
    () => (stations.data?.items ?? []).map((station) => ({ station, score: reliabilityScore(station) })),
    [stations.data],
  );

  // Filtering is cheap, but memoizing it keeps the rows array stable between
  // renders that don't change the data or the search text.
  const needle = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      needle
        ? scored.filter(
            ({ station: s }) =>
              s.id.toLowerCase().includes(needle) ||
              s.name.toLowerCase().includes(needle) ||
              s.city.toLowerCase().includes(needle) ||
              s.operator.toLowerCase().includes(needle),
          )
        : scored,
    [scored, needle],
  );

  const pendingId = update.isPending ? update.variables?.id : undefined;

  return (
    <>
      <ScenarioHeader
        title="Scenario 2 · Search feels laggy"
        symptom="The API answers quickly, yet typing in the search box stutters and the page feels heavy, especially with more rows loaded."
        steps={[
          'Check the Network panel first: confirm the stations request is fast and small.',
          'Open React DevTools → Profiler, start recording, type "toronto" in the search box, then stop.',
          'Record again for ~5 seconds without touching anything.',
          'Repeat with 250, 500 and 1000 rows and compare commit durations.',
        ]}
        tools="React DevTools Profiler (enable “Highlight updates” and “Record why each component rendered”), Performance panel"
      />

      <StatsCards stats={stats.data} isLoading={stats.isLoading} />

      <div className="card">
        <div className="card-header gap-3 flex-wrap">
          <h3 className="card-title">Charging stations</h3>
          <LoadedAgo updatedAt={stations.dataUpdatedAt} />
          <div className="ms-auto d-flex gap-2">
            <select
              className="form-select"
              style={{ width: 140 }}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              {ROW_LIMITS.map((n) => (
                <option key={n} value={n}>
                  {n} rows
                </option>
              ))}
            </select>
            <input
              className="form-control"
              style={{ width: 300 }}
              placeholder="Filter by ID, name, city or operator"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {stations.isError && <div className="alert alert-danger m-3">{String(stations.error)}</div>}
        <div className="table-responsive">
          <table className="table table-vcenter card-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>City</th>
                <th>Operator</th>
                <th className="text-end">Power (kW)</th>
                <th className="text-end">Reliability</th>
                <th>Status</th>
                <th>Update</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ station, score }) => (
                <StationRow
                  key={station.id}
                  station={station}
                  score={score}
                  pending={pendingId === station.id}
                  onStatusChange={handleStatusChange}
                />
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-footer text-secondary">
          Showing {rows.length.toLocaleString()} of {(stations.data?.total ?? 0).toLocaleString()} loaded stations
        </div>
      </div>
    </>
  );
}