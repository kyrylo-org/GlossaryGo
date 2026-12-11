# Glossary file commands in Raycast

[KYR-61](https://linear.app/kyrylo1/issue/KYR-61/remove-standalone-create-glossary-file-command)

Commit `5482a1a` introduced **Create Glossary File**. Commit `95cbf15` replaced it with **Select Glossary File**
and kept the `create-glossary-file` ID for existing aliases. Recovery actions also use that ID to open the selector.

On December 10, 2026, the installed development manifest and Raycast root search both showed **Select Glossary File**
and **Reveal Glossary File**. Searching for **Create Glossary File** returned only matching files, including source
files and screenshots. There was no standalone command or stale registration to remove. KYR-47 was canceled, so
**Reveal Glossary File** and the in-context Finder actions remain available.

The removed creation helper had no callers outside its own tests. **Add Term** and **Quick Add Term** create a
missing file through `saveGlossaryChange`. The command tests cover the selector's manifest entry and verify that
the first **Add Term** save creates the default glossary without changing the stored file selection.
