import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { ScenarioHeader } from '../components/ScenarioHeader';
import { SearchForm } from '../components/SearchForm';
import { StatsCards } from '../components/StatsCards';
import { Pager, StationTable } from '../components/StationTable';
import type { StationStatus } from '../types';

const PAGE_SIZE = 25;

export function Lab3StaleStats() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const stats = useQuery({
    queryKey: ['lab3', 'stats'],
    queryFn: api.stats,
    staleTime: Infinity,
  });

  const stations = useQuery({
    queryKey: ['lab3', 'stations', q, page],
    queryFn: () => api.stations(q, page, PAGE_SIZE),
    placeholderData: keepPreviousData,
  });

  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: StationStatus }) => api.updateStatus(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lab3'] }),
  });

  const total = stations.data?.total ?? 0;

  return (
    <>
      <ScenarioHeader
        title="Scenario 3 · Dashboard numbers don't match the table"
        symptom="After an operator changes a station's status, the table shows the new status but the statistics cards keep showing the old counts."
        steps={[
          'Note the Available and Offline / Faulted counts.',
          'Change an Available station to Faulted. The row updates.',
          'Compare the statistics cards with the backend: open http://127.0.0.1:8000/api/stats in another tab.',
          'Switch to another scenario tab and back. Then reload the page.',
        ]}
        tools="Network panel (which requests fire after the update?), TanStack Query cache state"
      />

      <StatsCards stats={stats.data} isLoading={stats.isLoading} />

      <div className="card">
        <div className="card-header gap-3">
          <h3 className="card-title">Charging stations</h3>
          {stations.isFetching && <span className="spinner-border spinner-border-sm text-secondary" />}
          <div className="ms-auto" style={{ minWidth: 360 }}>
            <SearchForm
              onSearch={(value) => {
                setQ(value);
                setPage(1);
              }}
            />
          </div>
        </div>
        {stations.isError && <div className="alert alert-danger m-3">{String(stations.error)}</div>}
        <StationTable
          rows={stations.data?.items ?? []}
          pendingId={update.isPending ? update.variables?.id : undefined}
          onStatusChange={(id, status) => update.mutate({ id, status })}
        />
        <Pager page={page} pageCount={Math.ceil(total / PAGE_SIZE)} total={total} onPage={setPage} />
      </div>
    </>
  );
}
