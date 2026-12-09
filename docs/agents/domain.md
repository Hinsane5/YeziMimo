# Domain docs

YeziMimo keeps meeting documentation and patient-doctor consultation language
in separate contexts. Consultations are roadmap work and must pass the product's
privacy and professional-review gates before implementation or pilot use.

## Before exploring

- Read `GLOSSARY-MAP.md` when it exists, then the glossary for the context
  relevant to the task.
- Read relevant cross-context decisions in `docs/adr/`.
- Read relevant context decisions in `docs/domain/<context>/adr/`.
- If any of these files do not exist yet, **proceed silently** without treating
  their absence as a blocker. The `/domain-modeling` skill creates glossary and
  ADR files lazily when a term or decision is resolved.

## Context layout

- `meetings`: meeting capture, transcription, and notes; current code includes
  `src/lib/meetings/` and `src/app/meetings/`.
- `consultations`: future patient-doctor documentation, with distinct speaker
  attribution, access, consent/notice, retention, and professional review.

Root `GLOSSARY-MAP.md` points to:

- `docs/domain/meetings/GLOSSARY.md`
- `docs/domain/consultations/GLOSSARY.md`

Keep cross-context ADRs in `docs/adr/` and context-specific ADRs in
`docs/domain/<context>/adr/`.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal,
a hypothesis, a test name), use the term as defined in the relevant
`GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either
you're inventing language the project doesn't use (reconsider) or there's a real
gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than
silently overriding:

> _Contradicts ADR-0007 (...), but worth reopening because…_

## Product sources

The product documents in `docs/prd.md`, `docs/features.md`,
`docs/architecture.md`, and `docs/backlog.md` remain the sources for product
requirements. `docs/plans/README.md` and `AGENTS.md` govern active work scope
and coordination.
