import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/server/api/x.ts", "no-dynamic-client-error-message");

describe("no-dynamic-client-error-message", () => {
  it.each([
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: `Failed: ${err.message}` }); }",
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: err.message }); }",
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: `Failed: ${err}` }); }",
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: 'Failed: ' + err }); }",
    "declare const cause: Error; throw new TRPCError({ code: 'BAD_REQUEST', message: cause.stack });",
    "declare const error: Error; throw new TRPCError({ code: 'BAD_REQUEST', message: error.cause.message });",
    "declare const saveError: Error; throw new TRPCError({ code: 'BAD_REQUEST', message: saveError.message });",
    "export const f = (p: Promise<void>) => p.catch((e) => { throw new TRPCError({ code: 'BAD_REQUEST', message: e.message }); });",
    "export const f = (p: Promise<void>) => p.catch(function (failure) { throw new TRPCError({ code: 'BAD_REQUEST', message: `Failed: ${failure}` }); });",
    "export const f = (p: Promise<void>) => p.then(() => 1).catch((problem) => { throw new TRPCError({ code: 'BAD_REQUEST', message: problem.message }); });",
  ])("flags %s", async (code) => {
    expect(await lint(code)).toHaveLength(1);
  });
  it.each([
    "throw new TRPCError({ code: 'NOT_FOUND', message: 'That bot does not exist.' });",
    "throw new TRPCError({ code: 'NOT_FOUND', message: `That bot does not exist.` });",
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: err.userMessage }); }",
    "try {} catch (err) { throw new TRPCError({ code: 'BAD_REQUEST', message: `Oops: ${err.userMessage}` }); }",
    "const name = 'Chef'; throw new TRPCError({ code: 'CONFLICT', message: `You already have a bot named ${name}` });",
    "declare const input: { message: string }; throw new TRPCError({ code: 'BAD_REQUEST', message: `Could not send: ${input.message}` });",
    "declare const draft: { message: string }; throw new TRPCError({ code: 'BAD_REQUEST', message: draft.message });",
    "export const f = (p: Promise<void>, failure: string) => p.catch(() => { throw new TRPCError({ code: 'BAD_REQUEST', message: 'Failed.' }); }).then(() => failure);",
  ])("allows %s", async (code) => {
    expect(await lint(code)).toHaveLength(0);
  });
});
