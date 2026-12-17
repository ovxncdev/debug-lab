import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { Lab1Payload } from './labs/Lab1Payload';
import { Lab2Rendering } from './labs/Lab2Rendering';
import { Lab3StaleStats } from './labs/Lab3StaleStats';

const LABS = [
  { id: 'lab1', label: '1 · Slow station list', Component: Lab1Payload },
  { id: 'lab2', label: '2 · Laggy search', Component: Lab2Rendering },
  { id: 'lab3', label: '3 · Stats out of sync', Component: Lab3StaleStats },
] as const;

type LabId = (typeof LABS)[number]['id'];

export function App() {
  const [active, setActive] = useState<LabId>('lab1');
  const queryClient = useQueryClient();
  const reset = useMutation({
    mutationFn: api.reset,
    onSuccess: () => queryClient.resetQueries(),
  });

  const Lab = LABS.find((l) => l.id === active)!.Component;

  return (
    <div className="page">
      <header className="navbar navbar-expand-md d-print-none">
        <div className="container-xl">
          <span className="navbar-brand fw-bold">⚡ DebugLab</span>
          <ul className="nav nav-pills ms-md-4">
            {LABS.map((lab) => (
              <li className="nav-item" key={lab.id}>
                <button
                  type="button"
                  className={`nav-link ${active === lab.id ? 'active' : ''}`}
                  onClick={() => setActive(lab.id)}
                >
                  {lab.label}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm ms-auto"
            onClick={() => reset.mutate()}
            disabled={reset.isPending}
          >
            {reset.isPending ? 'Resetting…' : 'Reset data'}
          </button>
        </div>
      </header>
      <div className="page-wrapper">
        <div className="page-body">
          <div className="container-xl">
            <Lab key={active} />
          </div>
        </div>
      </div>
    </div>
  );
}
