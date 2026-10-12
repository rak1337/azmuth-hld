import type {
  ButtonHTMLAttributes,
  ComponentPropsWithRef,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

import { Icon, type IconName } from "./icons";

/** Visual weight of a button. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

/**
 * Props for the button primitive.
 *
 * `ComponentPropsWithRef` rather than `ButtonHTMLAttributes`, so a caller can hold the element — a menu
 * trigger that has to take focus back when its menu closes needs exactly that.
 */
export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  readonly variant?: ButtonVariant;
  readonly size?: "md" | "sm";
  /** Leading icon. Kept decorative unless it is the only content. */
  readonly icon?: IconName;
  /** Trailing icon, usually a chevron. */
  readonly trailingIcon?: IconName;
  readonly children?: ReactNode;
}

/**
 * The workbench button.
 *
 * Press feedback is `scale(0.96)` with a 100ms transition on named properties only, so it stays
 * interruptible and never animates layout. Padding is asymmetric by 2px on whichever side carries an
 * icon, so the label looks centred rather than measured.
 */
export function Button({
  variant = "secondary",
  size = "md",
  icon,
  trailingIcon,
  children,
  type = "button",
  className,
  ...rest
}: ButtonProps) {
  const classes = [
    "ui-button",
    `ui-button--${variant}`,
    size === "sm" ? "ui-button--sm" : "",
    icon !== undefined ? "ui-button--icon-leading" : "",
    trailingIcon !== undefined ? "ui-button--icon-trailing" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type} className={classes} {...rest}>
      {icon === undefined ? null : <Icon name={icon} />}
      {children}
      {trailingIcon === undefined ? null : <Icon name={trailingIcon} size={14} />}
    </button>
  );
}

/** Props for an icon-only button. `label` is required: it is the accessible name and the tooltip. */
export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  readonly icon: IconName;
  readonly label: string;
  readonly iconSize?: number;
  readonly strokeWidth?: number;
  readonly tooltip?: boolean;
}

/** A square, icon-only control. Its accessible name is `label`, which also becomes the tooltip. */
export function IconButton({
  icon,
  label,
  iconSize = 16,
  strokeWidth = 1.5,
  tooltip = true,
  type = "button",
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={["ui-icon-button", className ?? ""].filter(Boolean).join(" ")}
      aria-label={label}
      data-tooltip={tooltip ? label : undefined}
      {...rest}
    >
      <Icon name={icon} size={iconSize} strokeWidth={strokeWidth} />
    </button>
  );
}

/** Props for a labelled select. */
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** A labelled native select: native keeps keyboard and screen-reader behaviour for free. */
export function Select({ label, hint, error, options, id, className, ...rest }: SelectProps) {
  const fieldId = id ?? `field-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const hintId = hint === undefined ? undefined : `${fieldId}-hint`;
  const errorId = error === undefined ? undefined : `${fieldId}-error`;
  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={fieldId}>
        {label}
      </label>
      <select
        id={fieldId}
        className={["ui-select", className ?? ""].filter(Boolean).join(" ")}
        aria-describedby={hintId ?? errorId}
        aria-invalid={error === undefined ? undefined : true}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint === undefined ? null : (
        <p className="ui-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p className="ui-field__error" id={errorId} role="alert">
          <Icon name="alert" size={12} />
          {error}
        </p>
      )}
    </div>
  );
}

/** Props for a labelled text or number input. */
export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  /** Renders the value in tabular figures, for numbers that are compared or that change. */
  readonly numeric?: boolean;
}

/** A labelled input with hint and error slots wired for assistive technology. */
export function TextField({ label, hint, error, numeric, id, className, ...rest }: TextFieldProps) {
  const fieldId = id ?? `field-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const hintId = hint === undefined ? undefined : `${fieldId}-hint`;
  const errorId = error === undefined ? undefined : `${fieldId}-error`;
  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={fieldId}>
        {label}
      </label>
      <input
        id={fieldId}
        className={["ui-input", numeric ? "ui-tabular" : "", className ?? ""].filter(Boolean).join(" ")}
        aria-describedby={hintId ?? errorId}
        aria-invalid={error === undefined ? undefined : true}
        {...rest}
      />
      {hint === undefined ? null : (
        <p className="ui-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p className="ui-field__error" id={errorId} role="alert">
          <Icon name="alert" size={12} />
          {error}
        </p>
      )}
    </div>
  );
}
