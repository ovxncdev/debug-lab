import { useState, type FormEvent } from 'react';

interface Props {
  onSearch: (q: string) => void;
  busy?: boolean;
}

/** Search box that submits on Enter or button click (one request per search). */
export function SearchForm({ onSearch, busy }: Props) {
  const [draft, setDraft] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch(draft.trim());
  };

  return (
    <form className="d-flex gap-2" onSubmit={submit}>
      <input
        className="form-control"
        placeholder="Search by ID, name, city or operator"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button className="btn btn-primary" type="submit" disabled={busy}>
        Search
      </button>
    </form>
  );
}
