export const STATUSES = ['Available', 'Charging', 'Offline', 'Faulted'] as const;
export type StationStatus = (typeof STATUSES)[number];

export interface Station {
  id: string;
  name: string;
  city: string;
  operator: string;
  status: StationStatus;
  power_kw: number;
  connectors: number;
  energy_today_kwh: number;
  last_seen: string;
}

export interface ConnectorDetail {
  connector_id: string;
  type: string;
  max_kw: number;
  firmware: string;
}

export interface TelemetryReading {
  timestamp: string;
  power_kw: number;
  voltage: number;
  current_a: number;
  temperature_c: number;
  session_id: string;
}

export interface DetailedStation extends Station {
  connector_details: ConnectorDetail[];
  telemetry: TelemetryReading[];
}

export interface Stats {
  total_stations: number;
  by_status: Record<StationStatus, number>;
  online_percent: number;
  energy_today_kwh: number;
  generated_at: string;
}

export interface ListResponse<T> {
  total: number;
  items: T[];
}

export interface PageResponse<T> extends ListResponse<T> {
  page: number;
  page_size: number;
}
