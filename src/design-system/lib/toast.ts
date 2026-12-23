import { toast as baseToast } from "@ui-sdk/react/toast";
import type { ReactNode } from "react";

type ToastType = "default" | "success" | "error" | "warning" | "loading";

/** Default life of a toast, in ms. The mounted `Toaster` sets it. */
const defaults = { timeout: 5000 };

/** Called by the mounted `Toaster` with its `timeout`. */
export function setDefaultToastTimeout(timeout: number) {
  defaults.timeout = timeout;
}

/** Our `timeout` in the terms UI SDK uses: `0` means it stays. */
const duration = (timeout = defaults.timeout) =>
  timeout === 0 ? Infinity : timeout;

export interface ToastOptions {
  /** A second line under the title. Keep it to one sentence. */
  description?: ReactNode;
  /** One follow-up, such as Undo or View. Clicking it also dismisses the toast. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds before the toast dismisses itself. `0` keeps it until closed. */
  timeout?: number;
  /** Reuse an id to update a toast that is already showing instead of adding one. */
  id?: string;
}

function add(type: ToastType, title: ReactNode, options: ToastOptions = {}) {
  const { action, timeout, description, id } = options;
  // An error is announced at once; everything else politely. UI SDK picks
  // that from the type.
  return baseToast({
    id,
    title,
    description,
    type,
    duration: duration(timeout),
    action: action
      ? { label: action.label, onAction: () => action.onClick() }
      : undefined,
  });
}

export interface ToastPromiseMessages<Value> {
  /** Shown with a spinner while the promise is pending. */
  loading: ReactNode;
  /** Shown when the promise resolves. A function receives the result. */
  success: ReactNode | ((value: Value) => ReactNode);
  /** Shown when the promise rejects. A function receives the error. */
  error: ReactNode | ((error: unknown) => ReactNode);
}

function isMessageFn<Arg>(
  message: ReactNode | ((arg: Arg) => ReactNode),
): message is (arg: Arg) => ReactNode {
  return typeof message === "function";
}

/**
 * Shows a toast. Callable from anywhere, including outside React, as long as
 * a `Toaster` is mounted. Returns the toast's id.
 */
export const toast = Object.assign(
  (title: ReactNode, options?: ToastOptions) => add("default", title, options),
  {
    /** Confirms that something worked. */
    success: (title: ReactNode, options?: ToastOptions) =>
      add("success", title, options),
    /** Reports that something failed. Announced at once to screen readers. */
    error: (title: ReactNode, options?: ToastOptions) =>
      add("error", title, options),
    /** Something worked, with a caveat the user should know about. */
    warning: (title: ReactNode, options?: ToastOptions) =>
      add("warning", title, options),
    /**
     * Follows a promise: a spinner while it is pending, then the success or
     * error message in the same toast. Returns the promise.
     */
    promise: <Value>(
      promise: Promise<Value>,
      messages: ToastPromiseMessages<Value>,
    ): Promise<Value> => {
      const { success, error } = messages;
      baseToast.promise(promise, {
        loading: { title: messages.loading },
        success: (value: Value) => ({
          title: isMessageFn(success) ? success(value) : success,
          duration: duration(),
        }),
        error: (reason: unknown) => ({
          title: isMessageFn(error) ? error(reason) : error,
          duration: duration(),
        }),
      });
      return promise;
    },
    /** Closes one toast by id, or every toast when called without one. */
    dismiss: (id?: string) => baseToast.dismiss(id),
  },
);
