# Damba v2 → 9/10 — Phase Plans

> **⚠ Stratégie active : Option C — split en `@damba/*` (public) + `@enumeria/*` (privé).**
> Voir [`../internal/STRATEGY_OPTION_C.md`](../internal/STRATEGY_OPTION_C.md) pour le détail.
> L'ordre d'exécution est désormais : **Phase 0 → 1A-1B → Phase 6 (split) → 1C-1D, 2, 3, 4, 5**.

Detailed working docs for each phase of the upgrade. Read top-to-bottom or jump to the active phase.

| # | Phase | Focus | Time | Score impact |
|---|---|---|---|---|
| 0 | [Stabilize](./PHASE_0_STABILIZE.md) | Fix source/dist duality, build matrix, gitignore dist | 1 session | Packaging 6 → 8 |
| 1 | [Type safety overhaul](./PHASE_1_TYPE_SAFETY.md) | Replace `any` with real generics across DEvent, SPS, DAO, sockets, policies | 4 sessions | Type safety 5 → 9, DX 8 → 9 |
| 2 | [De-static](./PHASE_2_DESTATIC.md) | Remove static singletons; per-app registries, DAO, shutdown | 3 sessions | Testability 5 → 8; Realtime/Queues/DB 8 → 9 |
| 3 | [Decompose `IAppConfig`](./PHASE_3_CONFIG.md) | Split config into focused modules + `defineAppConfig()` helper | 1 session | DX 8 → 9 |
| 4 | [Documentation deep-dive](./PHASE_4_DOCS.md) | Per-subsystem READMEs + recipes + docs index + docs:check | 2 sessions | Documentation 7 → 9 |
| 5 | [Cleanup & polish](./PHASE_5_CLEANUP.md) | Folder casing, dead code, version bump, changelog | 1 session | Perceived quality |
| 6 | [Split en `@damba/*` + `@enumeria/*`](../internal/STRATEGY_OPTION_C.md) | Découper le framework du SaaS, publier `damba-framework` sur npm | 2-3 semaines | Discipline d'API, validation externe |

## Sequencing (avec Option C)

```
Phase 0 (stabilize)
   ↓
Phase 1A-1B (DEvent + SPS typed)
   ↓
Phase 6 — Split @damba/* / @enumeria/*   ◄── nouvelle phase clé
   ↓
Phase 1C-1D + Phase 2 + Phase 3   (appliqués package par package)
   ↓
Phase 4 (docs par package)
   ↓
Phase 5 (cleanup final)
   ↓
Publication damba-framework sur npm
```

- Phase 0 unblocks everything.
- Phase 1A-1B (typer DEvent + SPS) doit précéder le split — les types sont la spec du split.
- **Phase 6 est le pivot** : on découpe avant de continuer à refactorer, pour ne pas refactorer deux fois.
- Phase 1C-1D, 2, 3 s'appliquent ensuite à chaque package indépendamment.
- Phase 4 (docs) est faite par package, pas en un README monolithique.
- Phase 5 est le polish final avant publication.

## How we work each session

1. Open the phase file, find the next unchecked task.
2. Open the files it touches.
3. Apply the smallest atomic change for that task.
4. Run `npm run check` (typecheck + format + lint).
5. Commit with the task ID, e.g. `damba(phase-1): type DEvent generics (1A.1)`.
6. Tick the checkbox in the phase file.

## Tracking

The top-level `../internal/PLAN_9_OF_10.md` (or `../../../PLAN_9_OF_10.md` until Phase 4 moves it) holds the live status board. Each phase file holds the detailed task list.
