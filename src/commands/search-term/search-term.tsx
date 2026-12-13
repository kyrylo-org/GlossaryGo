import { List, open, useNavigation } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { memo, useCallback, useMemo, useState, type ReactElement } from "react";

import { GlossaryTargetView } from "../../components/glossary-target-view";
import type { EffectiveGlossaryTarget } from "../../glossary-repo/get-glossary-target";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import type { Term } from "../../glossary/glossary-types";
import { renderPlainTextAsMarkdown } from "../../utils/render-plain-text-as-markdown";
import { toSearchRow, type SearchRow } from "./result-items";
import { EmptyGlossaryActions, NoMatchActions, RecoveryActions, type SearchActionsProps } from "./search-actions";
import { TermActions } from "./term-actions";
import { useGlossary, type CommandState } from "./use-glossary";

type ResultItemProps = SearchActionsProps & SearchRow;

const ResultItem = memo(({ id, subtitle, term, ...props }: ResultItemProps): ReactElement => {
  const definition = useMemo(() => renderPlainTextAsMarkdown(term.definition), [term.definition]);
  return (
    <List.Item
      id={id}
      title={term.term}
      subtitle={subtitle}
      detail={<List.Item.Detail markdown={definition} />}
      actions={<TermActions term={term} {...props} />}
    />
  );
});

const ResultSection = ({
  rows,
  ...props
}: SearchActionsProps & Readonly<{ rows: readonly SearchRow[] }>): ReactElement => {
  return (
    <List.Section title="Terms" subtitle={props.isRecent ? "Recent terms first" : ""}>
      {rows.map((row) => (
        <ResultItem key={row.id} {...row} {...props} />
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
  rows,
  state,
  ...props
}: SearchActionsProps & Readonly<{ rows: readonly SearchRow[]; state: CommandState }>): ReactElement | null => {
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

  if (rows.length === 0) {
    return (
      <List.EmptyView
        title="No Matching Terms"
        description={`Try fewer letters from the term name, in order.\n\nGlossary File: ${props.glossaryFile}`}
        actions={<NoMatchActions onReload={onReload} {...props} />}
      />
    );
  }

  return <ResultSection onReload={onReload} rows={rows} {...props} />;
};

const useResultSelection = (
  status: CommandState["status"],
  rows: readonly SearchRow[],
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
  const selectedItemId =
    status === "ready" && !rows.some(({ id }) => id === selection) ? (rows[0]?.id ?? "") : selection;
  return { onSelectionChange, selectedItemId };
};

const useOpenWithAvailable = (glossaryFile: string, status: CommandState["status"]): boolean =>
  useMemo(() => status !== "missing" && glossaryRepo({ path: glossaryFile }).exists(), [glossaryFile, status]);

const reopenSearch = (): Promise<void> => open(createDeeplink({ command: "search-term" }));

const SearchTermCommand = ({ target }: Readonly<{ target: EffectiveGlossaryTarget }>): ReactElement => {
  const { createParent, glossaryFile, isRecent, query, recordTerm, reload, matches, setQuery, state } =
    useGlossary(target);
  const { pop } = useNavigation();
  const rows = useMemo(() => matches.map(toSearchRow), [matches]);
  const { onSelectionChange, selectedItemId } = useResultSelection(state.status, rows);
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
      isShowingDetail={state.status === "ready" && rows.length > 0}
      onSearchTextChange={setQuery}
      onSelectionChange={onSelectionChange}
      selectedItemId={selectedItemId}
      searchBarPlaceholder="Search by name or a few letters in order"
      searchText={query}
    >
      <CommandContent
        createParent={createParent}
        glossaryFile={glossaryFile}
        openWithAvailable={openWithAvailable}
        initialTerm={query}
        isRecent={isRecent}
        onTermUsed={recordTerm}
        onEditConflictReload={onEditConflictReload}
        onDeleteReload={reload}
        onReload={target.source === "preference" ? reopenSearch : reload}
        onSaved={onSaved}
        rows={rows}
        state={state}
      />
    </List>
  );
};

export default function Command(): ReactElement {
  return <GlossaryTargetView>{(target) => <SearchTermCommand key={target.path} target={target} />}</GlossaryTargetView>;
}
