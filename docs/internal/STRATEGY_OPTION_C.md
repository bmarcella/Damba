# Stratégie — Option C : Damba Core + Damba SaaS

**Décision prise le 2026-05-19.**

Damba devient deux choses, clairement séparées :

1. **`damba-framework`** — framework open-source, publié sur npm, utilisable par n'importe qui.
2. **`@enumeria/*`** — la couche SaaS (entités Project/App/Module, agents IA, workers métier, UI codegen). Privée, propre au produit.

`damba-framework` ignore tout du concept de "Project", "Application", "Organization". Il ne connaît que des **tenants opaques** (chaînes de caractères).

`@enumeria/*` consomme `damba-framework` comme n'importe quel autre utilisateur — sans privilège, sans hack, sans API cachée.

---

## Pourquoi ce choix

| Bénéfice | Conséquence |
|---|---|
| Discipline d'API | Tu ne peux plus mettre de "magic" dans Damba pour faire marcher Enumeria. Si Enumeria en a besoin, c'est que `damba-framework` doit l'exposer proprement à tout le monde. |
| Validation externe | Publier sur npm = recevoir des issues d'inconnus. C'est le seul moyen de transformer Damba d'un *framework de Bruno* en *vrai framework*. |
| Modularité forcée | La séparation force la décomposition. Plus de god-objects, plus de couplages cachés. |
| Évolution indépendante | Enumeria peut itérer vite sans casser Damba ; Damba peut publier des majors sans bloquer Enumeria. |

**Coût :** ~2 à 3 semaines de travail de refactor + discipline continue pour ne pas re-coupler par paresse.

---

## La ligne de séparation

**Règle d'or :** *Damba Core connaît "tenant : string". Il ne connaît pas "Project", "Application", "Organization".*

### Ce qui va dans `damba-framework` et sous-packages

```
damba-framework              # primitives du framework
├── DEvent
├── createService
├── DambaApp / Damba.start
├── IAppConfig (générique)
├── ServiceProviderIndex / IModule
├── Routes (DambaRoute)
├── Auto-docs (DambaRouteDoc)
└── Lifecycle (process handlers, shutdown)

@damba/errors            # hiérarchie d'erreurs
@damba/dao               # DambaRepository, DambaTypeOrm (générique sur DataSource)
@damba/policies          # applyPolicies, policyMiddleware
@damba/queues            # BullMQ + AsyncLocalStorage + sharding
@damba/sockets           # DambaIO + SocketRegistry
@damba/auth              # AuthMiddleware (générique JWT/session)
@damba/mail              # MailService
@damba/zod               # validators helper (optionnel)
@damba/ui                # auto-docs UI (Swagger-like)
```

### Ce qui reste dans le monorepo Enumeria (privé)

```
packages/enumeria-core           # entités du SaaS
├── Organization, OrgMember, Role
├── Project, Application, Module
├── AppServices, Behaviors, Middleware, Policy
├── User, Invitation
└── (toutes les entités de packages/database/src/entities)

packages/enumeria-agents         # le module IA
├── AgentModule
├── AI services (chat, retrieval, tools)
└── Langchain wiring

packages/enumeria-tenant         # la couche multi-tenant spécifique
├── tenant onboarding
├── tenant-aware DAO scoping
├── tenant-aware query helpers
└── tenant lifecycle

packages/enumeria-workers        # workers BullMQ métier
├── create-entity, update-entity
├── create-project
└── run-agent

packages/enumeria-codegen        # génération de code (CLI + runtime)
├── DambaCli (existant)
└── prompt-to-app pipeline

ui/damba                         # frontend
api                              # serveur Express qui compose tout
```

### Le test critique de la séparation

Pour chaque module de `damba-framework`, pose-toi : **est-ce que ce module a besoin de savoir ce qu'est un "Project" ?**

- Si oui → le module n'est **pas** dans core. Il est dans Enumeria.
- Si non → il peut être dans core.

