import type { ReactNode } from "react";
import { Button } from "./Button";

export type Chip = { key: string; label: string };

export function FilterChips({ chips, remove, clear }: {
  chips: Chip[]; remove: (key: string) => void; clear: () => void;
}) {
  if (!chips.length) return null;
  return <div className="filter-chips" aria-label="Applied filters">
    {chips.map(({ key, label }) => (
      <button key={key} type="button" onClick={() => remove(key)} aria-label={"Remove filter " + label}>{label} <span aria-hidden="true">×</span></button>
    ))}
    <button type="button" className="clear-filters" onClick={clear}>Clear all</button>
  </div>;
}

export function ListFeedback({ updating, error, count, label, filtered, retry, clear, empty }: {
  updating: boolean;
  error?: string;
  count?: number;
  label: string;
  filtered?: boolean;
  retry: () => void;
  clear?: () => void;
  empty?: ReactNode;
}) {
  const many = label + "s";
  return <>
    {error && <div className="list-feedback" role="alert">
      <p>{error}{count !== undefined && " Showing previous results."}</p>
      <Button type="button" variant="secondary" onClick={retry}>Retry</Button>
    </div>}
    <div className="list-count" role="status" aria-atomic="true">
      {updating ? (count === undefined ? "Loading " + many + "…" : "Updating results…") :
        !error && count !== undefined ? count + (filtered ? " matching " : " ") + (count === 1 ? label : many) : null}
    </div>
    {!updating && !error && count === 0 && (
      <div className="state list-empty">
        <h2>{filtered ? "No matching " + many : empty ?? "No " + many + " yet"}</h2>
        {filtered && clear && <Button type="button" variant="secondary" onClick={clear}>Clear filters</Button>}
      </div>
    )}
  </>;
}
