# GlossaryGo

Search and update a private local YAML glossary in Raycast (macOS).

**Commands:** Search Term, Add Term, Quick Add Term, Ask Glossary (Raycast AI),
Select Glossary File, Open With, Reveal Glossary File.

**Search Term** checks names locally. Type a name, a prefix, or a few letters in order. Fuzzy matching handles
typos and skipped letters, so both `kubernwtes` and `kbrnts` find `Kubernetes`. Exact names come first, followed by
prefixes and then fuzzy matches. Clear the search to see recent terms first.

Definitions and **Ask Glossary** answers appear as plain text. Markdown punctuation stays visible.
Links and images stay as text. Copying or editing a definition uses the original text.

**Open With** opens the current file in TextEdit or Visual Studio Code, or reveals it in Finder. It works even if
the YAML is malformed. If the file is missing, use **Select Glossary File** to choose an existing one.

```yaml
terms:
  - term: API
    definition: Application Programming Interface
```

Root holds only `terms`; each entry only non-empty `term` and `definition`. `terms: []` is valid; otherwise `terms` must be a
block list (`- term: ...`), not `terms: [...]`. Max 5 MiB, one document, no anchors/aliases/tags. Editor validation: [glossary.schema.json](glossary.schema.json).

To start a new glossary, save your first entry with **Add Term** or **Quick Add Term**. With no file configured,
GlossaryGo creates `glossary.yaml` in Raycast's support directory. Use **Select Glossary File** to activate an
existing `.yaml` or `.yml` file.

After external edits, use **Reload Glossary**.

## Privacy

GlossaryGo searches locally. **Copy Term** and **Copy Definition** put the selected text on the
system clipboard, where [Raycast Clipboard History](https://manual.raycast.com/clipboard-history) may save it.
Only a confirmed Ask Glossary request sends your question and the full glossary (max 32 KiB) to Raycast AI.
