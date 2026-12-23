import type { KeyVerdict } from "../key-spec.ts";
import { checkKeyWithGet } from "./_utils/check-key-with-get.ts";

export function validateComposioKey(value: string): Promise<KeyVerdict> {
  return checkKeyWithGet({
    service: "composio",
    path: "/api/v3/toolkits?limit=1",
    headers: { "x-api-key": value },
  });
}
