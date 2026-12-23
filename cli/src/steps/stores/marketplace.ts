import { z } from "zod";
import { SetupError } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../state/setup-state.ts";
import {
  isStoreLimit,
  suspendedStoreCountStatus,
} from "./_utils/is-store-limit.ts";
import { pollUntil } from "./_utils/poll-until.ts";
import { storeKinds, type StoreKind } from "./_utils/store-kinds.ts";
import {
  createdStoreSchema,
  installsSchema,
  productsSchema,
  projectEnvSchema,
  storesSchema,
} from "./_utils/vercel-store-schemas.ts";

export type MarketplaceInput = {
  dir: string;
  kind: StoreKind;
  name: string;
  vercel: {
    teamId: string;
    teamSlug: string;
    projectId: string;
  };
  log: { info(message: string): void };
  open: (url: string) => void;
  /** Offers the terminal install; true once it finished. */
  acceptTerms: (integration: {
    slug: string;
    label: string;
  }) => Promise<boolean>;
  pollIntervalMs: number;
  pollTimeoutMs: number;
};

/**
 * Creates (or reuses) one Marketplace store, connects it to the project and waits until the integration's variables are on the project. Intent is recorded before the create.
 * Only the variable names are checked: Vercel saves Marketplace store variables as sensitive, so their values can never be read back.
 */