Exemple :
- `DambaRepository.DSave(User, ...)` ne connaît pas l'utilisateur. ✅ Core.
- Un middleware "checkProjectAccess" qui lit `Project` de la DB. ❌ Enumeria.
- `runWithQueueContext({ keyPrefix: tenantId })` où `tenantId` est juste un string. ✅ Core.
- Une fonction qui "trouve le tenant à partir de l'orgId de l'utilisateur". ❌ Enumeria.

---

## Architecture cible

```
┌──────────────────────────────────────────────────────────────┐
│                        Enumeria API                          │
│  (api/src/index.ts — compose everything)                     │
└──────────────────────────────────────────────────────────────┘
                          │
       ┌──────────────────┼──────────────────┐
       ▼                  ▼                  ▼
┌────────────┐    ┌────────────────┐   ┌─────────────────┐
│  @damba/*  │    │  @enumeria/*   │   │   external deps │
│  (public)  │    │   (privé)       │   │  (typeorm, etc) │
└────────────┘    └────────────────┘   └─────────────────┘
       │                  │
       │                  ▼
       │          ┌──────────────┐
       └─────────▶│  damba-framework │
                  │  consumed as │
                  │  any user    │
                  └──────────────┘
```

**Test architectural :** *Si je désinstalle `@enumeria/*`, est-ce que `damba-framework` continue de marcher comme framework générique ?* Réponse attendue : **oui, sans modification.**

---

## Plan d'exécution

### Étape S1 — Tracer la frontière sans déplacer de code (1 jour)

Avant tout split, fais un audit. Crée `docs/internal/BOUNDARY_AUDIT.md` :

| Fichier | Catégorie | Justification |
|---|---|---|
| `common/Damba/v2/service/DambaService.ts` | core | ne connaît rien d'Enumeria |
| `common/Damba/v2/auth/DambaGoogleAuth.ts` | core (`@damba/auth`) | générique OAuth |
| `api/src/services/Projects/` | enumeria | concept métier |
| `api/src/services/Auth/` | enumeria | utilise core auth + entités Enumeria |
| ... | ... | ... |

Une ligne par fichier. Si tu hésites → marque "à clarifier". Cette liste devient la spec du refactor.

### Étape S2 — Créer la structure de packages (1 jour)

Mets en place le squelette **sans encore déplacer de fichiers** :

```
enumeria/
├── packages/
│   ├── damba-core/             # vide pour l'instant
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   ├── damba-dao/
│   ├── damba-errors/
│   ├── damba-policies/
│   ├── damba-queues/
│   ├── damba-sockets/
│   ├── damba-auth/
│   ├── damba-mail/
│   ├── enumeria-core/          # squelette
│   ├── enumeria-agents/
│   ├── enumeria-tenant/
│   ├── enumeria-workers/
│   └── enumeria-codegen/
├── api/
├── ui/damba/
└── package.json (workspace root)
```

Mets en place **npm workspaces** ou **pnpm workspaces** au niveau racine :

```json
{
  "name": "enumeria-monorepo",
  "private": true,
  "workspaces": ["packages/*", "api", "ui/damba", "workers"]
}
```

Chaque package a son `package.json` avec :

```json
{
  "name": "damba-framework",
  "version": "0.1.0",
  "main": "./dist/index.cjs",
  "types": "./dist/index.d.ts",
  "exports": { ... },
  "scripts": {
    "build": "tsup",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  }
}
```

### Étape S3 — Déplacer `damba-framework` (3 jours)

Migre **uniquement** ce qui est dans `common/Damba/v2/` et qui passe le test "ne connaît pas Enumeria".

Ordre recommandé :

1. `@damba/errors` (zéro dépendances internes) — 0.5 jour.
2. `@damba/policies` (dépend de errors) — 0.5 jour.
3. `@damba/dao` (TypeORM wrapper) — 1 jour.
4. `@damba/queues` (BullMQ + ALS) — 0.5 jour.
5. `@damba/sockets` (Socket.io) — 0.5 jour.
6. `@damba/auth`, `@damba/mail` — 0.5 jour combiné.
7. `damba-framework` (DambaApp, routes, services, DEvent) — 1 jour.

