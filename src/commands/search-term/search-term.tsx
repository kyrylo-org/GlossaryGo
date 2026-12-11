import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  List,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { memo, useCallback, useMemo, useRef, useState, type ReactElement } from "react";

import { runDeleteTerm } from "../../components/delete-term-logic";
import { isExistingGlossaryFile } from "../../components/is-existing-glossary-file";
import { OpenGlossaryFileAction } from "../../components/open-glossary-file-action";
import { RevealGlossaryFileAction } from "../../components/reveal-glossary-file-action";
import { TermForm } from "../../components/term-form";
import { getEntryIdentity } from "../../glossary/entry-identity";
import { areTermsEquivalent } from "../../glossary/term-matching";
import { GlossaryTargetView } from "../../components/glossary-target-view";
import type { EffectiveGlossaryTarget } from "../../glossary/get-glossary-target";
import { saveGlossaryChange } from "../../glossary/save-glossary-change";
import type { SearchResult } from "../../hooks/search";
import { useGlossary, type CommandState } from "../../hooks/use-glossary";
import { copyWithFeedback } from "../../utils/copy-with-feedback";
import { createDefinitionMarkdownCache } from "../../utils/definition-markdown-cache";
import { openSelectionWithFeedback } from "../../utils/open-glossary-selection";
import { runAction } from "../../utils/run-action";
import type { Term } from "../../utils/types";

const ReloadAction = ({ onReload }: Readonly<{ onReload: () => Promise<void> }>): ReactElement => {
  return (
    <Action
      title="Reload Glossary"
      shortcut={Keyboard.Shortcut.Common.Refresh}
      icon={Icon.ArrowClockwise}
      onAction={() => runAction(onReload, "Failed to Reload Glossary")}
    />
  );
};

const SelectGlossaryAction = (): ReactElement => {
  return <Action title="Select Glossary File" icon={Icon.Gear} onAction={openSelectionWithFeedback} />;
};

const RecoveryActions = ({
  glossaryFile,
  openWithAvailable,
  onReload,
}: Readonly<{ glossaryFile: string; openWithAvailable: boolean; onReload: () => Promise<void> }>): ReactElement => {
  return (
    <ActionPanel>
      <ReloadAction onReload={onReload} />
      <RevealGlossaryFileAction glossaryFile={glossaryFile} />
      <OpenGlossaryFileAction glossaryFile={glossaryFile} isAvailable={openWithAvailable} />
      <SelectGlossaryAction />
    </ActionPanel>
  );
};

type AddTermActionProps = Readonly<{
  createParent: boolean;
  glossaryFile: string;
  openWithAvailable: boolean;
  initialTerm: string;
  onSaved: (term: Term) => Promise<void>;
}>;

const AddTermAction = ({
  createParent,
  glossaryFile,
  openWithAvailable,
  initialTerm,
  onSaved,
}: AddTermActionProps): ReactElement => {
  return (
    <Action.Push
      title="Add Term"
      shortcut={Keyboard.Shortcut.Common.New}
      icon={Icon.Plus}
      target={
        <TermForm
          createParent={createParent}
          glossaryFile={glossaryFile}
          openWithAvailable={openWithAvailable}
          initialTerm={initialTerm}
          mode="add"
          onSaved={onSaved}
        />
      }
    />
  );
};

type EditTermActionProps = Readonly<{
  glossaryFile: string;
  openWithAvailable: boolean;
  onReload: () => Promise<void>;
  onSaved: (term: Term) => Promise<void>;
  original: Term;
}>;

const EditTermAction = ({
  glossaryFile,
  openWithAvailable,
  onReload,
  onSaved,
  original,
}: EditTermActionProps): ReactElement => {
  return (
    <Action.Push
      title="Edit Term"
      shortcut={Keyboard.Shortcut.Common.Edit}
      icon={Icon.Pencil}
      target={
        <TermForm
          glossaryFile={glossaryFile}
          openWithAvailable={openWithAvailable}
          mode="edit"
          onReload={onReload}
          onSaved={onSaved}
          original={original}
        />
      }
    />
  );
};

type DeletionLock = { current: boolean };

type DeleteTermActionProps = Readonly<{
  glossaryFile: string;
  onReload: () => Promise<void>;
  term: Term;
}>;

const confirmDelete = async (term: Term): Promise<boolean> => {
  return confirmAlert({
    dismissAction: { style: Alert.ActionStyle.Cancel, title: "Cancel" },
    message: `Delete “${term.term}” from this glossary? This cannot be undone.`,
    primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete" },
    title: "Delete Term?",
  });
};

const showDeleteFailure = async (message: string): Promise<void> => {
  await showToast({ message, style: Toast.Style.Failure, title: "Could Not Delete Term" });
};

const showDeleteSuccess = async (): Promise<void> => {
  await showToast({ style: Toast.Style.Success, title: "Term Deleted" });
};

const DeleteTermAction = ({ glossaryFile, onReload, term }: DeleteTermActionProps): ReactElement => {
  const deleting: DeletionLock = useRef(false);
  return (
    <Action
      title="Delete Term"
      shortcut={{ key: "x", modifiers: ["ctrl"] }}
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={() =>
        runAction(
          () =>
            runDeleteTerm({
              confirmDelete,
              deleting,
              glossaryFile,
              onDeleteFailure: showDeleteFailure,
              onDeleteSuccess: showDeleteSuccess,
              original: term,
              reload: onReload,
              saveChange: saveGlossaryChange,
            }),
          "Failed to Delete Term",
        )
      }
    />
  );
};

