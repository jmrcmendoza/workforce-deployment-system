import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { Employee } from "@wdms/shared";
import { useList } from "../../api";
import { LoadingSkeleton, Skeleton } from "./Skeleton";

export function EmployeePicker({ label, activeOnly, value, invalid, errorId, onSelect }: {
  label: string;
  activeOnly?: boolean;
  value?: Employee;
  invalid?: boolean;
  errorId?: string;
  onSelect: (employee?: Employee) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const search = text.trim();
  const expanded = open && Boolean(activeOnly || search);
  const waiting = search !== "" && term !== search;
  const query = new URLSearchParams();
  if (search) query.set("q", term);
  if (activeOnly) query.set("status", "Active");
  const results = useList<Employee[]>(expanded && !waiting ? "/employees?" + query : null);
  const matches = results.updating || results.error ? [] : results.value ?? [];
  const options = search ? matches.slice(0, 10) : matches;
  const activeOption = options[index];

  useEffect(() => {
    if (expanded && activeOption) {
      document.getElementById(id + "-" + index)?.scrollIntoView({ block: "nearest" });
    }
  }, [expanded, id, index, activeOption]);

  function choose(employee: Employee) {
    onSelect(employee);
    setText("");
    setIndex(-1);
    setOpen(false);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "Enter" && expanded) {
      event.preventDefault();
      if (options[index]) choose(options[index]);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!activeOnly && !search) return;
      event.preventDefault();
      setOpen(true);
      if (options.length) {
        const next = event.key === "ArrowDown" ? index + 1 : index < 0 ? options.length - 1 : index - 1;
        setIndex((next + options.length) % options.length);
      } else if (event.key === "ArrowDown") setIndex(0);
    }
  }

  return <div className="employee-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={id} className={activeOnly ? "employee-picker-label" : "sr-only"}>{label}</label>
    <div className={activeOnly ? "picker-control picker-select" : "picker-control picker-search"}>
      {!activeOnly && <Search size={17} aria-hidden="true" />}
      <input ref={input} id={id} type={activeOnly ? "text" : "search"} role="combobox" aria-expanded={expanded}
        aria-controls={expanded ? id + "-options" : undefined}
        aria-autocomplete="list" aria-activedescendant={expanded && options[index] ? id + "-" + index : undefined}
        aria-required={activeOnly || undefined} autoComplete="off" placeholder={activeOnly ? "Choose an employee" : "Find employee by name or ID"}
        aria-invalid={invalid || undefined} aria-describedby={errorId}
        value={value ? value.identifier + " · " + value.name : text} maxLength={200}
        onFocus={() => { if (text) setOpen(true); }}
        onChange={event => {
          if (value) onSelect();
          setText(event.target.value);
          setIndex(-1);
          setOpen(true);
        }}
        onKeyDown={handleKey} />
      {activeOnly && <button type="button" className="picker-toggle" tabIndex={-1}
        aria-label={expanded ? "Hide employee options" : "Show employee options"} aria-expanded={expanded}
        aria-controls={expanded ? id + "-options" : undefined} onPointerDown={event => event.preventDefault()}
        onClick={() => { input.current?.focus(); setIndex(-1); setOpen(!expanded); }}>
        <ChevronDown size={16} aria-hidden="true" />
      </button>}
    </div>
    {activeOnly && <input type="hidden" name="employeeId" value={value?.id ?? ""} />}
    {expanded && <div className="suggestions">
      <ul id={id + "-options"} role="listbox" aria-label="Employees">
        {options.map((employee, option) => <li key={employee.id} id={id + "-" + option} role="option" aria-selected={index === option}
          onPointerDown={event => event.preventDefault()} onClick={() => choose(employee)}><strong>{employee.name}</strong> <span className="code">{employee.identifier}</span></li>)}
      </ul>
      {results.error ? <div className="suggestion-status" role="alert">Employee search failed. <button type="button" onClick={results.retry}>Retry</button></div> :
        waiting || results.updating ? <LoadingSkeleton label="Searching…">
          <div className="suggestion-status skeleton-field"><Skeleton className="skeleton-name" /><Skeleton className="skeleton-name" /></div>
        </LoadingSkeleton> :
          !options.length && <p className="suggestion-status" role="status">No matching employees</p>}
    </div>}
  </div>;
}
