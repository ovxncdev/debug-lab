import type { DetailedStation, ListResponse, PageResponse, Station, StationStatus, Stats } from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

export const api = {
  stats: () => request<Stats>('/api/stats'),

  stations: (q: string, page: number, pageSize = 25) =>
    request<PageResponse<Station>>(`/api/stations?${qs({ q, page, page_size: pageSize })}`),

  allStations: (q: string, limit: number) =>
    request<ListResponse<Station>>(`/api/stations/all?${qs({ q, limit })}`),

  detailedStations: (q: string) =>
    request<ListResponse<DetailedStation>>(`/api/stations/detailed?${qs({ q })}`),

  updateStatus: (id: string, status: StationStatus) =>
    request<Station>(`/api/stations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  reset: () => request<{ ok: boolean }>('/api/reset', { method: 'POST' }),
};
