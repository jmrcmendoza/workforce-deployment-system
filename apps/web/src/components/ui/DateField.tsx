import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, addMonths, calendarWeeks, formatDay, formatMonth, limitDay, officeDay, parseDateInput, weekIndex } from "../../officeDates";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayOffsets: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export function DateField({
  name, label, value, onChange, required, min = "0001-01-01", max = "9999-12-31", errorId,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  errorId?: string;
}) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const activeButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement>(null);
  const focusDay = useRef(false);
  const [active, setActive] = useState<string>();
  const open = active !== undefined;
  const today = officeDay();
  const selected = parseDateInput(value);
  const available = (day: string) => day >= min && day <= max;

  useLayoutEffect(() => {
    if (!open || !panel.current || !control.current) return;
    const popup = panel.current;
    const anchor = control.current;
    const viewport = window.visualViewport;
    const gap = 6;
    let positionFrame = 0;

    function place() {
      const rect = anchor.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const right = left + viewportWidth;
      const below = bottom - rect.bottom - 2 * gap;
      const above = rect.top - top - 2 * gap;
      popup.style.maxWidth = Math.max(0, viewportWidth - 2 * gap) + "px";
      const height = popup.scrollHeight + 2;
      const width = popup.offsetWidth;
      const availableHeight = Math.max(0, bottom - top - 2 * gap);
      const popupHeight = Math.min(height, availableHeight);
      const popupTop = below >= popupHeight ? rect.bottom + gap
        : above >= popupHeight ? rect.top - gap - popupHeight
        : top + (bottom - top - popupHeight) / 2;
      popup.style.maxHeight = availableHeight + "px";
      popup.style.left = Math.max(left + gap, Math.min(rect.left, right - width - gap)) + "px";
      popup.style.top = popupTop + "px";
    }

    function schedulePosition() {
      cancelAnimationFrame(positionFrame);
      positionFrame = requestAnimationFrame(place);
    }

    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !field.current?.contains(event.target)) setActive(undefined);
    }

    popup.showPopover?.();
    place();
    document.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("resize", schedulePosition);
    window.addEventListener("scroll", schedulePosition, true);
    viewport?.addEventListener("resize", schedulePosition);
    viewport?.addEventListener("scroll", schedulePosition);
    return () => {
      cancelAnimationFrame(positionFrame);
      if (popup.hidePopover && popup.matches(":popover-open")) popup.hidePopover();
      document.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("resize", schedulePosition);
      window.removeEventListener("scroll", schedulePosition, true);
      viewport?.removeEventListener("resize", schedulePosition);
      viewport?.removeEventListener("scroll", schedulePosition);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && focusDay.current) {
      focusDay.current = false;
      activeButton.current?.focus({ preventScroll: true });
      activeButton.current?.scrollIntoView({ block: "nearest" });
    }
  }, [active, open]);

  function show(trigger: HTMLElement) {
    opener.current = trigger;
    focusDay.current = true;
    setActive(limitDay(selected ?? today, min, max));
  }

  function close() {
    setActive(undefined);
    opener.current?.focus({ preventScroll: true });
  }

  function choose(day?: string) {
    onChange(day ? formatDay(day) : "");
    close();
  }

  function move(day: string) {
    const next = limitDay(day, min, max);
    if (next === active) return;
    focusDay.current = true;
    setActive(next);
  }

  function gridKeys(event: KeyboardEvent<HTMLTableElement>) {
    if (!active) return;
    const offset = dayOffsets[event.key];
    let next: string;
    if (offset !== undefined) next = addDays(active, offset);
    else if (event.key === "Home") next = addDays(active, -weekIndex(active));
    else if (event.key === "End") next = addDays(active, 6 - weekIndex(active));
    else if (event.key === "PageUp" || event.key === "PageDown") {
      next = addMonths(active, (event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1));
    } else return;
    event.preventDefault();
    move(next);
  }

  const month = active?.slice(0, 7);
  const canGoBack = month !== min.slice(0, 7);
  const canGoForward = month !== max.slice(0, 7);
  return (
    <div ref={field} className="date-field" onBlur={event => {
      // A click inside the calendar can blur the current control without focusing another one.
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setActive(undefined);
    }} onKeyDown={event => {
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }}>
      <label htmlFor={id}>{label}</label>
      <div ref={control} className="date-field-control">
        <input id={id} name={name} value={value} required={required} placeholder="DD MMM YYYY" autoComplete="off" spellCheck={false}
          maxLength={16} aria-invalid={Boolean(errorId) || undefined}
          aria-describedby={errorId ? id + "-hint " + errorId : id + "-hint"}
          onChange={event => { setActive(undefined); onChange(event.target.value); }}
          onBlur={() => { if (selected && value !== formatDay(selected)) onChange(formatDay(selected)); }}
          onKeyDown={event => {
            if (event.altKey && event.key === "ArrowDown" && !open) {
              event.preventDefault();
              show(event.currentTarget);
            }
          }} />
        <button type="button" className="date-field-toggle" aria-label={"Open calendar for " + label}
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id + "-calendar" : undefined}
          onClick={event => { if (open) close(); else show(event.currentTarget); }}>
          <CalendarDays size={17} aria-hidden="true" />
        </button>
      </div>
      <span id={id + "-hint"} className="sr-only">Enter a date as DD MMM YYYY or YYYY-MM-DD, or press Alt and Down Arrow to open the calendar.</span>
      {active && <div ref={panel} id={id + "-calendar"} className="calendar-popover"
        popover="manual" role="dialog" aria-label={label + " calendar"} tabIndex={-1} onClick={event => {
          if (field.current?.contains(document.activeElement)) return;
          const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button:enabled") : null;
          (button ?? event.currentTarget).focus({ preventScroll: true });
        }}>
        <header className="calendar-header">
          <button type="button" aria-label="Previous month" aria-disabled={!canGoBack}
            onClick={() => { if (canGoBack) setActive(limitDay(addMonths(active, -1), min, max)); }}><ChevronLeft size={18} aria-hidden="true" /></button>
          <h3 id={id + "-month"} aria-live="polite">{formatMonth(active)}</h3>
          <button type="button" aria-label="Next month" aria-disabled={!canGoForward}
            onClick={() => { if (canGoForward) setActive(limitDay(addMonths(active, 1), min, max)); }}><ChevronRight size={18} aria-hidden="true" /></button>
        </header>
        <span id={id + "-keys"} className="sr-only">Use the arrow keys to move between dates, Page Up or Page Down to change months, and Enter to select.</span>
        <table className="calendar-grid" role="grid" aria-labelledby={id + "-month"} aria-describedby={id + "-keys"} onKeyDown={gridKeys}>
          <thead><tr>{weekdays.map(day => <th key={day} scope="col" aria-label={day}>{day.slice(0, 2)}</th>)}</tr></thead>
          <tbody>{calendarWeeks(active).map(week => <tr key={week[0]}>{week.map(day => {
            const inMonth = day.slice(0, 7) === month;
            return <td key={day} aria-selected={selected === day}>
              {inMonth && <button type="button" ref={active === day ? activeButton : undefined}
                tabIndex={active === day ? 0 : -1} disabled={!available(day)}
                aria-current={day === today ? "date" : undefined} aria-label={formatDay(day)}
                onClick={() => choose(day)}>{Number(day.slice(8))}</button>}
            </td>;
          })}</tr>)}</tbody>
        </table>
        <div className="calendar-footer">
          <button type="button" className="calendar-close" aria-label="Close calendar" onClick={close}>Close</button>
          {!required && value && <button type="button" onClick={() => choose()}>Clear</button>}
          <button type="button" disabled={!available(today)} onClick={() => choose(today)}>Today</button>
        </div>
      </div>}
    </div>
  );
}
