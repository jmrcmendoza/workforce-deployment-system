import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "./Button";

export function FilterPanel({ count, onOpen, children }: {
  count: number;
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);

  function close() {
    if (panel.current?.matches(":popover-open")) panel.current.hidePopover();
  }

  useLayoutEffect(() => {
    if (!open) return;
    const node = panel.current!;
    const viewport = window.visualViewport;
    function resize() {
      if (viewport) {
        node.style.setProperty("--filter-panel-height", viewport.height + "px");
        node.style.setProperty("--filter-panel-top", viewport.offsetTop + "px");
      }
    }
    resize();
    heading.current?.focus({ preventScroll: true });
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    window.addEventListener("popstate", close);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      window.removeEventListener("popstate", close);
    };
  }, [open]);

  return <>
    <Button type="button" variant="secondary" popoverTarget={id} aria-controls={id} aria-expanded={open}
      onClick={event => event.currentTarget.focus()}>
      <SlidersHorizontal size={16} aria-hidden="true" /> Filters{count > 0 && <span className="filter-panel-count">{count}</span>}
    </Button>
    <div ref={panel} id={id} className="filter-panel" popover="auto" role="region" aria-labelledby={id + "-title"}
      onToggle={event => {
        const opened = event.newState === "open";
        setOpen(opened);
        if (opened) onOpen?.();
      }}>
      <header className="filter-panel-header">
        <h2 id={id + "-title"} ref={heading} tabIndex={-1}>Filters</h2>
        <button type="button" className="icon-button" popoverTarget={id} popoverTargetAction="hide" aria-label="Close filters">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {open && children(close)}
    </div>
  </>;
}
