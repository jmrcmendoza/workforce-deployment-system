import type { ComponentPropsWithRef } from "react";
import { ChevronDown } from "lucide-react";

export function Select({ className, ...props }: ComponentPropsWithRef<"select">) {
  return (
    <span className={className ? `select-field ${className}` : "select-field"}>
      <select {...props} />
      <ChevronDown className="select-chevron" aria-hidden="true" size={16} />
    </span>
  );
}
