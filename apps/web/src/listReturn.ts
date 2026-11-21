import { useEffect } from "react";
import { filterParams, parseFilters, type FilterRules } from "./listFilters";

const prefix = "wdms:list:";
function storageKey(account: string, path: string) {
  return prefix + account + ":" + path;
}

export function listAddress(path: string, search: string, rules: FilterRules) {
  const query = filterParams(rules, parseFilters(search, rules).values).toString();
  return query ? path + "?" + query : path;
}

export function rememberList(account: string, path: string, address: string, record: string) {
  try {
    sessionStorage.setItem(storageKey(account, path), JSON.stringify({ address, record, top: window.scrollY }));
  } catch { /* The return URL still carries the applied filters. */ }
}

export function clearListMemory(account?: string) {
  try {
    const keys = Object.keys(sessionStorage).filter(key => key.startsWith(account ? prefix + account + ":" : prefix));
    keys.forEach(key => sessionStorage.removeItem(key));
  } catch { /* Storage may be unavailable. */ }
}

export function useListReturn(account: string, path: string, address: string, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let frame: number | undefined;
    try {
      const key = storageKey(account, path);
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (!saved || saved.address !== address) return;
      sessionStorage.removeItem(key);
      frame = requestAnimationFrame(() => {
        window.scrollTo(0, Number(saved.top) || 0);
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-record-id]")).find(
          link => link.dataset.recordId === saved.record && link.getClientRects().length,
        );
        const target = row?.getClientRects().length ? row : document.querySelector<HTMLElement>("[data-results-heading]");
        target?.focus({ preventScroll: Boolean(row?.getClientRects().length) });
      });
    } catch { /* A list remains usable without scroll restoration. */ }
    return () => { if (frame !== undefined) cancelAnimationFrame(frame); };
  }, [account, path, address, ready]);
}
