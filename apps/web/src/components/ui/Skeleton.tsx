import type { ReactNode } from "react";

export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={"skeleton " + className} aria-hidden="true" />;
}

export function LoadingSkeleton({ label, children }: { label: string; children: ReactNode }) {
  return <>
    <p className="sr-only" role="status">{label}</p>
    <div aria-hidden="true">{children}</div>
  </>;
}

const placeholderRows = [0, 1, 2];

export function TableSkeleton({ columns, mobileCards = false }: {
  columns: readonly string[];
  mobileCards?: boolean;
}) {
  return <div aria-hidden="true">
    <div className={mobileCards ? "card deployment-table" : undefined}>
      <table className={mobileCards ? "skeleton-table" : "skeleton-table responsive-records"}>
        <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{placeholderRows.map(index => <tr key={index}>
          {columns.map((column, cell) => <td key={column} data-label={column}>
            <Skeleton className={cell === 0 ? "skeleton-name" : "skeleton-value"} />
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {mobileCards && <div className="deployment-records">
      {placeholderRows.map(index => <div className="card deployment-record skeleton-record" key={index}>
        <div className="record-heading"><Skeleton className="skeleton-name" /><Skeleton className="skeleton-value" /></div>
        <Skeleton className="skeleton-name" />
        <Skeleton className="skeleton-value" />
      </div>)}
    </div>}
  </div>;
}

export function RecordSkeleton({ label, fields, editing = false }: {
  label: string;
  fields: number;
  editing?: boolean;
}) {
  return <LoadingSkeleton label={label}>
    <div className="title-row"><Skeleton className="skeleton-title" /></div>
    <div className="card form">
      <div className="grid">
        {Array.from({ length: fields }, (_, index) => <div className="skeleton-field" key={index}>
          <Skeleton className="skeleton-value" />
          <Skeleton className={editing ? "skeleton-control" : "skeleton-name"} />
        </div>)}
      </div>
    </div>
  </LoadingSkeleton>;
}
