import type { Document } from "yaml";

export type ParsedGlossaryDocument = Document.Parsed;
export type SourceRange = readonly number[] | null | undefined;

export type Term = Readonly<{
  term: string;
  definition: string;
}>;
