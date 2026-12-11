import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState, type ReactElement } from "react";

import { openSelectionWithFeedback } from "../utils/open-glossary-selection";
import { runAction } from "../utils/run-action";
import { saveGlossaryChange } from "../glossary/save-glossary-change";
import type { Term } from "../utils/types";
import { OpenGlossaryFileAction } from "./open-glossary-file-action";
import { RevealGlossaryFileAction } from "./reveal-glossary-file-action";
import {
  getInitialTerm,
  runTermFormSubmission,
  type TermFormErrors,
  type TermFormValues,
  validateTermField,
} from "./term-form-logic";

export type TermFormProps = Readonly<{
  glossaryFile: string;
  openWithAvailable?: boolean;
  onSaved: (term: Term) => Promise<void>;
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

const showSaveFailure = async (message: string): Promise<void> => {
  await showToast({
    message,
    primaryAction: { onAction: openSelectionWithFeedback, title: "Select Glossary File" },
    style: Toast.Style.Failure,
    title: "Could Not Save Term",
  });
};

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

type SubmitTermFormOptions = Readonly<{
  onErrors: (errors: TermFormErrors) => void;
  onSubmittingChange: (isSubmitting: boolean) => void;
  props: TermFormProps;
  submitting: { current: boolean };
  values: TermFormValues;
}>;

const submitTermForm = async (options: SubmitTermFormOptions): Promise<boolean> => {
  const { props } = options;
  return runTermFormSubmission({
    ...(props.mode === "add"
      ? { mode: "add" as const, ...(props.createParent === true ? { createParent: true } : {}) }
      : { mode: "edit" as const, original: props.original }),
    glossaryFile: props.glossaryFile,
    onEditConflict: async (message: string): Promise<void> => {
      if (props.mode === "edit") {
        await showEditConflict(message, props.onReload);
      }
    },
    onErrors: options.onErrors,
    onPostSaveFailure: showPostSaveFailure,
    onSaveFailure: showSaveFailure,
    onSaveSuccess: async () => {
      await showToast({ style: Toast.Style.Success, title: props.mode === "add" ? "Term Added" : "Term Updated" });
    },
    onSaved: props.onSaved,
    onSubmittingChange: options.onSubmittingChange,
    saveChange: saveGlossaryChange,
    submitting: options.submitting,
    values: options.values,
  });
};

type TermFormModel = Pick<ReturnType<typeof useForm<TermFormValues>>, "handleSubmit" | "itemProps"> &
  Readonly<{ isSubmitting: boolean }>;

const useTermForm = (props: TermFormProps): TermFormModel => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const { handleSubmit, itemProps, setValidationError } = useForm<TermFormValues>({
    initialValues: getInitialTerm(props),
    onSubmit: (values) =>
      submitTermForm({
        onErrors: (errors) => {
          setValidationError("term", errors.term);
          setValidationError("definition", errors.definition);
        },
        onSubmittingChange: setIsSubmitting,
        props,
        submitting,
        values,
      }),
    validation: {
      term: (value) => validateTermField("term", value ?? ""),
      // Validation order follows the fields so submission focuses Term before Definition.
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
          <Action.SubmitForm<TermFormValues>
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
