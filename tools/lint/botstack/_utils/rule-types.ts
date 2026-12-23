export type SourceLocation = {
  start: { line: number; column: number };
  end: { line: number; column: number };
};

export type AstNode = {
  type: string;
  parent?: AstNode | null;
  id?: AstNode | null;
  // An Identifier's name is a string; a JSXAttribute's name is a node.
  name?: string | AstNode;
  kind?: string;
  declaration?: AstNode | null;
  declarations?: AstNode[];
  init?: AstNode | null;
  superClass?: AstNode | null;
  typeAnnotation?: AstNode;
  typeName?: AstNode;
  object?: AstNode;
  property?: AstNode;
  callee?: AstNode;
  loc?: SourceLocation;
  source?: AstNode | null;
  importKind?: string;
  exportKind?: string;
  specifiers?: AstNode[];
  exported?: AstNode | null;
  local?: AstNode | null;
  imported?: AstNode | null;
  arguments?: AstNode[];
  properties?: AstNode[];
  elements?: (AstNode | null)[];
  quasis?: AstNode[];
  expressions?: AstNode[];
  key?: AstNode | null;
  value?: AstNode | string | number | boolean | null | TemplateValue;
  computed?: boolean;
  directive?: string;
  expression?: AstNode | null;
  body?: AstNode | AstNode[];
  left?: AstNode;
  right?: AstNode;
  argument?: AstNode | null;
  parameter?: AstNode | null;
  param?: AstNode | null;
  params?: AstNode[];
};

type TemplateValue = { raw: string; cooked?: string | null };

export type SourceComment = {
  type: "Line" | "Block" | "Shebang";
  value: string;
  loc: SourceLocation;
};

type ReportDescriptor = {
  node: AstNode;
  loc?: SourceLocation;
  messageId: string;
  data?: Record<string, string | number>;
};

// The slice of oxlint's scope manager the rules read.
export type Scope = {
  set: Map<string, { defs: object[] }>;
  upper: Scope | null;
};

type RuleContext = {
  filename: string;
  cwd: string;
  options: { max?: number }[];
  sourceCode: {
    getAllComments(): SourceComment[];
    getLines(): string[];
    getScope(node: AstNode): Scope;
  };
  report(descriptor: ReportDescriptor): void;
};

export type RuleVisitor = Record<string, ((node: AstNode) => void) | undefined>;

export type RuleModule = {
  meta: {
    type: "problem" | "suggestion";
    messages: Record<string, string>;
    schema: object[];
  };
  create(context: RuleContext): RuleVisitor;
};
