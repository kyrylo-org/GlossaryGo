# GlossaryGo

Search and update a private local YAML glossary in Raycast (macOS).

**Commands:** Search Term (prefix match on names), Add Term, Quick Add Term, Ask Glossary (Raycast AI),
Select Glossary File, Reveal Glossary File.

```yaml
terms:
  - term: API
    definition: Application Programming Interface
```

Root holds only `terms`; each entry only non-empty `term` and `definition`. `terms: []` is valid. Max 5 MiB, one
document, no anchors/aliases/tags. Editor validation: [glossary.schema.json](glossary.schema.json).

Without a selected file, GlossaryGo uses `glossary.yaml` in Raycast's support directory, created on first Add.

**Privacy:** glossary content stays on device. Only a confirmed Ask Glossary request sends your question and the full
glossary (max 32 KiB) to Raycast AI. After external edits, use **Reload Glossary**.
