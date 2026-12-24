import Link from "next/link";
import { env } from "~/env";
import catalog from "~/shared/local-models.json";
import {
  localConfigured,
  localModelStatus,
} from "~/server/model-access/local-model";

export default async function LocalChoice() {
  const active = localConfigured() ? await localModelStatus() : null;
  return (
    <main className="mx-auto max-w-xl space-y-5 p-5">
      <Link href="/model" className="underline">
        Back
      </Link>
      <h1 className="text-2xl font-semibold">Run AI on your own computer</h1>
      <p>
        No model account or payment card. Download a reviewed open model once;
        inference stays on your machine. Your computer needs enough memory and
        storage.
      </p>
      {active && (
        <section className="rounded-xl border border-line p-4">
          <h2 className="font-semibold">{active.model ?? "Local AI"}</h2>
          <p>
            {active.ready
              ? "Downloaded and verified. First chat loads the local model."
              : "Local AI is not ready. Keep the local setup terminal running."}
          </p>
          {active.ready && (
            <Link
              href="/"
              className="mt-2 block rounded bg-ink px-4 py-2 text-surface"
            >
              Start chatting
            </Link>
          )}
        </section>
      )}
      <section className="space-y-2 rounded-xl border border-line p-4">
        <h2 className="font-semibold">1. Check your computer</h2>
        <p>
          A website cannot reliably tell how much free RAM or GPU memory your
          computer has. The installer checks it on your device, not on this
          website's server.
        </p>
        <a
          href="https://github.com/crudeamericana/totalbot"
          target="_blank"
          rel="noreferrer"
          className="block underline"
        >
          Download ZipBot from GitHub ↗
        </a>
        <p>Open the downloaded folder in your terminal and run:</p>
        <code className="block rounded border border-line p-2">
          python setup.py --scan-local-models
        </code>
        <p className="text-sm">
          This only reads hardware and free disk space. It does not download or
          install anything.
        </p>
      </section>
      <section className="space-y-2 rounded-xl border border-line p-4">
        <h2 className="font-semibold">2. Set up your model</h2>
        <p>
          Install the official{" "}
          <a
            href="https://ollama.com/download"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Ollama runtime ↗
          </a>{" "}
          (no model account needed), plus the local ZipBot prerequisites in the
          setup guide. Then run:
        </p>
        <code className="block rounded border border-line p-2">
          python setup.py --local-models
        </code>
        <p>
          The wizard recommends a model, asks before downloading its GB of
          weights, shows download progress, verifies it and starts ZipBot. It
          never chooses a cloud model automatically.
        </p>
        <p className="text-sm">
          Already using local ZipBot? Stop its setup terminal before starting a
          different local model. For explicit OpenRouter instead, run{" "}
          <code>python setup.py --free-models</code>.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Reviewed local model directory</h2>
        {catalog.map((model) => (
          <article
            key={model.id}
            className="space-y-1 rounded-xl border border-line p-4"
          >
            <h3 className="font-semibold">{model.name}</h3>
            <p>{model.description}</p>
            <p className="text-sm">
              {(model.downloadBytes / 1e9).toFixed(1)} GB download · roughly{" "}
              {model.recommendedTotalGiB} GiB system RAM recommended ·{" "}
              {model.license}
            </p>
            <p className="text-sm">
              Tool-capable model. Actual speed and fit depend on available
              memory, GPU drivers and context.
            </p>
            <a
              href={model.modelCard}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Model card ↗
            </a>
            {" · "}
            <a
              href={model.url}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Ollama model ↗
            </a>
          </article>
        ))}
        <p className="text-sm">
          These fit estimates assume a limited 8K context; they are not
          guaranteed performance. The installer checks your available memory
          before downloading. Arbitrary model URLs and remote inference
          endpoints are not supported.
        </p>
      </section>
      {env.ZIPBOT_LOCAL_WEB_ONLY === "1" && (
        <Link href="/computer" className="block underline">
          Optional local file worker
        </Link>
      )}
    </main>
  );
}
