"use client";

import { mountAvatar } from "open-bot-avatar/dom";
import type { AvatarOptions, MountedAvatar } from "open-bot-avatar/dom";
import { soft, softWorking } from "open-bot-avatar/materials/metal";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type { MascotState } from "~/app/_components/mascot/mascot-state";
import { botShapes } from "~/app/_components/mascot/_utils/bot-shapes";
import { usePrefersReducedMotion } from "~/app/_hooks/use-prefers-reduced-motion";
import type { BotPalette, BotShape } from "~/generated/prisma/enums";
import { botPalette } from "~/styles/bot-palette";

const poses = {
  idle: { state: "idle", mood: "neutral" },
  thinking: { state: "thinking", mood: "neutral" },
  happy: { state: "idle", mood: "happy" },
  celebrating: { state: "done", mood: "happy" },
  milestone: { state: "done", mood: "happy" },
  static: { state: "idle", mood: "neutral" },
} as const satisfies Record<MascotState, Pick<AvatarOptions, "state" | "mood">>;

/** A bot's avatar wherever it stands for the bot: its shape in its color, acting out what it is doing. */
export function BotAvatar({
  palette,
  shape,
  state,
  size,
  track = true,
  working = false,
  hovered: hoveredFromOutside = false,
}: {
  palette: BotPalette;
  shape: BotShape;
  /** What the bot is doing, which the avatar acts out. */
  state: MascotState;
  /** Width and height in pixels. */
  size: number;
  /** Turn toward the pointer while it is over the avatar. */
  track?: boolean;
  /** While the bot is at work on a reply: its flow stirs faster. */
  working?: boolean;
  /** Hover tracked by a larger target around the avatar, such as a sidebar row; its own hover still counts too. */
  hovered?: boolean;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const [hovered, setHovered] = useState(false);
  const avatar = useRef<MountedAvatar | null>(null);
  const options: AvatarOptions = {
    definition: botShapes[shape],
    color: botPalette[palette].bodyHex,
    // Near flat in the bot's own color, with Composio's flowing gradient at the edges.
    material: working ? softWorking : soft,
    followPointer:
      track &&
      (hovered || hoveredFromOutside) &&
      !reduceMotion &&
      state !== "static",
    // Static holds its pose (no breathing, bob, blink or pointer) while the flow keeps moving.
    calm: state === "static",
    // A milestone (a first task, a new connection) celebrates along the Composio mark; other work, round hoops.
    celebration: state === "milestone" ? "composio" : "atom",
    // A celebration in the app is always a moment happening now, so an avatar that appears mid-way joins it at once.
    celebrateOnMount: state === "celebrating" || state === "milestone",
    // The bot's name is beside it wherever it shows, so the picture is decorative.
    label: "",
    ...poses[state],
  };

  // The library draws into this element from attach to detach. Stable, so a re-render never remounts it:
  // the first render's options mount it, and the layout effect below passes on every later change.
  const mount = useCallback((host: HTMLDivElement) => {
    const mounted = mountAvatar(host, options);
    avatar.current = mounted;
    return () => {
      mounted.destroy();
      avatar.current = null;
    };
  }, []);

  // The avatar is an imperative canvas, so a changed prop is handed to it before paint; no server data is involved.
  useLayoutEffect(() => {
    avatar.current?.update(options);
  }, [
    palette,
    shape,
    state,
    track,
    working,
    hovered,
    hoveredFromOutside,
    reduceMotion,
  ]);

  return (
    <div
      ref={mount}
      aria-hidden
      className="shrink-0"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{ width: size, height: size }}
    />
  );
}
