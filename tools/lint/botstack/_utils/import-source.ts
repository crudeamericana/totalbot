import type { AstNode, RuleVisitor } from "./rule-types.ts";
import { stringLiteral } from "./ast.ts";

/** Calls `onSource` for every `import ... from`, `export ... from` and `export * from` in the file. */
export function moduleSourceVisitor(
  onSource: (node: AstNode, source: string) => void,
): RuleVisitor {
  const visit = (node: AstNode) => {
    const source = stringLiteral(node.source);
    if (source !== undefined) onSource(node, source);
  };
  return {
    ImportDeclaration: visit,
    ExportNamedDeclaration: visit,
    ExportAllDeclaration: visit,
  };
}
