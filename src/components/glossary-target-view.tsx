import { Action, ActionPanel, Detail, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import { getGlossaryTarget, type EffectiveGlossaryTarget } from "../glossary-repo/get-glossary-target";

type TargetProps = Readonly<{ children: (target: EffectiveGlossaryTarget) => ReactElement }>;

const readTarget = (): Promise<EffectiveGlossaryTarget | null> => getGlossaryTarget().catch(() => null);

const ResolveTarget = ({ children }: TargetProps): ReactElement => {
  const { data: target, isLoading, revalidate } = usePromise(readTarget);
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
  return <ResolveTarget key={glossaryFile}>{children}</ResolveTarget>;
};
