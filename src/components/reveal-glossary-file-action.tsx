import { Action, Icon, showInFinder } from "@raycast/api";
import type { ReactElement } from "react";

import { runAction } from "../utils/run-action";
import { glossaryRepository } from "../glossary/glossary-repository";

const revealGlossaryFile = async (glossaryFile: string): Promise<void> => {
  await showInFinder(glossaryRepository({ path: glossaryFile }).revealPath());
};

export const RevealGlossaryFileAction = ({ glossaryFile }: Readonly<{ glossaryFile: string }>): ReactElement => {
  return (
    <Action
      title="Reveal Glossary in Finder"
      icon={Icon.Finder}
      onAction={() => runAction(() => revealGlossaryFile(glossaryFile), "Could Not Reveal Glossary")}
    />
  );
};
