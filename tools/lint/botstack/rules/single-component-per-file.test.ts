import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/app/x.tsx", "single-component-per-file");

describe("single-component-per-file", () => {
  it("flags two exported components", async () => {
    const code =
      "export function Alpha() { return <div />; }\nexport const Beta = () => <span />;";
    expect(await lint(code)).toHaveLength(1);
  });
  it("allows one component plus a non-component constant", async () => {
    const code =
      "export const MAX_ITEMS = 3;\nexport const Config = { a: 1 };\nexport function Alpha() { return <div />; }";
    expect(await lint(code)).toHaveLength(0);
  });
  it("ignores components that are not exported", async () => {
    const code =
      "function Inner() { return <i />; }\nexport function Alpha() { return <Inner />; }";
    expect(await lint(code)).toHaveLength(0);
  });
  it.each([
    "export const Alpha = memo(() => <div />);",
    "export const Alpha = forwardRef((props, ref) => <div ref={ref} />);",
    "export const Alpha = React.memo(() => <div />);",
    "export const Alpha = React.forwardRef((props, ref) => <div ref={ref} />);",
  ])("counts a wrapped component: `%s`", async (wrapped) => {
    const code = `${wrapped}\nexport function Beta() { return <span />; }`;
    expect(await lint(code)).toHaveLength(1);
  });
  it("does not count a wrapped non-component constant", async () => {
    const code =
      "export const Alpha = memo(() => <div />);\nexport const Options = useMemo(() => [], []);";
    expect(await lint(code)).toHaveLength(0);
  });
});
