export type KeyVerdict = { ok: true } | { ok: false; why: string };

export type KeySpec = {
  env: string;
  label: string;
  link: string;
  validate(value: string): Promise<KeyVerdict>;
};
