# Finder selection in Select Glossary File

[KYR-142](https://linear.app/kyrylo1/issue/KYR-142/validate-and-add-use-finder-selection-to-select-glossary-file)

## Native Raycast on macOS

On December 10, 2026, a temporary probe ran inside the Select Glossary File form. With a disposable
`valid.yaml` selected in Finder, both after mounting the form and when invoking the probe action,
`getFrontmostApplication()` reported `com.apple.finder`. Both calls to `getSelectedFinderItems()` returned
one item matching the fixture. The probe recorded only the app identifier, item count and whether the fixture
matched. The extension does not include this instrumentation.

With Chrome frontmost, the same probe reported `com.google.Chrome` and still returned one Finder item.
The action therefore checks the frontmost application before asking Finder for the selection.
With that guard in place, invoking the action outside Finder showed guidance to launch from Finder
or use the manual picker.

In the action panel, **Use Finder Selection** previewed `valid.yaml` with zero terms and left **Use This Glossary**
pending. Selecting a folder named `folder.yaml` showed the regular-file guidance. A malformed `invalid.yml`
reported a validation error on line 2. Selecting multiple items prompted for exactly one file.
In Finder column view, deselecting the files returned the current folder and triggered the folder warning.

## Automated coverage

The command tests exercise an empty selection, multiple items, a directory, unavailable Finder and a newer
picker choice superseding a delayed Finder result. They also verify the selection stays local to the form
until explicit activation, and changing the file after preview causes activation to fail on reread.