type SearchActionsProps = AddTermActionProps &
  Readonly<{
    formatDefinition: (definition: string) => string;
    isRecent: boolean;
    onTermUsed: (term: Term) => void;
    onDeleteReload: () => Promise<void>;
    onEditConflictReload: () => Promise<void>;
    onReload: () => Promise<void>;
  }>;

const EmptyGlossaryActions = (props: SearchActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <AddTermAction {...props} />
      <ActionPanel.Section>
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
        <SelectGlossaryAction />
      </ActionPanel.Section>
    </ActionPanel>
  );
};

const NoMatchActions = (props: SearchActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <AddTermAction {...props} />
      <ActionPanel.Section>
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
      </ActionPanel.Section>
    </ActionPanel>
  );
};

type TermActionsProps = SearchActionsProps & Readonly<{ term: Term }>;

type CopyTermActionsProps = Readonly<{ onTermUsed: (term: Term) => void; term: Term }>;

const CopyTermActions = ({ onTermUsed, term }: CopyTermActionsProps): ReactElement => {
  return (
    <>
      <Action
        title="Copy Definition"
        icon={Icon.Clipboard}
        onAction={() => copyWithFeedback(term.definition, "Definition", () => onTermUsed(term))}
      />
      <Action
        title="Copy Term"
        icon={Icon.Clipboard}
        onAction={() => copyWithFeedback(term.term, "Term", () => onTermUsed(term))}
      />
    </>
  );
};

const FullDefinition = ({
  formatDefinition,
  glossaryFile,
  openWithAvailable,
  onTermUsed,
  term,
}: CopyTermActionsProps &
  Readonly<{
    formatDefinition: (definition: string) => string;
    glossaryFile: string;
    openWithAvailable: boolean;
  }>): ReactElement => {
  return (
    <Detail
      navigationTitle={term.term}
      markdown={formatDefinition(term.definition)}
      actions={
        <ActionPanel>
          <CopyTermActions onTermUsed={onTermUsed} term={term} />
          <RevealGlossaryFileAction glossaryFile={glossaryFile} />
          <OpenGlossaryFileAction glossaryFile={glossaryFile} isAvailable={openWithAvailable} />
        </ActionPanel>
      }
    />
  );
};

const TermActions = ({ term, ...props }: TermActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <CopyTermActions onTermUsed={props.onTermUsed} term={term} />
      <Action.Push
        title="View Full Definition"
        shortcut={{ key: "v", modifiers: ["cmd", "shift"] }}
        icon={Icon.Document}
        target={
          <FullDefinition
            formatDefinition={props.formatDefinition}
            glossaryFile={props.glossaryFile}
            openWithAvailable={props.openWithAvailable}
            onTermUsed={props.onTermUsed}
            term={term}
          />
        }
      />
      <ActionPanel.Section>
        <AddTermAction {...props} />
        <EditTermAction
          glossaryFile={props.glossaryFile}
          openWithAvailable={props.openWithAvailable}
          onReload={props.onEditConflictReload}
          onSaved={props.onSaved}
          original={term}
        />
        <DeleteTermAction glossaryFile={props.glossaryFile} onReload={props.onDeleteReload} term={term} />
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
      </ActionPanel.Section>
    </ActionPanel>
  );
};

const fallbackTermCollator = new Intl.Collator("und", { sensitivity: "accent", usage: "search" });

const getEquivalentCounts = (terms: readonly Term[]): readonly number[] => {
  if (terms.every((term) => getEntryIdentity(term))) {
    return terms.map((term) => getEntryIdentity(term)?.equivalentCount ?? 1);
  }

  const equivalentCounts = new Array<number>(terms.length).fill(1);
  const sortedIndexes = terms
    .map((_, index) => index)
    .sort((left, right) =>
      fallbackTermCollator.compare(terms[left].term.normalize("NFC"), terms[right].term.normalize("NFC")),
    );
  for (let start = 0; start < sortedIndexes.length;) {
    let end = start + 1;
    while (
      end < sortedIndexes.length &&
      areTermsEquivalent(terms[sortedIndexes[start]].term, terms[sortedIndexes[end]].term)
    ) {
      end += 1;
    }
    for (let index = start; index < end; index += 1) {
      equivalentCounts[sortedIndexes[index]] = end - start;
    }
    start = end;
  }
  return equivalentCounts;
};

const getResultSubtitle = (term: Term, equivalentCount: number, index: number): string => {
  const identity = getEntryIdentity(term);
  if (equivalentCount < 2) {
    return "";
  }
  const preview = term.definition.replaceAll(/\s+/gu, " ").trim().slice(0, 100);
  return `Entry ${(identity?.index ?? index) + 1} · ${preview}`;
};

const getResultId = (term: Term, index: number): string => getEntryIdentity(term)?.id ?? `${index}`;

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
    // Loading removes all rows; its null callback must not erase the captured sibling.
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
  useMemo(() => status !== "missing" && isExistingGlossaryFile(glossaryFile), [glossaryFile, status]);

// Raycast snapshots preferences for the lifetime of a command. Only a new launch sees edits.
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
