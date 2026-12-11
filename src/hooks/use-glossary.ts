import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type Dispatch } from "react";

import type { Term } from "../utils/types";
import { GlossaryError } from "../glossary/glossary";
import type { GlossaryTarget } from "../glossary/glossary-target";
import { createGlossarySourceCache, type GlossarySourceCache } from "../glossary/glossary-source-cache";
import { prepareTermsForSearch, searchPreparedTerms, type PreparedTermsForSearch, type SearchResult } from "./search";
import { glossaryReducer, type CommandState, type GlossaryAction } from "./glossary-reducer";

export type { CommandState } from "./glossary-reducer";

type GlossaryController = Readonly<{
  createParent: boolean;
  glossaryFile: string;
  isRecent: boolean;
  query: string;
  recordTerm: (term: Term) => void;
  reload: () => Promise<void>;
  result: SearchResult;
  setQuery: (query: string) => void;
  state: CommandState;
}>;

const EMPTY_SEARCH_RESULT: SearchResult = Object.freeze({
  terms: Object.freeze([]),
  totalMatchCount: 0,
});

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
      // Let Strict Mode cancel its first mount before starting a file read.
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
  const preparedTerms: PreparedTermsForSearch | null = useMemo(
    () => (loadedTerms ? prepareTermsForSearch(loadedTerms) : null),
    [loadedTerms],
  );
  const hasTypedQuery = model.query.trim().length > 0;
  const typedResult = useMemo(
    () => (preparedTerms && hasTypedQuery ? searchPreparedTerms(preparedTerms, model.query) : EMPTY_SEARCH_RESULT),
    [hasTypedQuery, model.query, preparedTerms],
  );
  const blankQueryResult = useMemo(
    () =>
      preparedTerms && !hasTypedQuery
        ? searchPreparedTerms(preparedTerms, model.query, model.recentTerms)
        : EMPTY_SEARCH_RESULT,
    [hasTypedQuery, model.query, model.recentTerms, preparedTerms],
  );
  const result = hasTypedQuery ? typedResult : blankQueryResult;

  return {
    createParent,
    glossaryFile,
    isRecent: !hasTypedQuery && model.recentTerms.length > 0,
    query: model.query,
    recordTerm,
    reload,
    result,
    setQuery,
    state: model.state,
  };
};
