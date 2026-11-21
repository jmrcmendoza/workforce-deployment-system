import { Search } from "lucide-react";
import { useState } from "react";
import { statuses, type SessionUser } from "@wdms/shared";
import { useList } from "../../api";
import { filterParams, registerRules, useFilters } from "../../listFilters";
import { listAddress, useListReturn } from "../../listReturn";
import { Button } from "./Button";
import { FilterPanel } from "./FilterPanel";
import { FilterChips, ListFeedback, type Chip } from "./ListFeedback";
import { Select } from "./Select";

export function useRegister<Row>(root: string, user: SessionUser, revision: number) {
  const filters = useFilters(registerRules);
  const params = filterParams(registerRules, filters.values);
  const address = listAddress(root, params.toString(), registerRules);
  const list = useList<Row[]>(address, revision);
  useListReturn(user.accountId, root, address, !list.updating && !list.error && list.value !== undefined);
  return { filters, list, address, suffix: address.slice(root.length) };
}

function StatusFilter({ status, apply }: { status: string; apply: (status: string) => void }) {
  const [draft, setDraft] = useState(status);
  return <form className="filter-panel-form" onSubmit={event => { event.preventDefault(); apply(draft); }}>
    <div className="filter-panel-body">
      <label>Status
        <Select value={draft} onChange={event => setDraft(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </Select>
      </label>
    </div>
    <div className="filter-panel-actions">
      <Button type="button" variant="secondary" onClick={() => setDraft("")}>Reset</Button>
      <Button type="submit">Apply filters</Button>
    </div>
  </form>;
}

export function RegisterFilters({ filters, list, label, searchLabel }: {
  filters: ReturnType<typeof useFilters>;
  list: { value?: unknown[]; updating: boolean; error?: string; retry: () => void };
  label: string;
  searchLabel: string;
}) {
  const chips: Chip[] = [];
  if (filters.values.q) chips.push({ key: "q", label: "Search · " + filters.values.q });
  if (filters.values.status) chips.push({ key: "status", label: "Status · " + filters.values.status });
  const clear = () => filters.filter({});

  return <>
    <div className="toolbar list-toolbar">
      <label className="search" aria-label={searchLabel}>
        <span className="sr-only">{searchLabel}</span><Search size={17} aria-hidden="true" />
        <input type="search" placeholder={searchLabel} value={filters.search}
          maxLength={200} onChange={event => filters.typeSearch(event.target.value)} />
      </label>
      <FilterPanel count={filters.values.status ? 1 : 0}>{close =>
        <StatusFilter status={filters.values.status ?? ""} apply={status => { filters.select("status", status); close(); }} />
      }</FilterPanel>
    </div>
    {filters.invalid && <p className="list-feedback" role="status">Some filters could not be restored from this address.</p>}
    <FilterChips chips={chips} remove={filters.remove} clear={clear} />
    <ListFeedback updating={list.updating} error={list.error} count={list.value?.length} label={label}
      filtered={Boolean(chips.length)} retry={list.retry} clear={clear} />
  </>;
}
