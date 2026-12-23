"use client";

import {
  Field as BaseField,
  FieldError as BaseFieldError,
  FieldLabel as BaseFieldLabel,
} from "@ui-sdk/react/field";
import { cx } from "../lib/cx";

type Plain<Props> = Omit<Props, "className" | "children" | "style"> & {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
};

export interface FieldProps extends Plain<
  React.ComponentProps<typeof BaseField>
> {
  /**
   * Ignored. The browser's validation shows once the form tries to submit,
   * then updates as the value changes; for anything else, decide in your code
   * and set `invalid`.
   */
  validationMode?: "onSubmit" | "onBlur" | "onChange";
  /** Ignored. Validate in your own code and set `invalid`. */
  validate?: (value: unknown, formValues: Record<string, unknown>) => unknown;
  /** Ignored; see `validate`. */
  validationDebounceTime?: number;
}

/**
 * Gives a form control its label and error message, and wires
 * them to the control for assistive technology.
 */
export function Field({
  className,
  validationMode: _validationMode,
  validate: _validate,
  validationDebounceTime: _validationDebounceTime,
  ...props
}: FieldProps) {
  return (
    <BaseField
      className={cx(
        "group/field flex min-w-0 flex-col items-stretch gap-1.5",
        className,
      )}
      {...props}
    />
  );
}

export interface FieldLabelProps extends Plain<
  React.ComponentProps<typeof BaseFieldLabel>
> {
  /** Marks the field as optional with a quiet hint after the label. */
  optional?: boolean;
}

/** The control's name. Clicking it focuses the control. */
export function FieldLabel({
  optional = false,
  className,
  children,
  ...props
}: FieldLabelProps) {
  return (
    <BaseFieldLabel
      className={cx(
        "inline-flex w-fit items-baseline gap-1.5 text-label text-ink select-none data-disabled:text-ink-disabled",
        className,
      )}
      {...props}
    >
      {children}
      {optional ? (
        <span className="text-caption text-ink-tertiary group-data-disabled/field:text-ink-disabled">
          Optional
        </span>
      ) : null}
    </BaseFieldLabel>
  );
}

export type FieldErrorProps = Plain<
  React.ComponentProps<typeof BaseFieldError>
>;

/**
 * The validation message. Shows when the control fails the browser's
 * validation, once its form has tried to submit; pass `match` to show it
 * whenever it is rendered, for errors that come from the server.
 */
export function FieldError({ className, ...props }: FieldErrorProps) {
  return (
    <BaseFieldError
      className={cx(
        "text-caption text-pretty text-critical-ink transition-opacity duration-100 ease-snap data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}
