import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Ellipsis } from "lucide-react";

export function RowActions({ label, actions }: {
  label: string; actions: { label: string; select: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const anchor = trigger.current;
    const panel = menu.current;
    const viewport = window.visualViewport;
    const gap = 4;

    function place() {
      const rect = anchor.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const height = viewport?.height ?? window.innerHeight;
      const width = viewport?.width ?? window.innerWidth;
      if (rect.bottom <= top || rect.top >= top + height || rect.right <= left || rect.left >= left + width) {
        setOpen(false);
        return;
      }
      const above = Math.max(0, rect.top - top - 2 * gap);
      const below = Math.max(0, top + height - rect.bottom - 2 * gap);
      panel.style.maxWidth = `${Math.max(0, width - 2 * gap)}px`;
      const fitsBelow = below >= panel.scrollHeight || below >= above;
      panel.style.maxHeight = `${fitsBelow ? below : above}px`;
      const x = Math.max(left + gap, Math.min(rect.right, left + width - gap) - panel.offsetWidth);
      const y = fitsBelow ? rect.bottom + gap : rect.top - panel.offsetHeight - gap;
      panel.style.left = `${x}px`;
      panel.style.top = `${Math.max(top + gap, y)}px`;
    }

    place();
    panel.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(menu.current?.querySelectorAll("button") ?? []);
    const current = items.findIndex(item => item === document.activeElement);
    const step = event.key === "ArrowUp" ? -1 : 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + step + items.length) % items.length;
    items[next]?.focus();
  }

  if (!actions.length) return null;
  return <div className="row-actions" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} className="icon-button" type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)}
      onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); } }}>
      <Ellipsis size={18} aria-hidden="true" />
    </button>
    {open && <div ref={menu} className="row-menu" role="menu" aria-label={label} onKeyDown={move}>
      {actions.map(action => <button key={action.label} role="menuitem" tabIndex={-1} type="button"
        onClick={() => { close(); action.select(); }}>{action.label}</button>)}
    </div>}
  </div>;
}
