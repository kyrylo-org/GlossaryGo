export type GlossaryTarget = Readonly<{
  createParent: boolean;
  path: string;
}>;

export { resolveGlossaryTarget } from "./glossary-repository";
