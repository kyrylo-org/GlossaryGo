import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type Dispatch } from "react";

import type { Term } from "../../glossary/glossary-types";
import { GlossaryError } from "../../glossary/glossary";
import type { GlossaryTarget } from "../../glossary/glossary-target";
import { createGlossarySourceCache, type GlossarySourceCache } from "./glossary-source-cache";
import { prepareTermsForSearch, searchPreparedTerms } from "./search";
import { glossaryReducer, type CommandState, type GlossaryAction } from "./glossary-reducer";

export type { CommandState } from "./glossary-reducer";

type GlossaryController = Readonly<{
  createParent: boolean;
  glossaryFile: string;
  isRecent: boolean;
  matches: readonly Term[];
  query: string;
  recordTerm: (term: Term) => void;
  reload: () => Promise<void>;
  setQuery: (query: string) => void;
  state: CommandState;
}>;

const noTerms: readonly Term[] = [];

const getSafeErrorMessage = (error: unknown): string => {
  return error instanceof GlossaryError ? error.message : "The glossary could not be loaded. Try reloading it.";
};

const dispatchLoadError = (error: unknown, dispatch: Dispatch<GlossaryAction>): void => {
  if (error instanceof GlossaryError && error.code === "missing") {
    dispatch({ type: "loadMissing" });
  } else {
    dispatch({ message: getSafeErrorMessage(error), type: "loadFailed" });
  }
};

const useGlossaryReload = (
  glossaryFile: string,
  dispatch: Dispatch<GlossaryAction>,
  sourceCache: GlossarySourceCache,
): (() => Promise<void>) => {
  const abortable = useRef<AbortController | null>(null);
  const { revalidate } = usePromise(
    async (path: string) => {
      const signal = abortable.current?.signal;
      await Promise.resolve();
      signal?.throwIfAborted();
      dispatch({ type: "loadStarted" });
      return sourceCache.load(path, signal);
    },
    [glossaryFile],
    {
      abortable,
      onData: (terms) => dispatch({ terms, type: "loadSucceeded" }),
      onError: (error) => dispatchLoadError(error, dispatch),
    },
  );
  useEffect(() => (): void => sourceCache.clear(), [glossaryFile, sourceCache]);
  return useCallback(async (): Promise<void> => {
    await revalidate();
  }, [revalidate]);
};

export const useGlossary = ({ createParent, path: glossaryFile }: GlossaryTarget): GlossaryController => {
  const [model, dispatch] = useReducer(glossaryReducer, { query: "", recentTerms: [], state: { status: "loading" } });
  const [sourceCache] = useState<GlossarySourceCache>(createGlossarySourceCache);
  const reload = useGlossaryReload(glossaryFile, dispatch, sourceCache);
  const setQuery = useCallback((query: string) => dispatch({ query, type: "queryChanged" }), []);
  const recordTerm = useCallback((term: Term) => dispatch({ term, type: "termUsed" }), []);
  const loadedTerms = model.state.status === "ready" ? model.state.terms : null;
  const prepared = useMemo(() => (loadedTerms ? prepareTermsForSearch(loadedTerms) : null), [loadedTerms]);
  const recentTerms = model.query.trim().length === 0 ? model.recentTerms : noTerms;
  const matches = useMemo(
    () => (prepared ? searchPreparedTerms(prepared, model.query, recentTerms) : noTerms),
    [prepared, model.query, recentTerms],
  );

  return {
    createParent,
    glossaryFile,
    isRecent: recentTerms.length > 0,
    matches,
    query: model.query,
    recordTerm,
    reload,
    setQuery,
    state: model.state,
  };
};
