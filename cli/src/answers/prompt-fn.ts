type PromptOption<Value extends string> = {
  value: Value;
  label: string;
  /** Shown dimmed beside the label. */
  hint?: string;
  /** Shown but not changeable. */
  disabled?: boolean;
};

/** The injectable wrapper over @clack/prompts, so tests answer without a terminal. */
export type PromptFn = {
  text(question: {
    message: string;
    placeholder?: string;
    validate?: (value: string) => string | undefined;
  }): Promise<string>;
  /** Like `text`, but the typed value is masked on screen. */
  password(question: {
    message: string;
    validate?: (value: string) => string | undefined;
  }): Promise<string>;
  select<Value extends string>(question: {
    message: string;
    options: PromptOption<Value>[];
  }): Promise<Value>;
  multiselect<Value extends string>(question: {
    message: string;
    options: PromptOption<Value>[];
    /** Ticked when the question opens. */
    initialValues?: Value[];
  }): Promise<Value[]>;
};