À chaque déplacement :
- `git mv` pour préserver l'historique.
- Adapter les imports internes.
- Mettre à jour `package.json` (deps).
- `npm run typecheck` doit passer dans le package.

Garde `common/Damba/v2/` comme alias de re-export temporaire pour ne pas casser `api/` :

```ts
// common/Damba/v2/index.ts (transitionnel)
export * from 'damba-framework';
export * from '@damba/dao';
// etc.
```

### Étape S4 — Déplacer Enumeria-specific dans `packages/enumeria-*` (3 jours)

Cible :

1. `packages/database/src/entities/` → `packages/enumeria-core/src/entities/`.
2. `packages/validators/` → `packages/enumeria-core/src/validators/`.
3. `packages/policies/` (votre package policies métier) → `packages/enumeria-core/src/policies/`.
4. `api/src/AgentModule/` → `packages/enumeria-agents/`.
5. `workers/src/workers/` → `packages/enumeria-workers/`.
6. La couche tenant (le middleware qui résout l'org/projet à partir des headers) → `packages/enumeria-tenant/`.

Note : `api/src/services/` **reste** dans `api/`. C'est la composition finale, propre à l'app.

### Étape S5 — Réécrire `api/src/index.ts` avec les nouveaux imports (1 jour)

```ts
import Damba from 'damba-framework';
import { DambaRepository } from '@damba/dao';
import { runWithQueueContext } from '@damba/queues';
import { indexModule } from './services';
import { AgentModule } from '@enumeria/agents';
import { tenantMiddleware } from '@enumeria/tenant';
import { AppConfig } from './config/app.config';

await Damba.start({
  modules: [indexModule, AgentModule],
  AppConfig,
  // ...
});
```

À ce stade, `common/Damba/v2/` peut être **supprimé**. Tout est dans `packages/`.

### Étape S6 — Supprimer l'alias de transition (1 jour)

Une fois `api/` migré, retire les re-exports transitionnels et `common/Damba/v2/`. Le repo est propre.

### Étape S7 — Publier `@damba/*` (1 jour)

```bash
cd packages/damba-core
npm publish --access public

cd ../damba-dao
npm publish --access public

# etc pour chaque @damba/*
```

Tag, changelog, README de publication.

---

## Mapping vers les phases existantes

| Phase existante | Devient | Note |
|---|---|---|
| Phase 0 — Stabilize | **Précède le split** | Doit être fait avant de découper. |
| Phase 1 — Type safety | **Pendant et après le split** | Applique les types réels package par package. |
| Phase 2 — De-static | **Critique avant publication** | Tu ne peux pas publier `damba-framework` avec des singletons. |
| Phase 3 — IAppConfig | **Pendant le split de core** | `IAppConfig` se décompose naturellement entre core et sockets/queues. |
| Phase 4 — Docs | **Par package** | Chaque `@damba/*` a son README. Plus de README monolithique. |
| Phase 5 — Cleanup | **Après le split** | Renommage final, conventions. |
| **Phase 6 (nouveau)** | **Le split lui-même** | Étapes S1 à S7 ci-dessus. |

**Nouvel ordre recommandé :**

```
Phase 0 (stabilize)
  ↓
Phase 1A-1B (typer DEvent + SPS — utile partout)
  ↓
Phase 6 (le split — Option C)
  ↓
Phase 1C-1D, Phase 2, Phase 3 (appliqués package par package)
  ↓
Phase 4 (docs par package)
  ↓
Phase 5 (cleanup final)
  ↓
Publication de @damba/* sur npm
```

---

## Risques et mitigations

| Risque | Mitigation |
|---|---|
| Le split traîne et bloque le dev d'Enumeria | Faire le squelette (S2) puis migrer **un package à la fois**, en deux semaines max. Pas de "big bang". |
| Des dépendances cycliques cachées (Enumeria ↔ Damba) | L'audit S1 doit les exposer. Si tu en trouves, c'est le signe que la frontière est mal tracée. |
| Re-couplage par paresse plus tard | **ADR**: écris une règle "*aucun import de `@enumeria/*` dans `@damba/*`*" et fais-en un test CI. |
| Versioning casse Enumeria | Pin `@damba/*` à une version exacte dans `api/package.json` jusqu'à ce que la v1.0 soit stable. |
| Publication prématurée | Ne publie pas avant Phase 2 (de-static). Une version 0.x avec singletons va te suivre 5 ans. |
| Modulariser trop tôt et trop fin | Si un sous-package n'a pas 3 consommateurs distincts, c'est peut-être pas un sous-package. Commence par 3 : `damba-framework`, `@damba/dao`, `@damba/queues`. Les autres peuvent rester dans core et sortir plus tard. |

---

## Décisions à prendre **avant** de commencer

Réponds à ça par écrit, dans un fichier `docs/internal/DECISIONS.md` :

1. **Package manager** : npm workspaces ou pnpm workspaces ? (Recommandation : pnpm — plus rapide, meilleurs liens symboliques pour le dev local.)
2. **Versioning** : Changesets, Lerna, ou versionning manuel ? (Recommandation : Changesets pour la simplicité.)
3. **Granularité initiale** : 3 packages (`core`, `dao`, `queues`) ou 8 d'un coup ? (Recommandation : 3 pour commencer, splitter plus tard.)
4. **Nom du scope** : `@damba/*` ou autre ? (À vérifier : `damba` est-il disponible sur npm ?)
5. **Licence** : MIT (cohérent avec le README actuel) ou autre ?
6. **Stratégie de tests** : Vitest pour chaque package, ou suite centralisée ?
7. **CI** : GitHub Actions ? Quelle matrix (Node 18/20/22 ?) ?

Une heure de discussion, puis on commence.

---

## Quick wins immédiats (avant même de splitter)

Pendant que tu réfléchis aux décisions ci-dessus, voici 3 actions sans risque qui préparent le terrain :

### W1 — Crée le fichier d'audit de la frontière

`docs/internal/BOUNDARY_AUDIT.md` avec la grille de l'étape S1. Vide pour l'instant ; on le remplit progressivement.

### W2 — Liste les imports cross-frontière qui posent problème

```bash
# Depuis common/Damba/v2/, qui importe quoi qui n'a rien à faire là ?
grep -rn "from '@Database" common/Damba/v2/
grep -rn "from '@App"      common/Damba/v2/
grep -rn "Project\|Organization\|AppServices" common/Damba/v2/
```

Tout résultat = un couplage à résoudre.

### W3 — Crée les noms npm

```bash
npm view damba-framework    # disponible ?
npm view @damba/dao
npm view @damba/queues
```

Si `@damba` est pris → bascule sur autre chose maintenant, pas dans 3 mois.

---

## Définition du "fait"

Le split est terminé quand :

- [ ] `common/Damba/v2/` n'existe plus.
- [ ] `packages/damba-*` et `packages/enumeria-*` existent et passent `npm run check`.
- [ ] `api/src/index.ts` importe **uniquement** depuis `@damba/*`, `@enumeria/*`, et des libs externes.
- [ ] `cd packages/damba-core && grep -rn "@enumeria" src/` retourne 0 résultat.
- [ ] `damba-framework@0.1.0` est publié sur npm (ou prêt à l'être).
- [ ] Une app externe minimale (`examples/hello-damba/`) consomme `damba-framework` depuis npm et marche.

---

## Prochaines actions

1. **Aujourd'hui** : réponds aux 7 décisions du `docs/internal/DECISIONS.md`.
2. **Demain** : Phase 0 (stabilize) + les 3 quick wins W1-W3.
3. **Cette semaine** : Phase 1A-1B (types DEvent + SPS).
4. **Semaine prochaine** : Phase 6, étape S1 (audit complet de la frontière).
5. **Le mois suivant** : étapes S2 à S7.
6. **Trimestre suivant** : Phases 1C-1D, 2, 3, 4, 5 appliquées package par package.
7. **Quand 1.0 est stable** : publication npm + recherche des 2-3 utilisateurs externes.

Quand tu es prêt, on attaque les décisions du DECISIONS.md ensemble.
