import { Action, Icon, showInFinder } from "@raycast/api";
import type { ReactElement } from "react";

import { runAction } from "../utils/run-action";
import { isExistingGlossaryFile, resolveRevealGlossaryPath } from "../glossary-repo/glossary-paths";

export const OpenGlossaryFileAction = ({
  glossaryFile,
  isAvailable = isExistingGlossaryFile(glossaryFile),
}: Readonly<{ glossaryFile: string; isAvailable?: boolean }>): ReactElement | null => {
  if (!isAvailable) {
    return null;
  }

  // eslint-disable-next-line @raycast/prefer-title-case -- The macOS Open With label includes an ellipsis.
  return <Action.OpenWith title="Open Glossary With…" path={glossaryFile} />;
};

const revealGlossaryFile = async (glossaryFile: string): Promise<void> => {
  await showInFinder(resolveRevealGlossaryPath(glossaryFile));
};

export const GlossaryFileActions = ({
  glossaryFile,
  openWithAvailable,
}: Readonly<{ glossaryFile: string; openWithAvailable?: boolean }>): ReactElement => {
  return (
    <>
      <Action
        title="Reveal Glossary in Finder"
        icon={Icon.Finder}
        onAction={() => runAction(() => revealGlossaryFile(glossaryFile), "Could Not Reveal Glossary")}
      />
      <OpenGlossaryFileAction glossaryFile={glossaryFile} isAvailable={openWithAvailable} />
    </>
  );
};
