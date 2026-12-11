/// <reference lib="dom" />

import { createElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { vi } from "vitest";
import type { Application, FileSystemItem, KeyboardShortcut } from "@raycast/api";

type ActionProps = Readonly<{
  nativeOpenWith?: boolean;
  onAction?: () => void;
  path?: string;
  shortcut?: KeyboardShortcut;
  title: string;
}>;
type ContainerProps = Readonly<{
  actions?: ReactNode;
  children?: ReactNode;
  markdown?: string;
  metadata?: ReactNode;
  navigationTitle?: string;
}>;
type FieldProps = Readonly<{
  autoFocus?: boolean;
  error?: string;
  id: string;
  onBlur?: (event: Readonly<{ target: Readonly<{ value: string }> }>) => void;
  ref?: (instance: globalThis.HTMLInputElement | globalThis.HTMLTextAreaElement | null) => void;
  onChange?: (value: string) => void;
  title?: string;
  value?: string;
}>;
type SubmitProps = Readonly<{
  onSubmit: (values: Readonly<{ definition: string; question: string; term: string }>) => unknown;
  title: string;
}>;

export const raycastApiMocks = {
  closeMainWindow: vi.fn<() => Promise<void>>().mockResolvedValue(),
  copy: vi.fn<(content: string) => Promise<void>>().mockResolvedValue(),
  showInFinder: vi.fn<() => Promise<void>>().mockResolvedValue(),
  showToast: vi.fn<(options: unknown) => Promise<void>>().mockResolvedValue(),
};

const action = ({ nativeOpenWith, onAction, path, shortcut, title }: ActionProps): ReactElement =>
  createElement(
    "button",
    {
      "data-native-open-with": nativeOpenWith ? "true" : null,
      "data-path": path,
      "data-shortcut": shortcut ? JSON.stringify(shortcut) : null,
      onClick: onAction,
      type: "button",
    },
    title,
  );

const actionPanel = ({ children }: ContainerProps): ReactElement => createElement("div", {}, children);

const getFieldValue = (id: string): string => {
  const field = globalThis.document.querySelector(`[data-testid="${id}"]`);
  if (field === null) {
    return "";
  }
  if (!(field instanceof globalThis.HTMLInputElement) && !(field instanceof globalThis.HTMLTextAreaElement)) {
    throw new TypeError(`Missing ${id} form field.`);
  }
  return field.value;
};

const submitForm = ({ onSubmit, title }: SubmitProps): ReactElement =>
  createElement(
    "button",
    {
      onClick: () => {
        Promise.resolve(
          onSubmit({
            definition: getFieldValue("definition"),
            question: getFieldValue("question"),
            term: getFieldValue("term"),
          }),
        ).catch(() => null);
      },
      type: "button",
    },
    title,
  );

const renderField = (element: "input" | "textarea", props: FieldProps): ReactElement =>
  createElement(
    "label",
    {},
    props.title,
    createElement(element, {
      autoFocus: props.autoFocus,
      "data-testid": props.id,
      onBlur: props.onBlur,
      onChange: (event: Readonly<{ target: Readonly<{ value: string }> }>) => props.onChange?.(event.target.value),
      ref: props.ref,
      value: props.value,
    }),
    props.error ? createElement("span", { role: "alert" }, props.error) : null,
  );

const PushAction = ({ shortcut, target, title }: ActionProps & Readonly<{ target: ReactNode }>): ReactElement => {
  const [opened, setOpened] = useState(false);
  return createElement(
    "div",
    {},
    action({ onAction: () => setOpened(true), shortcut, title }),
    opened ? createElement("div", {}, target, action({ onAction: () => setOpened(false), title: "Back" })) : null,
  );
};

export const Keyboard = {
  Shortcut: {
    Common: {
      Edit: { key: "e", modifiers: ["cmd"] },
      New: { key: "n", modifiers: ["cmd"] },
      Refresh: { key: "r", modifiers: ["cmd"] },
    },
  },
};

export const Action = Object.assign(action, {
  OpenWith: (props: ActionProps): ReactElement => action({ ...props, nativeOpenWith: true }),
  Push: PushAction,
  Style: { Destructive: "destructive" },
  SubmitForm: submitForm,
});
export const ActionPanel = Object.assign(actionPanel, { Section: actionPanel });
export const Detail = ({
  actions,
  isLoading,
  markdown,
  metadata,
  navigationTitle,
}: ContainerProps & Readonly<{ isLoading?: boolean }>): ReactElement =>
  createElement(
    "section",
    { "data-loading": isLoading },
    createElement("h1", {}, navigationTitle),
    createElement("pre", {}, markdown),
    metadata,
    actions,
  );
export const Form = Object.assign(
  ({ actions, children }: ContainerProps): ReactElement => createElement("section", {}, children, actions),
  {
    Description: ({ text, title }: Readonly<{ text: string; title?: string }>): ReactElement =>
      createElement("p", {}, title ? createElement("strong", {}, title) : null, text),
    FilePicker: ({
      error,
      id,
      onChange,
      title,
      value,
    }: Readonly<{
      error?: string;
      id: string;
      onChange: (value: string[]) => void;
      title: string;
      value: string[];
    }>): ReactElement =>
      createElement(
        "label",
        {},
        title,
        createElement("input", {
          "data-testid": id,
          onChange: (event: Readonly<{ target: Readonly<{ value: string }> }>) =>
            onChange(event.target.value ? [event.target.value] : []),
          value: value[0] ?? "",
        }),
        error ? createElement("span", { role: "alert" }, error) : null,
      ),
    TextArea: (props: FieldProps): ReactElement => renderField("textarea", props),
    TextField: (props: FieldProps): ReactElement => renderField("input", props),
  },
);
export const Icon = {
  Checkmark: "checkmark",
  CodeBlock: "code-block",
  Document: "document",
  Finder: "finder",
  Pencil: "pencil",
  Plus: "plus",
};
export const launchCommand = vi.fn<(options: unknown) => Promise<void>>().mockResolvedValue();
export const LaunchType = { UserInitiated: "userInitiated" };
export const Toast = { Style: { Failure: "failure", Success: "success" } };
export const closeMainWindow = raycastApiMocks.closeMainWindow;
export const getFrontmostApplication = vi.fn<() => Promise<Application>>().mockResolvedValue({
  bundleId: "com.apple.finder",
  name: "Finder",
  path: "/System/Library/CoreServices/Finder.app",
});
export const getSelectedFinderItems = vi.fn<() => Promise<FileSystemItem[]>>().mockResolvedValue([]);
export const getApplications = vi.fn<() => Promise<Application[]>>().mockResolvedValue([]);
export const getPreferenceValues = vi.fn<() => { glossaryFile?: string }>().mockReturnValue({});
export const open = vi.fn<(target: string, application?: Application | string) => Promise<void>>().mockResolvedValue();
export const openExtensionPreferences = vi.fn<() => Promise<void>>().mockResolvedValue();
export const showInFinder = raycastApiMocks.showInFinder;
export const showToast = raycastApiMocks.showToast;

const localStorage = new Map<string, string>();
export const LocalStorage = {
  clear: vi.fn<() => Promise<void>>().mockImplementation(() => {
    localStorage.clear();
    return Promise.resolve();
  }),
  getItem: vi
    .fn<(key: string) => Promise<string | undefined>>()
    .mockImplementation((key) => Promise.resolve(localStorage.get(key))),
  setItem: vi.fn<(key: string, value: string) => Promise<void>>().mockImplementation((key, value) => {
    localStorage.set(key, value);
    return Promise.resolve();
  }),
};

export const Clipboard = { copy: raycastApiMocks.copy };
export const Alert = { ActionStyle: { Cancel: "cancel", Destructive: "destructive" } };
export const confirmAlert = vi.fn<(options: unknown) => Promise<boolean>>().mockResolvedValue(false);
export const environment = {
  assetsPath: "assets",
  canAccess: vi.fn<(_value: unknown) => boolean>().mockReturnValue(true),
  extensionName: "glossarygo",
  supportPath: "/tmp/glossarygo-support",
};
export const AI = { ask: vi.fn<(_prompt: string, _options: unknown) => Promise<string>>() };
const pop = vi.fn<() => void>();
export const useNavigation = (): { pop: () => void } => ({ pop });

// Models native host selection from mounted rows, including its loading reset.
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/refs -- Synchronize the synthetic native host with mounted result DOM. */
const ListContainer = ({
  children,
  isShowingDetail,
  onSearchTextChange,
  onSelectionChange,
  searchBarPlaceholder,
  searchText,
  selectedItemId,
}: ContainerProps &
  Readonly<{
    isShowingDetail: boolean;
    onSearchTextChange: (value: string) => void;
    onSelectionChange?: (id: string | null) => void;
    searchBarPlaceholder?: string;
    searchText: string;
    selectedItemId?: string;
    // eslint-disable-next-line max-lines-per-function
  }>): ReactElement => {
  const container = useRef<globalThis.HTMLElement>(null);
  const [nativeSelection, setNativeSelection] = useState<string | null>(null);
  useEffect(() => {
    const ids: string[] = [];
    container.current?.querySelectorAll<globalThis.HTMLElement>("article").forEach((row) => {
      if (row.dataset.entryId) {
        ids.push(row.dataset.entryId);
      }
    });
    const candidate = selectedItemId ?? nativeSelection;
    const next = candidate && ids.includes(candidate) ? candidate : (ids[0] ?? null);
    if (next !== nativeSelection) {
      setNativeSelection(next);
      onSelectionChange?.(next);
    }
  }, [children, nativeSelection, onSelectionChange, selectedItemId]);
  return createElement(
    "main",
    {
      "data-selected-item-id": nativeSelection,
      "data-showing-detail": isShowingDetail,
      onClick: (event: Readonly<{ target: globalThis.EventTarget | null }>) => {
        if (event.target instanceof globalThis.Element) {
          const id = event.target.closest<globalThis.HTMLElement>("article")?.dataset.entryId;
          if (id) {
            setNativeSelection(id);
            onSelectionChange?.(id);
          }
        }
      },
      ref: container,
    },
    createElement("input", {
      "aria-label": "Search terms",
      onChange: (event: Readonly<{ target: Readonly<{ value: string }> }>) => onSearchTextChange(event.target.value),
      placeholder: searchBarPlaceholder,
      value: searchText,
    }),
    children,
  );
};

/* eslint-enable react-hooks/set-state-in-effect, react-hooks/refs */
const listSection = ({ children, title }: ContainerProps & Readonly<{ title?: string }>): ReactElement =>
  createElement("section", {}, title ? createElement("h2", {}, title) : null, children);
const listItem = ({
  actions,
  detail,
  title,
  subtitle,
  id,
}: ContainerProps & Readonly<{ detail: ReactNode; title: string; subtitle?: string; id?: string }>): ReactElement =>
  createElement(
    "article",
    { "aria-label": title, "data-entry-id": id, "data-testid": "result" },
    title,
    subtitle ? createElement("span", { "data-testid": "subtitle" }, subtitle) : null,
    detail,
    actions,
  );
const listDetail = Object.assign(
  ({ markdown, metadata }: ContainerProps & Readonly<{ metadata?: ReactNode }>): ReactElement =>
    createElement("div", {}, createElement("pre", { "data-testid": "preview" }, markdown), metadata),
  {
    Metadata: Object.assign(actionPanel, {
      Label: ({ text, title }: Readonly<{ text?: string; title: string }>): ReactElement =>
        createElement("div", {}, createElement("span", {}, title), createElement("span", {}, text)),
    }),
  },
);
export const List = Object.assign(ListContainer, {
  EmptyView: ({
    actions,
    description,
    title,
  }: ContainerProps & Readonly<{ description?: string; title: string }>): ReactElement =>
    createElement("section", {}, createElement("h2", {}, title), description, actions),
  Item: Object.assign(listItem, { Detail: listDetail }),
  Section: listSection,
});
