export const usage = `Create your own Totalbot: a personal AI bot app.

Usage:
  python setup.py                Run Totalbot’s guided installer from the downloaded source.
  pnpm --filter create-botstack exec node bin/create-botstack.ts
                                  Advanced bundled installer; options below.

Options:
  --answers <file>   Read answers from a JSON file (no keys or tokens in it)
  --yes, -y          Ask nothing; every answer and key comes from the environment
  --verbose          Show causes and stack traces, and command output
  --template <ref>   The Totalbot Git ref or source folder to install
  --dir <path>       The folder to set up in (the folder to continue)
  --help, -h         Show this help
`;
