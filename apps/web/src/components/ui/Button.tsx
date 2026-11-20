import type { ButtonHTMLAttributes } from "react";
import { cva } from "class-variance-authority";

export const buttonClass = cva("btn", {
  variants: { variant: { primary: "btn-primary", secondary: "btn-secondary" } },
  defaultVariants: { variant: "primary" },
});
export function Button({
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
}) {
  return <button {...props} className={buttonClass({ variant })} />;
}
