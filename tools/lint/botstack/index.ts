import { errorRequiresUserMessage } from "./rules/error-requires-user-message.ts";
import { errorsInErrorsFile } from "./rules/errors-in-errors-file.ts";
import { kebabCaseFiles } from "./rules/kebab-case-files.ts";
import { maxFunctionsPerFile } from "./rules/max-functions-per-file.ts";
import { motionTokens } from "./rules/motion-tokens.ts";
import { noDefaultExport } from "./rules/no-default-export.ts";
import { noDynamicClientErrorMessage } from "./rules/no-dynamic-client-error-message.ts";
import { noHardcodedColors } from "./rules/no-hardcoded-colors.ts";
import { noLargeComments } from "./rules/no-large-comments.ts";
import { noLet } from "./rules/no-let.ts";
import { noLibFolder } from "./rules/no-lib-folder.ts";
import { noModuleInternals } from "./rules/no-module-internals.ts";
import { noProcessEnv } from "./rules/no-process-env.ts";
import { noRawCliError } from "./rules/no-raw-cli-error.ts";
import { noRawFetch } from "./rules/no-raw-fetch.ts";
import { noTypeAssertion } from "./rules/no-type-assertion.ts";
import { requireProcedureSchema } from "./rules/require-procedure-schema.ts";
import { requireProcedureTest } from "./rules/require-procedure-test.ts";
import { serverOnlyBoundary } from "./rules/server-only-boundary.ts";
import { singleComponentPerFile } from "./rules/single-component-per-file.ts";
import { thinRouteHandler } from "./rules/thin-route-handler.ts";

const rules = {
  "error-requires-user-message": errorRequiresUserMessage,
  "errors-in-errors-file": errorsInErrorsFile,
  "kebab-case-files": kebabCaseFiles,
  "max-functions-per-file": maxFunctionsPerFile,
  "motion-tokens": motionTokens,
  "no-default-export": noDefaultExport,
  "no-dynamic-client-error-message": noDynamicClientErrorMessage,
  "no-hardcoded-colors": noHardcodedColors,
  "no-large-comments": noLargeComments,
  "no-let": noLet,
  "no-lib-folder": noLibFolder,
  "no-module-internals": noModuleInternals,
  "no-process-env": noProcessEnv,
  "no-raw-cli-error": noRawCliError,
  "no-raw-fetch": noRawFetch,
  "no-type-assertion": noTypeAssertion,
  "require-procedure-schema": requireProcedureSchema,
  "require-procedure-test": requireProcedureTest,
  "server-only-boundary": serverOnlyBoundary,
  "single-component-per-file": singleComponentPerFile,
  "thin-route-handler": thinRouteHandler,
};

export default { meta: { name: "botstack" }, rules };
