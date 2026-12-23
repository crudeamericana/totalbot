export const usage = `Create your own Botstack: a personal AI bot app.

Usage:
  create-botstack                 Set up a new Botstack in ./<project name>, or
                                  continue the one in this folder (and add channels)
  create-botstack resume          The same as running it in a bot's folder

Options:
  --answers <file>   Read answers from a JSON file (no keys or tokens in it)
  --yes, -y          Ask nothing; every answer and key comes from the environment
  --verbose          Show causes and stack traces, and command output
  --template <ref>   The Botstack version to install (default: this CLI's version)
  --dir <path>       The folder to set up in (the folder to continue)
  --help, -h         Show this help
`;
