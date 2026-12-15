import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState, type ReactElement } from "react";

import { openSelectionWithFeedback } from "../utils/open-glossary-selection";
import { runAction } from "../utils/run-action";
import { glossaryRepo } from "../glossary-repo/glossary-repo";
import { GlossaryError } from "../glossary/glossary-error";
import type { Term } from "../glossary/glossary-types";
import { OpenGlossaryFileAction } from "./open-glossary-file-action";
import { RevealGlossaryFileAction } from "./reveal-glossary-file-action";
import { termFromValues, validateTermField } from "./term-form-logic";

export type TermFormProps = Readonly<{
  glossaryFile: string;
  openWithAvailable?: boolean;
  onSaved: (term: Term) => void | Promise<void>;
}> &
  (
    | Readonly<{
        createParent?: boolean;
        focusTermOnMount?: boolean;
        initialTerm?: string;
        mode: "add";
        submitTitle?: string;
      }>
    | Readonly<{ mode: "edit"; onReload: () => Promise<void>; original: Term }>
  );

const showPostSaveFailure = async (): Promise<void> => {
  await showToast({
    message: "The term was saved, but Search Term could not be refreshed. Reopen the command to reload it.",
    style: Toast.Style.Failure,
    title: "Term Saved",
  });
};

const showEditConflict = async (message: string, onReload: () => Promise<void>): Promise<void> => {
  await showToast({
    message: `${message} Current results must be reloaded before editing again. Your entered values remain in this form.`,
    primaryAction: {
      onAction: () => runAction(onReload, "Failed to Reload Glossary"),
      title: "Reload Glossary",
    },
    style: Toast.Style.Failure,
    title: "Glossary Changed",
  });
};

const showSaveFailure = async (props: TermFormProps, error: unknown): Promise<void> => {
  if (
    props.mode === "edit" &&
    error instanceof GlossaryError &&
    (error.code === "stale-term" || error.code === "file-changed")
  ) {
    return showEditConflict(error.message, props.onReload);
  }
  await showToast({
    message: error instanceof GlossaryError ? error.message : "The glossary file could not be saved. Try again.",
    primaryAction: { onAction: openSelectionWithFeedback, title: "Select Glossary File" },
    style: Toast.Style.Failure,
    title: "Could Not Save Term",
  });
};

const saveTerm = async (props: TermFormProps, term: Term): Promise<void> => {
  const glossary = glossaryRepo({
    createParent: props.mode === "add" && props.createParent === true,
    path: props.glossaryFile,
  });
  if (props.mode === "add") {
    await glossary.add(term);
  } else {
    await glossary.edit(props.original, term);
  }
};

type TermFormModel = Pick<ReturnType<typeof useForm<Term>>, "handleSubmit" | "itemProps"> &
  Readonly<{ isSubmitting: boolean }>;

const useTermForm = (props: TermFormProps): TermFormModel => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const { handleSubmit, itemProps } = useForm<Term>({
    initialValues: props.mode === "edit" ? props.original : { definition: "", term: props.initialTerm ?? "" },
    onSubmit: async (values) => {
      if (submitting.current) {
        return false;
      }
      submitting.current = true;
      setIsSubmitting(true);
      try {
        const term = termFromValues(values);
        try {
          await saveTerm(props, term);
        } catch (error: unknown) {
          await showSaveFailure(props, error).catch(() => null);
          // Released only on failure: resubmitting a saved term would add it twice.
          submitting.current = false;
          return false;
        }

        await showToast({
          style: Toast.Style.Success,
          title: props.mode === "add" ? "Term Added" : "Term Updated",
        }).catch(() => null);
        try {
          await props.onSaved(term);
        } catch {
          await showPostSaveFailure();
        }
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    validation: {
      term: (value) => validateTermField("term", value ?? ""),
      // eslint-disable-next-line sort-keys
      definition: (value) => validateTermField("definition", value ?? ""),
    },
  });
  return { handleSubmit, isSubmitting, itemProps };
};

export const TermForm = (props: TermFormProps): ReactElement => {
  const model = useTermForm(props);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm<Term>
            title={props.mode === "add" ? (props.submitTitle ?? "Add Term") : "Update Term"}
            icon={props.mode === "add" ? Icon.Plus : Icon.Pencil}
            onSubmit={model.handleSubmit}
          />
          <ActionPanel.Section>
            <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
            <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
          </ActionPanel.Section>
        </ActionPanel>
      }
      enableDrafts={false}
      isLoading={model.isSubmitting}
      navigationTitle={props.mode === "add" ? "Add Term" : "Edit Term"}
    >
      <Form.TextField
        autoFocus={props.mode === "add" && props.focusTermOnMount === true}
        title="Term"
        {...model.itemProps.term}
      />
      <Form.TextArea title="Definition" {...model.itemProps.definition} />
      <Form.Description title="Glossary File" text={props.glossaryFile} />
    </Form>
  );
};
