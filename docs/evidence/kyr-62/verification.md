# Open With

[KYR-62](https://linear.app/kyrylo1/issue/KYR-62/add-standalone-open-with-command-for-the-glossary-file)

## Native Raycast verification

On December 10, 2026, the isolated **GlossaryGo Verification** development build appeared in Raycast root search
as **QA Open With**. The command showed `/private/tmp/gg-native.ExzZLe/fixtures/stale-glossary.yaml` above three
actions, in the order shown below. The screenshots and macOS accessibility data were checked during the session.
This transcript records the observed results.

| Action                     | Native result                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| Open in TextEdit           | The document window URL was `file:///private/tmp/gg-native.ExzZLe/fixtures/stale-glossary.yaml`. |
| Open in Visual Studio Code | The editor window URL was `file:///private/tmp/gg-native.ExzZLe/fixtures/stale-glossary.yaml`.   |
| Reveal in Finder           | The selected item URL was `file:///private/tmp/gg-native.ExzZLe/fixtures/stale-glossary.yaml`.   |

After closing the fixture views, the synthetic file's SHA-256 digest matched its original value.

## Automated checks

The command tests use temporary files for the default support directory, a configured directory, a legacy YAML
path and an activated file named `My glossary.yml`. Each file contains malformed YAML when the command runs.
The tests verify the exact path passed to TextEdit (`com.apple.TextEdit`), Visual Studio Code
(`com.microsoft.VSCode`) and Finder. The file contents, modification time and saved selection stay unchanged.

The tests also cover a missing file, deletion while the list is open, unavailable editors, a failed selection
lookup and errors from both editors and Finder. Missing files stay absent. Finder receives no substitute folder.
The existing contextual actions remain covered by the Search Term and Add Term tests.

Raycast lint recommends **Open with**. The manifest keeps **Open With** to match the requested command title.
