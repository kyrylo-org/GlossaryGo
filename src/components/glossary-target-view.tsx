import { Action, ActionPanel, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import { readGlossaryFilePreference } from "../glossary-repo/select-glossary-file";
import { getGlossaryTarget, type EffectiveGlossaryTarget } from "../glossary-repo/get-glossary-target";

type TargetProps = Readonly<{ children: (target: EffectiveGlossaryTarget) => ReactElement }>;

const readTarget = (): Promise<EffectiveGlossaryTarget | null> => getGlossaryTarget().catch(() => null);

const ResolveTarget = ({ children }: TargetProps): ReactElement | null => {
  const { data: target, isLoading, revalidate } = usePromise(readTarget);
  if (isLoading) {
    return null;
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
  const glossaryFile = readGlossaryFilePreference();
  return <ResolveTarget key={glossaryFile}>{children}</ResolveTarget>;
};
