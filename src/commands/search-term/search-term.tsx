import { List, open, useNavigation } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { memo, useCallback, useMemo, useState, type ReactElement } from "react";

import { GlossaryTargetView } from "../../components/glossary-target-view";
import type { EffectiveGlossaryTarget } from "../../glossary-repo/get-glossary-target";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import type { Term } from "../../glossary/glossary-types";
import { createDefinitionMarkdownCache } from "./definition-markdown-cache";
import { getEquivalentCounts, getResultId, getResultSubtitle } from "./result-items";
import type { SearchResult } from "./search";
import { EmptyGlossaryActions, NoMatchActions, RecoveryActions, type SearchActionsProps } from "./search-actions";
import { TermActions } from "./term-actions";
import { useGlossary, type CommandState } from "./use-glossary";

type ResultItemProps = SearchActionsProps &
  Readonly<{
    id: string;
    subtitle: string;
    term: Term;
  }>;

const ResultItem = memo(({ id, subtitle, term, ...props }: ResultItemProps): ReactElement => {
  return (
    <List.Item
      id={id}
      title={term.term}
      subtitle={subtitle}
      detail={<List.Item.Detail markdown={props.formatDefinition(term.definition)} />}
      actions={<TermActions term={term} {...props} />}
    />
  );
});

const ResultSection = ({ result, ...props }: SearchActionsProps & Readonly<{ result: SearchResult }>): ReactElement => {
  const resultItems = useMemo(() => {
    const equivalentCounts = getEquivalentCounts(result.terms);
    return result.terms.map((term, index) => ({
      id: getResultId(term, index),
      subtitle: getResultSubtitle(term, equivalentCounts[index], index),
      term,
    }));
  }, [result.terms]);

  return (
    <List.Section title="Terms" subtitle={props.isRecent ? "Recent terms first" : ""}>
      {resultItems.map(({ id, subtitle, term }) => (
        <ResultItem key={id} id={id} subtitle={subtitle} term={term} {...props} />
      ))}
    </List.Section>
  );
};

const MissingGlossaryView = (props: SearchActionsProps): ReactElement => {
  return (
    <List.EmptyView
      title="Create Your Glossary"
      description={`No glossary exists at ${props.glossaryFile}. Add your first term to create it.`}
      actions={<EmptyGlossaryActions {...props} />}
    />
  );
};

const CommandContent = ({
  onReload,
  result,
  state,
  ...props
}: SearchActionsProps & Readonly<{ result: SearchResult; state: CommandState }>): ReactElement | null => {
  if (state.status === "error") {
    return (
      <List.EmptyView
        title="Glossary Could Not Be Loaded"
        description={`${state.message}\n\nGlossary File: ${props.glossaryFile}`}
        actions={<RecoveryActions {...props} onReload={onReload} />}
      />
    );
  }

  if (state.status === "loading") {
    return null;
  }

  if (state.status === "missing") {
    return <MissingGlossaryView onReload={onReload} {...props} />;
  }

  if (state.terms.length === 0) {
    return (
      <List.EmptyView
        title="No Terms in Glossary"
        description={`Add a term to ${props.glossaryFile}.`}
        actions={<EmptyGlossaryActions onReload={onReload} {...props} />}
      />
    );
  }

  if (result.totalMatchCount === 0) {
    return (
      <List.EmptyView
        title="No Matching Terms"
        description={`Try fewer letters from the term name, in order.\n\nGlossary File: ${props.glossaryFile}`}
        actions={<NoMatchActions onReload={onReload} {...props} />}
      />
    );
  }

  return <ResultSection onReload={onReload} result={result} {...props} />;
};

const useResultSelection = (
  status: CommandState["status"],
  terms: readonly Term[],
): Readonly<{
  onSelectionChange: (id: string | null) => void;
  selectedItemId: string;
}> => {
  const [selection, setSelection] = useState("");
  const onSelectionChange = useCallback((id: string | null): void => {
    if (id) {
      setSelection(id);
    }
  }, []);
  const currentIds = terms.map(getResultId);
  const selectedItemId =
    status === "ready" ? (currentIds.find((id) => id === selection) ?? currentIds[0] ?? "") : selection;
  return { onSelectionChange, selectedItemId };
};

const useOpenWithAvailable = (glossaryFile: string, status: CommandState["status"]): boolean =>
  useMemo(() => status !== "missing" && glossaryRepo({ path: glossaryFile }).exists(), [glossaryFile, status]);

const reopenSearch = (): Promise<void> => open(createDeeplink({ command: "search-term" }));

const SearchTermCommand = ({ target }: Readonly<{ target: EffectiveGlossaryTarget }>): ReactElement => {
  const { createParent, glossaryFile, isRecent, query, recordTerm, reload, result, setQuery, state } =
    useGlossary(target);
  const { pop } = useNavigation();
  const [definitionMarkdownCache] = useState(createDefinitionMarkdownCache);
  const { onSelectionChange, selectedItemId } = useResultSelection(state.status, result.terms);
  const openWithAvailable = useOpenWithAvailable(glossaryFile, state.status);
  const onSaved = useCallback(
    async (term: Term): Promise<void> => {
      setQuery(term.term);
      await reload();
      pop();
    },
    [pop, reload, setQuery],
  );
  const onEditConflictReload = useCallback(async (): Promise<void> => {
    await reload();
    pop();
  }, [pop, reload]);

  return (
    <List
      filtering={false}
      isLoading={state.status === "loading"}
      isShowingDetail={state.status === "ready" && result.terms.length > 0}
      onSearchTextChange={setQuery}
      onSelectionChange={onSelectionChange}
      selectedItemId={selectedItemId}
      searchBarPlaceholder="Search by name or a few letters in order"
      searchText={query}
    >
      <CommandContent
        createParent={createParent}
        formatDefinition={definitionMarkdownCache.getMarkdown}
        glossaryFile={glossaryFile}
        openWithAvailable={openWithAvailable}
        initialTerm={query}
        isRecent={isRecent}
        onTermUsed={recordTerm}
        onEditConflictReload={onEditConflictReload}
        onDeleteReload={reload}
        onReload={target.source === "preference" ? reopenSearch : reload}
        onSaved={onSaved}
        result={result}
        state={state}
      />
    </List>
  );
};

export default function Command(): ReactElement {
  return <GlossaryTargetView>{(target) => <SearchTermCommand key={target.path} target={target} />}</GlossaryTargetView>;
}
