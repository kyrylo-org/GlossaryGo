import { useState, type ReactElement } from "react";

import { isExistingGlossaryFile } from "../../glossary-repo/glossary-paths";
import { StandaloneAddTermConfirmation } from "./standalone-add-term-confirmation";
import { TermForm } from "../../components/term-form";
import { GlossaryTargetView } from "../../components/glossary-target-view";
import type { GlossaryTarget } from "../../glossary/glossary-target";
import type { Term } from "../../glossary/glossary-types";

const AddTermCommand = ({ glossaryTarget }: Readonly<{ glossaryTarget: GlossaryTarget }>): ReactElement => {
  const [savedTerm, setSavedTerm] = useState<Term | null>(null);
  if (savedTerm) {
    return <StandaloneAddTermConfirmation savedTerm={savedTerm} onAddAnother={() => setSavedTerm(null)} />;
  }

  return (
    <TermForm
      createParent={glossaryTarget.createParent}
      focusTermOnMount
      glossaryFile={glossaryTarget.path}
      openWithAvailable={isExistingGlossaryFile(glossaryTarget.path)}
      mode="add"
      onSaved={setSavedTerm}
      submitTitle="Save Term"
    />
  );
};

export default function Command(): ReactElement {
  return (
    <GlossaryTargetView>{(target) => <AddTermCommand key={target.path} glossaryTarget={target} />}</GlossaryTargetView>
  );
}
