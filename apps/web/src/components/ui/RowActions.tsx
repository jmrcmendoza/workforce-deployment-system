import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Ellipsis } from "lucide-react";

export function RowActions({ label, actions }: {
  label: string; actions: { label: string; select: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector("button")?.focus();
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
