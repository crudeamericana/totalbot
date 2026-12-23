import type { AstNode } from "./rule-types.ts";

type NodeField = AstNode[keyof AstNode];

export function nameOf(node: AstNode | null | undefined): string | undefined {
  if (!node) return undefined;
  return typeof node.name === "string" ? node.name : nameOf(node.name);
}

function isAstNode(value: NodeField): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value;
}

/** The node held in `value` (a Property's value), or undefined when it holds a literal. */
export function valueNode(
  node: AstNode | null | undefined,
): AstNode | undefined {
  const value = node?.value;
  return isAstNode(value) ? value : undefined;
}

/** The text of a string Literal, or undefined for any other node. */
export function stringLiteral(
  node: AstNode | null | undefined,
): string | undefined {
  return node?.type === "Literal" && typeof node.value === "string"
    ? node.value
    : undefined;
}

/** The name of an object key or member property: `a.b`, `a["b"]`, `{ b: 1 }` and `{ "b": 1 }` all give "b". */
export function keyName(node: AstNode | null | undefined): string | undefined {
  return stringLiteral(node) ?? nameOf(node);
}

/** `root` and every node below it (parent links are not followed). */
export function allNodes(root: AstNode): AstNode[] {
  const nodes = [root];
  for (const [key, field] of Object.entries(root)) {
    if (key === "parent") continue;
    const items = Array.isArray(field) ? field : [field];
    for (const item of items) {
      if (isAstNode(item)) nodes.push(...allNodes(item));
    }
  }
  return nodes;
}

export function someNode(
  root: AstNode,
  predicate: (node: AstNode) => boolean,
): boolean {
  return allNodes(root).some(predicate);
}

/** The raw text of a template literal's quasi (`a${b}c` has quasis "a" and "c"). */
function quasiText(node: AstNode): string | undefined {
  const value = node.value;
  return typeof value === "object" && value !== null && "raw" in value
    ? value.raw
    : undefined;
}

/** Every string a node contains statically (string literals and template text parts), with its node. */
export function staticStringNodes(
  root: AstNode,
): { node: AstNode; text: string }[] {
  return allNodes(root).flatMap((node) => {
    const text =
      node.type === "TemplateElement" ? quasiText(node) : stringLiteral(node);
    return text === undefined ? [] : [{ node, text }];
  });
}

/** Every string a node contains statically: string literals and the text parts of templates. */
export function staticStrings(root: AstNode): string[] {
  return staticStringNodes(root).map(({ text }) => text);
}

/** The leading text of a string Literal or TemplateLiteral, or undefined for any other node. */
export function leadingText(
  node: AstNode | null | undefined,
): string | undefined {
  if (node?.type === "TemplateLiteral") {
    const first = node.quasis?.[0];
    return first ? quasiText(first) : undefined;
  }
  return stringLiteral(node);
}
