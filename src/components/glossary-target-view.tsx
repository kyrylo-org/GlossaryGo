import { Action, ActionPanel, Detail, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import { getGlossaryTarget } from "../glossary/get-glossary-target";
import type { GlossaryTarget } from "../glossary/glossary-target";

type TargetProps = Readonly<{ children: (target: GlossaryTarget) => ReactElement }>;

const ResolveTarget = ({ children }: TargetProps): ReactElement => {
  const {
    data: target,
    isLoading,
    revalidate,
  } = usePromise(getGlossaryTarget, [], {
    onError: () => {
      // The inline retry view replaces the default toast and keeps storage errors private.
    },
  });
  if (isLoading) {
    return <Detail isLoading navigationTitle="Loading Glossary File" />;
  }
  if (!target) {
    const retry = (): void => {
      revalidate().catch(() => null);
    };
    return (
      <Detail
        actions={
          <ActionPanel>
            <Action title="Retry" onAction={retry} />
          </ActionPanel>
        }
        markdown="# Could Not Read Glossary Selection\n\nRetry to load your active Glossary File. No fallback file has been opened."
      />
    );
  }
  return children(target);
};

export const GlossaryTargetView = ({ children }: TargetProps): ReactElement => {
  const { glossaryFile } = getPreferenceValues<{ glossaryFile?: string }>();
  // Drop the old file's actions immediately, before usePromise starts the next lookup.
  return <ResolveTarget key={glossaryFile}>{children}</ResolveTarget>;
};
