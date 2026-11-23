import { useEffect, useRef, useState } from "react";
import { deploymentStatuses, receivableDueWindows, receivableStatuses, reminderKinds, statuses } from "@wdms/shared";
import { dateOnly } from "./officeDates.ts";
import { workspaceNavigationEvent } from "./workspaceNavigation.ts";

type Rule = (value: string) => boolean;
export type FilterRules = Readonly<Record<string, Rule>>;
export type Filters = Record<string, string>;

const query = (value: string) => value.length <= 200;
const uuid = (value: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
const oneOf = (values: readonly string[]) => (value: string) => values.includes(value);
export const registerRules = { q: query, status: oneOf(statuses) };
export const deploymentRules = {
  employeeId: uuid, partnerId: uuid, status: oneOf(deploymentStatuses),
  from: dateOnly, to: dateOnly,
};
export const reminderRules = { kind: oneOf(reminderKinds), q: query, partnerId: uuid };
export const receivableRules = {
  partnerId: uuid, status: oneOf(receivableStatuses), dueWindow: oneOf(receivableDueWindows),
  dueFrom: dateOnly, dueTo: dateOnly, page: (value: string) => /^[1-9]\d{0,7}$/.test(value),
};

export function parseFilters(search: string, rules: FilterRules) {
  const params = new URLSearchParams(search);
  const values: Filters = {};
  let invalid = false;
  for (const [key, validate] of Object.entries(rules)) {
    const value = params.get(key)?.trim();
    if (params.getAll(key).length > 1) invalid = true;
    if (!value) continue;
    if (validate(value)) values[key] = key === "employeeId" || key === "partnerId" ? value.toLowerCase() : value;
    else invalid = true;
  }
  if (values.from && values.to && values.from > values.to) {
    delete values.from;
    delete values.to;
    invalid = true;
  }
  return { values, invalid };
}

export function filterParams(rules: FilterRules, values: Filters) {
  const params = new URLSearchParams();
  for (const key of Object.keys(rules)) {
    if (values[key]) params.set(key, values[key]);
  }
  return params;
}

export function useFilters(rules: FilterRules) {
  const [applied, setApplied] = useState(() => parseFilters(location.search, rules));
  const [search, setSearch] = useState(applied.values.q ?? "");
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function read() {
    return parseFilters(location.search, rules);
  }

  useEffect(() => {
    function restore() {
      clearTimeout(pending.current);
      const next = parseFilters(location.search, rules);
      setApplied(next);
      setSearch(next.values.q ?? "");
    }
    window.addEventListener("popstate", restore);
    window.addEventListener(workspaceNavigationEvent, restore);
    return () => {
      clearTimeout(pending.current);
      window.removeEventListener("popstate", restore);
      window.removeEventListener(workspaceNavigationEvent, restore);
    };
  }, [rules]);

  function commit(values: Filters, mode: "push" | "replace" = "push") {
    const current = read();
    const query = filterParams(rules, values).toString();
    const changed = query !== filterParams(rules, current.values).toString();
    const url = new URL(location.href);
    for (const key of Object.keys(rules)) url.searchParams.delete(key);
    for (const [key, value] of new URLSearchParams(query)) url.searchParams.set(key, value);
    if (url.href !== location.href) {
      if (mode === "push" && changed) history.pushState(null, "", url);
      else history.replaceState(history.state, "", url);
    }
    if (changed || current.invalid) setApplied({ values: Object.fromEntries(new URLSearchParams(query)), invalid: false });
  }

  function filter(next: Filters) {
    clearTimeout(pending.current);
    commit(next);
    setSearch(next.q ?? "");
  }

  function typeSearch(value: string) {
    setSearch(value);
    clearTimeout(pending.current);
    pending.current = setTimeout(() => commit({ ...read().values, q: value.trim() }, "replace"), 250);
  }

  function select(key: string, value: string) {
    filter({ ...read().values, ...(Object.hasOwn(rules, "q") && { q: search.trim() }), [key]: value });
  }

  function remove(key: string) {
    filter({ ...read().values, [key]: "" });
  }

  return { values: applied.values, invalid: applied.invalid, search, filter, typeSearch, select, remove };
}
