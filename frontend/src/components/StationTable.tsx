import type { ReactNode } from 'react';
import type { Station, StationStatus } from '../types';
import { StatusBadge, StatusSelect } from './StatusControls';

interface Props<T extends Station> {
  rows: T[];
  pendingId?: string;
  onStatusChange: (id: string, status: StationStatus) => void;
  extraHeader?: string;
  renderExtra?: (row: T) => ReactNode;
}

export function StationTable<T extends Station>({
  rows,
  pendingId,
  onStatusChange,
  extraHeader,
  renderExtra,
}: Props<T>) {
  return (
    <div className="table-responsive">
      <table className="table table-vcenter card-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            <th>City</th>
            <th>Operator</th>
            <th className="text-end">Power (kW)</th>
            {extraHeader && <th className="text-end">{extraHeader}</th>}
            <th>Status</th>
            <th>Update</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="text-center text-secondary py-4">
                No stations found.
              </td>
            </tr>
          )}
          {rows.map((s) => (
            <tr key={s.id}>
              <td className="text-secondary">{s.id}</td>
              <td>{s.name}</td>
              <td>{s.city}</td>
              <td>{s.operator}</td>
              <td className="text-end">{s.power_kw}</td>
              {renderExtra && <td className="text-end">{renderExtra(s)}</td>}
              <td>
                <StatusBadge status={s.status} />
              </td>
              <td>
                <StatusSelect
                  value={s.status}
                  disabled={pendingId === s.id}
                  onChange={(status) => onStatusChange(s.id, status)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface PagerProps {
  page: number;
  pageCount: number;
  total: number;
  onPage: (page: number) => void;
}

export function Pager({ page, pageCount, total, onPage }: PagerProps) {
  return (
    <div className="card-footer d-flex align-items-center">
      <span className="text-secondary">
        {total.toLocaleString()} stations · page {page} of {Math.max(pageCount, 1)}
      </span>
      <div className="ms-auto btn-group">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Prev
        </button>
        <button className="btn btn-sm" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
