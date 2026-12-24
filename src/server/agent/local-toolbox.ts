import "server-only";
import { tool, type ToolSet } from "ai";
import { z } from "zod";

const groups = [
  "memory",
  "routine",
  "apps",
  "mail",
  "computer",
  "specialist",
  "writing",
  "identity",
] as const;
type Group = (typeof groups)[number];
const groupSchema = z.enum(groups);
const routes: ReadonlyArray<[Group, RegExp]> = [
  [
    "memory",
    /\b(remember|recall|forget|memor(?:y|ies)|my preferences?|what do you know about me)\b/i,
  ],
  [
    "routine",
    /\b(remind(?:er|ers|ing)?|routine(?:s)?|schedule(?:d|s)?|automation(?:s)?|trigger(?:s)?|every (?:day|week|month|morning|friday))\b/i,
  ],
  ["apps", /\b(gmail|calendar|connected app|app approval|email labels?)\b/i],
  ["mail", /\b(agentmail|inbox|mail|email|e-mail)\b/i],
  ["computer", /\b(file(?:s)?|computer|workspace|checksum|sha256)\b/i],
  ["specialist", /\b(specialist|second opinion|extra assistant|delegate)\b/i],
  ["writing", /\b(draft|revise|proofread|rewrite|edit this|writing)\b/i],
  [
    "identity",
    /\b(change your name|rename yourself|change your look|personality|your appearance)\b/i,
  ],
];

/** Discovery changes only the model's per-turn visible schemas, never authority. */
export function localToolbox(
  tools: ToolSet,
  memoryNames: readonly string[],
  ownerText: string,
): { tools: ToolSet; active: () => string[] } {
  // An explicit no-tools request is stronger than any heuristic or discovery.
  if (
    /(?:^|[.!?;,]\s*)(?:please\s+)?(?:no tools(?: needed| necessary)?|do not use (?:any )?tools|without (?:any )?tools)\s*[.!?]?\s*$/i.test(
      ownerText,
    )
  )
    return { tools: {} as ToolSet, active: () => [] as string[] };
  const available = Object.keys(tools);
  const memory = new Set(memoryNames);
  const names = new Map<Group, string[]>(groups.map((group) => [group, []]));
  for (const name of available) {
    const group: Group | undefined =
      name === "update_soul"
        ? "identity"
        : name === "review_draft"
          ? "writing"
          : name.startsWith("app_")
            ? "apps"
            : name.startsWith("mail_")
              ? "mail"
              : name.startsWith("computer_")
                ? "computer"
                : name === "ask_specialist" || name === "list_specialists"
                  ? "specialist"
                  : /(?:^|_)(?:routine|routines|trigger|triggers)$/.test(
                        name,
                      ) || name === "deliver_output"
                    ? "routine"
                    : memory.has(name)
                      ? "memory"
                      : undefined;
    // Keep an existing unfamiliar permitted tool visible rather than silently losing it.
    if (group) names.get(group)!.push(name);
  }
  const assigned = new Set([...names.values()].flat());
  const always = available.filter((name) => !assigned.has(name));
  const selected = new Set<Group>(
    routes
      .filter(([, pattern]) => pattern.test(ownerText))
      .map(([group]) => group),
  );
  // An explicitly requested routine list needs only its read schema, not
  // the much larger create/update/delete schemas; discovery can open the group.
  const readOnlyRoutine =
    /\b(list|show|view|what are|check)\b.{0,25}\broutines?\b/i.test(
      ownerText,
    ) &&
    !/\b(create|update|delete|change|disable|enable|reschedule)\b/i.test(
      ownerText.replace(
        /(?:do not|don’t|don't) (?:create or change|create|change|delete|update)(?: anything)?/gi,
        "",
      ),
    );
  const narrowRoutine = readOnlyRoutine && selected.has("routine");
  if (narrowRoutine) selected.delete("routine");
  const directReads =
    narrowRoutine && available.includes("list_routines")
      ? ["list_routines"]
      : [];
  const discoveryName = "local_toolbox";
  if (discoveryName in tools) throw new Error("Toolbox name already used");
  const discover = tool({
    description:
      "Open a capability group for this turn when a task requires tools not shown. Groups: memory (remember/recall), routine (reminders/automation), apps (Gmail/Calendar), mail (dedicated inbox), computer (files), specialist (second opinion), writing (draft review), identity (name/look). For plain conversation, just answer. Opening a group executes nothing and grants no permission.",
    inputSchema: z.strictObject({ group: groupSchema }),
    execute: async ({ group }) => {
      const found = names.get(group) ?? [];
      if (!found.length)
        return {
          state: "unavailable",
          message:
            "This optional capability is not configured or allowed for this turn. Explain the limitation or direct the owner to setup.",
        };
      selected.add(group);
      return { state: "available", group, tools: found };
    },
  });
  return {
    tools: { ...tools, [discoveryName]: discover },
    active: () => [
      discoveryName,
      ...always,
      ...directReads.filter((name) => !selected.has("routine")),
      ...[...selected].flatMap((group) => names.get(group) ?? []),
    ],
  };
}
