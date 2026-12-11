# Clipboard privacy in Search Term

[KYR-143](https://linear.app/kyrylo1/issue/KYR-143/decide-whether-glossary-copies-should-be-concealed)

## Decision

Keep ordinary copies for **Copy Term** and **Copy Definition**. Users can retrieve copied text from Raycast
Clipboard History when it is enabled. Concealing every copy would remove that option. A private glossary file
does not make the text you copy private.

Both actions [copy the selected text](../../../src/utils/copy-with-feedback.ts) with `Clipboard.copy(content)`.
Only a successful copy moves the term to the top of recent terms and shows a success toast. If the copy fails,
GlossaryGo shows a retry message and leaves the order unchanged.

## Native Raycast on macOS

An isolated development build of Search Term used a disposable glossary. A simulated clipboard failure showed
**Definition could not be copied** and **Try again.** The list stayed in alphabetical order (Alpha, Beta, Delta, Zulu).

Copying Beta’s definition normally showed **Definition copied** and moved Beta to the top of **Recent terms first**.
In a temporary comparison build, copying Delta’s definition with `{ concealed: true }` moved Delta ahead of Beta.
Searching Raycast Clipboard History for a unique marker shared by both definitions found only Beta’s ordinary copy.
After removing that entry, the same search showed **No Results**.

## Automated coverage

The [reader tests](../../../src/search-term-reader.test.tsx) check that each action passes only the selected text
to Raycast. The [search tests](../../../src/search-term.test.tsx) cover recent terms after successful and failed copies.
The [failure tests](../../../src/action-failures.test.tsx) verify that both actions omit private error details from feedback.
