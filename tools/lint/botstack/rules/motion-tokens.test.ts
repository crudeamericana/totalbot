import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath = "src/components/core/x.tsx") =>
  lintFixture(code, filePath, "motion-tokens");

describe("motion-tokens", () => {
  it.each([
    "export const A = () => <m.div transition={{ ease: [0.4, 0, 0.2, 1] }} />;",
    "export const A = () => <m.div transition={{ duration: 0.3 }} />;",
    'export const A = () => <m.div transition={{ ease: "easeOut" }} />;',
    "export const A = () => <m.div animate={{ x: 1, transition: { duration: 0.3 } }} />;",
    "export const variants = { show: { transition: { staggerChildren: 0.1 } } };",
  ])("flags %s", async (code) => {
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows motion tokens", async () => {
    const code =
      "export const A = () => <m.div transition={{ ease: motion.ease, duration: motion.base }} />;";
    expect(await lint(code)).toHaveLength(0);
  });
  it("ignores a duration outside a transition", async () => {
    expect(await lint("export const retry = { duration: 0.3 };")).toHaveLength(
      0,
    );
  });
  it("allows literals inside src/styles/motion.ts", async () => {
    const code = "export const slow = { transition: { duration: 0.32 } };";
    expect(await lint(code, "src/styles/motion.ts")).toHaveLength(0);
  });
});
