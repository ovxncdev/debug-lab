import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { ScenarioHeader } from '../components/ScenarioHeader';
import { SearchForm } from '../components/SearchForm';
import { StatsCards } from '../components/StatsCards';
import { Pager, StationTable } from '../components/StationTable';
import type { StationStatus } from '../types';

const PAGE_SIZE = 25;

export function Lab1Payload() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const stats = useQuery({ queryKey: ['lab1', 'stats'], queryFn: api.stats });
  const stations = useQuery({
    queryKey: ['lab1', 'stations', q, page],
    queryFn: () => api.stations(q, page, PAGE_SIZE),
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StationStatus }) => api.updateStatus(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lab1'] }),
  });

  const total = stations.data?.total ?? 0;
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const rows = stations.data?.items ?? [];

  return (
    <>
      <ScenarioHeader
        title="Scenario 1 · The station list is slow to load"
        symptom="Users report that the station table takes several seconds to appear, and every search feels sluggish even though only 25 rows are shown."
        steps={[
          'Open DevTools → Network, enable "Disable cache", and reload this tab.',
          'Run a search (for example "Toronto") and watch the request.',
          'Change a station status and note how long the table takes to refresh.',
        ]}
        tools="Network panel (Size, Time, Timing tab), the FastAPI interactive docs at http://127.0.0.1:8000/docs"
      />

      <StatsCards stats={stats.data} isLoading={stats.isLoading} />

      <div className="card">
        <div className="card-header gap-3">
          <h3 className="card-title">Charging stations</h3>
          {stations.isFetching && <span className="spinner-border spinner-border-sm text-secondary" />}
          <div className="ms-auto" style={{ minWidth: 360 }}>
            <SearchForm
              busy={stations.isFetching}
              onSearch={(value) => {
                setQ(value);
                setPage(1);
              }}
            />
          </div>
        </div>
        {stations.isError && <div className="alert alert-danger m-3">{String(stations.error)}</div>}
        {stations.isLoading ? (
          <div className="card-body text-center text-secondary py-5">Loading stations…</div>
        ) : (
          <StationTable
            rows={rows}
            pendingId={update.isPending ? update.variables?.id : undefined}
            onStatusChange={(id, status) => update.mutate({ id, status })}
           
          />
        )}
        <Pager page={page} pageCount={pageCount} total={total} onPage={setPage} />
      </div>
    </>
  );
}
