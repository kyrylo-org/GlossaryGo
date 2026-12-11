# GlossaryGo

Search and update a private local YAML glossary in Raycast (macOS).

**Commands:** Search Term, Add Term, Quick Add Term, Ask Glossary (Raycast AI),
Select Glossary File, Open With, Reveal Glossary File.

**Search Term** checks names locally. Type a name, a prefix, or a few letters in order. Fuzzy matching handles
typos and skipped letters, so both `kubernwtes` and `kbrnts` find `Kubernetes`. Exact names come first, followed by
prefixes and then fuzzy matches. Clear the search to see recent terms first.

**Open With** opens the current file in TextEdit or Visual Studio Code, or reveals it in Finder. It works even if
the YAML is malformed. If the file is missing, use **Select Glossary File** to choose an existing one.

```yaml
terms:
  - term: API
    definition: Application Programming Interface
```

Root holds only `terms`; each entry only non-empty `term` and `definition`. `terms: []` is valid. Max 5 MiB, one
document, no anchors/aliases/tags. Editor validation: [glossary.schema.json](glossary.schema.json).

Without a selected file, GlossaryGo uses `glossary.yaml` in Raycast's support directory, created on first Add.

After external edits, use **Reload Glossary**.

## Privacy

GlossaryGo searches locally. **Copy Term** and **Copy Definition** put the selected text on the
system clipboard, where [Raycast Clipboard History](docs/evidence/kyr-143/verification.md) may save it.
Only a confirmed Ask Glossary request sends your question and the full glossary (max 32 KiB) to Raycast AI.
