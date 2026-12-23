/** What a bot is doing, which its avatar acts out. `static` holds one idle pose with no body motion, for places that should stay quiet; its flow keeps moving. */
export type MascotState =
  "idle" | "thinking" | "happy" | "celebrating" | "milestone" | "static";
