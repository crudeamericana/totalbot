import Link from "next/link";
import { env } from "~/env";
export default function LocalChoice() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-5">
      <Link href="/model" className="underline">
        Back
      </Link>
      <h1 className="text-2xl font-semibold">Run on your own computer</h1>
      {env.ZIPBOT_LOCAL_WEB_ONLY === "1" ? (
        <>
          <p>
            This installation already runs locally. No cloud computer needed.
            Pick free AI or your own model key to start chatting.
          </p>
          <Link
            href="/model"
            className="block rounded bg-ink px-4 py-2 text-surface"
          >
            Choose your AI
          </Link>
          <Link className="block underline" href="/computer">
            Optional local file worker
          </Link>
        </>
      ) : (
        <>
          <p>
            Install ZipBot locally instead of renting compute. This starts a
            separate private installation on your machine.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <a
                href="https://github.com/crudeamericana/totalbot"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Download ZipBot from GitHub ↗
              </a>
            </li>
            <li>
              Install the prerequisites shown in the included setup guide (Node,
              Python, pnpm, Docker).
            </li>
            <li>
              Open the folder in your terminal, run <code>python setup.py</code>
              , and select Local. The wizard sets up storage and gives you your
              private setup code.
            </li>
          </ol>
          <p>
            <strong>Local compute is not local AI inference.</strong> You can
            use the free router or your own Gateway key. Standalone local model
            inference is not enabled in this version.
          </p>
        </>
      )}
    </main>
  );
}
