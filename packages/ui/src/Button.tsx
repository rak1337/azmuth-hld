import type { ButtonHTMLAttributes, ReactNode } from "react";

/** Props for the shared workbench button primitive. */
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
};

/**
 * Bootstrap primitive: the first shared control of the workbench.
 *
 * It owns no product behavior. Design work, further primitives and measured accessibility belong to
 * the UI-001 spike.
 */
export function Button({ children, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className="azmuth-hld-button" {...rest}>
      {children}
    </button>
  );
}