export async function ensureMarketplaceStore(
  input: MarketplaceInput,
): Promise<void> {
  const { dir, kind, name, vercel, log } = input;
  const config = storeKinds[kind];
  const team = `teamId=${encodeURIComponent(vercel.teamId)}`;
  const call = { step: "stores" } as const;
  const poll = {
    intervalMs: input.pollIntervalMs,
    timeoutMs: input.pollTimeoutMs,
  };
  const marketplaceUrl = `https://vercel.com/marketplace/${config.integration}`;

  const readInstall = async () => {
    const installs = await request("vercel", {
      ...call,
      method: "GET",
      path: `/v1/integrations/configurations?view=account&installationType=marketplace&integrationIdOrSlug=${config.integration}&${team}`,
      schema: installsSchema,
    });
    return installs[0];
  };
  const terminalInstall = `vercel integration accept-terms ${config.integration} --scope ${vercel.teamSlug}`;

  const firstLook = await readInstall();
  const accepted =
    firstLook === undefined &&
    (await input.acceptTerms({
      slug: config.integration,
      label: config.label,
    }));
  const prompted = { opened: firstLook !== undefined || accepted };
  const install =
    firstLook ??
    (await pollUntil(async () => {
      const ready = await readInstall();
      if (ready === undefined && !prompted.opened) {
        prompted.opened = true;
        log.info(
          `Install ${config.label} on your Vercel team ${vercel.teamSlug} and accept its terms (if Vercel asks which team, pick ${vercel.teamSlug}): ${marketplaceUrl}`,
        );
        input.open(marketplaceUrl);
      }
      return ready;
    }, poll));
  if (install === undefined)
    throw new SetupError({
      step: "stores",
      userMessage: `${config.label} isn't installed on your Vercel team ${vercel.teamSlug} yet`,
      why: `Botstack needs ${config.label} on ${vercel.teamSlug}, and it didn't show up there in ${input.pollTimeoutMs / 1000} seconds.`,
      fix: `Run \`${terminalInstall}\`, or install it at ${marketplaceUrl} and pick ${vercel.teamSlug} when Vercel asks which team.`,
    });

  const limitError = (cause?: Error) =>
    new SetupError({
      step: "stores",
      userMessage: config.created,
      why: config.limit,
      fix: `Create ${name} yourself at https://vercel.com/${vercel.teamSlug}/~/stores on a plan you choose, delete ${config.unused} there, or ${config.useExisting}. Then run setup again.`,
      cause,
    });
  const notOurs = new SetupError({
    step: "stores",
    userMessage: `A store named ${name} already exists on your Vercel team and Botstack didn't create it`,
    why: "It isn't in this project's setup record, and Botstack never connects a store it didn't create.",
    fix: "Start a new setup with a different project name (set BOTSTACK_PROJECT_NAME).",
    nextCommand: "create",
  });

  const state = await loadSetupState(dir, "stores");
  const record = state?.resources.find(
    (r) => r.kind === config.resourceKind && r.name === name,
  );
  const stores = await request("vercel", {
    ...call,
    method: "GET",
    path: `/v1/storage/stores?${team}`,
    schema: storesSchema,
  });
  const found = stores.find((s) => s.name === name);

  const resourceId = await (async () => {
    if (found !== undefined) {
      const ours =
        record?.status === "intended" ||
        (record?.status === "created" && record.id === found.id);
      if (!ours) throw notOurs;
      const storesPage = `https://vercel.com/${vercel.teamSlug}/~/stores`;
      const unusable = (problem: string) =>
        new SetupError({
          step: "stores",
          userMessage: `The store ${name} can't be used: ${problem}`,
          why: "Botstack never connects a store Vercel has suspended, uninstalled or capped.",
          fix: `Restore or delete ${name} at ${storesPage}.`,
        });
      if (found.status !== "available")
        throw unusable(`its status is ${found.status}`);
      if (found.usageQuotaExceeded === true)
        throw unusable("its usage quota is exceeded");
      if (record.status !== "created")
        await recordCreated(dir, "stores", config.resourceKind, name, found.id);
      return found.id;
    }
    if (record?.status === "created")
      throw new SetupError({
        step: "stores",
        userMessage: `The store ${name} is gone from your Vercel team`,
        why: "Setup recorded it as created, but it was deleted outside create-botstack, so Botstack won't silently make another.",
        fix: "Start a new setup with a different project name (set BOTSTACK_PROJECT_NAME).",
        nextCommand: "create",
      });
    const products = await request("vercel", {
      ...call,
      method: "GET",
      path: `/v1/integrations/configuration/${encodeURIComponent(install.id)}/products?${team}`,
      schema: productsSchema,
    });
    const product = products.find((p) => p.slug === config.productSlug);
    if (product === undefined)
      throw new SetupError({
        step: "stores",
        userMessage: `${config.label} has no ${config.productSlug} product on your Vercel team`,
        why: `The integration lists no product with the slug ${config.productSlug}, the one Botstack creates.`,
        fix: `Check the ${config.label} installation at https://vercel.com/${vercel.teamSlug}/~/integrations. Run with --verbose to see the product list.`,
        cause: new Error(
          `products: ${products.map((p) => p.slug ?? p.id).join(", ")}`,
        ),
      });
    await recordIntent(dir, "stores", config.resourceKind, name);
    const created = await request("vercel", {
      ...call,
      method: "POST",
      path: `/v1/storage/stores/integration/direct?${team}`,
      body: {
        name,
        integrationConfigurationId: install.id,
        integrationProductIdOrSlug:
          product?.slug ?? product?.id ?? config.integration,
        source: "cli",
        metadata: config.metadata,
        ...(install.billingPlan?.scope === "installation"
          ? { billingPlanId: install.billingPlan.id }
          : {}),
      },
      schema: createdStoreSchema,
      attempts: 1,
    }).catch((error: Error) => {
      if (isStoreLimit(error)) return { limit: error };
      if (error instanceof HttpStatusError)
        throw new SetupError({
          step: "stores",
          userMessage: config.created,
          why: `Vercel answered with status ${error.status}.`,
          fix: "Check that your Vercel team can add this integration's stores. Run with --verbose to see Vercel's answer.",
          cause: error,
        });
      throw error;
    });
    if ("limit" in created) {
      const checkout = `https://vercel.com/${vercel.teamSlug}/~/integrations/checkout/${config.integration}?${new URLSearchParams(
        {
          productSlug: config.productSlug,
          defaultResourceName: name,
          source: "cli",
          metadata: JSON.stringify(config.metadata),
        },
      ).toString()}`;
      log.info(
        `Your Vercel team ${vercel.teamSlug} has no free ${config.label} database left, so pick a plan for ${name} in Vercel (it bills your team): ${checkout}`,
      );
      input.open(checkout);
      const made = await pollUntil(async () => {
        const now = await request("vercel", {
          ...call,
          method: "GET",
          path: `/v1/storage/stores?${team}`,
          schema: storesSchema,
        });
        return now.find((s) => s.name === name && s.status === "available");
      }, poll);
      if (made === undefined) throw limitError(created.limit);
      await recordCreated(dir, "stores", config.resourceKind, name, made.id);
      return made.id;
    }
    if (created.store.status === suspendedStoreCountStatus) throw limitError();
    await recordCreated(
      dir,
      "stores",
      config.resourceKind,
      name,
      created.store.id,
    );
    return created.store.id;
  })();

  // A resumed setup can find the store already connected; Vercel answers a second connect with 400, not 409.
  const alreadyConnected = (found?.projectsMetadata ?? []).some(
    (p) => p.projectId === vercel.projectId,
  );
  // Unverified live: this body's fields were seen on GET of the same path.
  if (!alreadyConnected)
    await request("vercel", {
      ...call,
      method: "POST",
      path: `/v1/storage/stores/${encodeURIComponent(resourceId)}/connections?${team}`,
      body: {
        projectId: vercel.projectId,
        makeEnvVarsSensitive: false,
        envVarEnvironments: ["production", "preview", "development"],
      },
      schema: z.unknown(),
      attempts: 1,
    }).catch((error: Error) => {
      if (error instanceof HttpStatusError && error.status === 409) return;
      if (error instanceof HttpStatusError)
        throw new SetupError({
          step: "stores",
          userMessage: `Vercel would not connect ${name} to the project`,
          why: `Vercel answered with status ${error.status}.`,
          fix: "This is often temporary. If it keeps happening, run with --verbose to see Vercel's answer.",
          cause: error,
        });
      throw error;
    });

  const missing: { keys: string[] } = { keys: [...config.requiredEnvKeys] };
  const connected = await pollUntil(async () => {
    const { envs } = await request("vercel", {
      ...call,
      method: "GET",
      path: `/v9/projects/${encodeURIComponent(vercel.projectId)}/env?${team}`,
      schema: projectEnvSchema,
    });
    missing.keys = config.requiredEnvKeys.filter(
      (key) => !envs.some((e) => e.key === key),
    );
    return missing.keys.length === 0 ? true : undefined;
  }, poll);
  if (connected === undefined)
    throw new SetupError({
      step: "stores",
      userMessage: `Vercel didn't add ${missing.keys.join(" and ")} to the project`,
      why: `${name} is connected, but the project still lacks ${missing.keys.join(" and ")} after ${input.pollTimeoutMs / 1000} seconds.`,
      fix: `Check that ${name} is connected to the project at https://vercel.com/${vercel.teamSlug}/~/stores.`,
    });
}
