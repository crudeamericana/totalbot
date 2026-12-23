import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath = "src/components/core/x.tsx") =>
  lintFixture(code, filePath, "no-hardcoded-colors");

describe("no-hardcoded-colors", () => {
  it.each([
    'export const A = () => <div className="bg-red-500" />;',
    'export const A = () => <div className="bg-[#ff0000]" />;',
    'export const A = () => <div className={cn("p-2", open && "bg-green-500")} />;',
    "export const A = () => <div className={`ring-2 ring-pink-400`} />;",
    'export const A = () => <div style={{ color: "#fff" }} />;',
    'export const A = () => <div style={{ background: "rgb(0 0 0)" }} />;',
    'export const A = () => <div className="bg-canvas dark:bg-ink" />;',
    'export const A = () => <div className="text-white" />;',
    'export const A = () => <div className="ring-offset-red-500" />;',
    'export const A = () => <div className="bg-blue-500/50" />;',
    'export const button = cva("bg-blue-500 px-2");',
    'export const button = cva("px-2", { variants: { tone: { danger: "text-red-600" } } });',
    'export const button = cva("px-2", { compoundVariants: [{ tone: "danger", className: "border-[hsl(0_80%_50%)]" }] });',
    'export const classes = cx("p-2", "bg-[#123456]");',
    'export const classes = cn("dark:bg-canvas");',
    'export const classes = clsx({ "bg-zinc-900": open });',
  ])("flags %s", async (code) => {
    expect(await lint(code)).toHaveLength(1);
  });
  it("reports both a palette class and a dark: variant in one string", async () => {
    const code =
      'export const A = () => <div className="p-2 hover:text-blue-600 dark:border-t-zinc-800" />;';
    expect(await lint(code)).toHaveLength(2);
  });
  it("reports a class string once when cn() sits inside className", async () => {
    const code =
      'export const A = () => <div className={cn("p-2", "bg-red-500")} />;';
    expect(await lint(code)).toHaveLength(1);
  });
  it.each([
    'export const A = () => <div className="bg-canvas text-ink border-line bg-action" />;',
    'export const A = () => <div className="text-sm text-muted-foreground p-2" />;',
    "export const A = () => <div style={{ background: botPalette.chef }} />;",
    'export const A = () => <div data-id="#abc123" />;',
    'export const button = cva("bg-canvas", { variants: { tone: { neutral: "text-ink", danger: "text-danger" } } });',
    'export const classes = cn("bg-transparent text-current", open && "bg-action");',
    'export const label = format("#123456 rgb(0 0 0) bg-red-500 dark:x");',
  ])("allows %s", async (code) => {
    expect(await lint(code)).toHaveLength(0);
  });
});
