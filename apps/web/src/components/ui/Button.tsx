import type { ComponentPropsWithRef } from "react";
import { cva } from "class-variance-authority";

export const buttonClass = cva("btn", {
  variants: { variant: { primary: "btn-primary", secondary: "btn-secondary" } },
  defaultVariants: { variant: "primary" },
});
export function Button({
  variant = "primary",
  ...props
}: ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary";
}) {
  return <button {...props} className={buttonClass({ variant })} />;
}
