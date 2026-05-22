# Decisions — Option C (split @damba/* + @enumeria/*)

**Date :** 2026-05-19
**Statut :** brouillon — valider / ajuster avec Bruno avant exécution.

Pour chaque décision : ma recommandation en premier, le raisonnement court, et l'alternative si tu veux la rejouer.

---

## 1. Package manager

**Recommandation : pnpm workspaces.**

| Critère | npm workspaces | pnpm workspaces |
|---|---|---|
| Vitesse install | ~1× | 2-3× plus rapide |
| Disque (15 packages × node_modules) | ~3 GB | ~400 MB (hardlinks) |
| Résolution stricte (pas de phantom deps) | Non | Oui — chaque package ne voit que ses deps déclarées |
| Lien dev local entre packages | Symlink | Symlink |
| Compatibilité Windows | Bonne | Bonne (testée à fond aujourd'hui) |
| Outils CI | Universel | Universel (action `pnpm/action-setup`) |

**La raison qui pèse le plus :** la résolution stricte. Quand `damba-framework` essaie d'importer accidentellement une dep de `@enumeria/core`, pnpm refuse à l'install. Avec npm, ça compile silencieusement parce que la dep est hoistée — et tu découvres le couplage en prod 6 mois plus tard.

**Setup :**
```bash
npm install -g pnpm
pnpm init -y                # à la racine
# puis créer pnpm-workspace.yaml :
```

```yaml
# pnpm-workspace.yaml
packages:
  - 'packages/*'
  - 'api'
  - 'workers'
  - 'ui/damba'
```

**Alternative :** rester sur npm workspaces si tu veux zéro nouveau outil. Tu paieras en discipline manuelle pour éviter les phantom deps.

---

## 2. Versioning + publication

**Recommandation : Changesets (`@changesets/cli`).**

Pourquoi :
- Conçu pour monorepos avec versions indépendantes.
- Génère le `CHANGELOG.md` automatiquement à partir de petits fichiers markdown que tu commits avec ta PR.
- Utilisé par Vercel, Vitest, Astro, tRPC, Effect, etc. — éprouvé.
- Pas de magie : tu vois exactement quel package monte en version et pourquoi.

**Workflow :**
```bash
# pendant ton travail
pnpm changeset             # tu décris le changement, choisis patch/minor/major
git add .changeset/<file>.md
git commit -m "feat(damba-dao): add DGetCursor"

# avant publication
pnpm changeset version     # bump les versions + update CHANGELOG
pnpm changeset publish     # publish sur npm
```

**Alternative :** versionning manuel via `npm version` — viable pour 3 packages, ingérable pour 8+.
**Rejet :** Lerna — ancien, plus de redondance avec pnpm.

---

## 3. Granularité initiale

**Recommandation : 4 packages au démarrage, splitter plus tard si besoin.**

```
damba-framework      # routes, services, DEvent, IAppConfig, lifecycle
@damba/dao       # DambaRepository, DambaTypeOrm
@damba/queues    # BullMQ + ALS context
@damba/errors    # hiérarchie d'erreurs (très peu de code, mais zéro dep → utile partout)
```

**Reste DANS `damba-framework` pour l'instant :**
- `policies/` → exporté depuis `damba-framework/policies` (subpath export)
- `sockets/` (DambaIO) → exporté depuis `damba-framework/sockets`
- `auth/`, `mail/`, `ui/` → idem

**On les fera sortir comme sous-packages séparés seulement si :**
- Au moins 2 utilisateurs externes consomment le sous-module sans le reste.
- Les deps externes du sous-module sont lourdes (passport, nodemailer, swagger-ui) et certains users ne veulent pas les installer.

**Pourquoi pas 8 d'un coup :** chaque package ajoute du travail de versioning, de doc, de tests, de CI. Commence par les frontières clairement orthogonales (dao, queues, errors). Les autres sont des sous-modules de `damba-framework`.

**Alternative :** 8 packages immédiatement. Choisis ça **uniquement** si tu sais déjà que tu veux publier `@damba/sockets` et `@damba/auth` séparément (cas Strapi/Medusa). Sinon, surengineering.

---

## 4. Scope npm

**Décision verrouillée (2026-05-19) : `@damba`.**

Vérification effectuée :
- `damba-framework`, `@damba/dao`, `@damba/queues`, `@damba/errors` → **tous 404, libres**.
- Scope `@damba` (org ou user npm) → **n'existe pas**, libre.
- `damba` (sans scope) → squatté par `alexvyber` en avril 2025 (placeholder vide). Sans intérêt pour nous.

**Action requise par Bruno (manuelle) :**

1. Se connecter sur https://www.npmjs.com.
2. Aller sur https://www.npmjs.com/org/create.
3. Créer l'org **`damba`** (gratuit pour packages publics).
4. S'ajouter comme owner.

Une fois l'org créée, on peut publier sous `@damba/*` sans friction.

**Plan B (au cas où la création échoue) :** `@dambajs` (vérifier au moment voulu). Mais pas anticipé — `@damba` devrait passer sans souci.

---

## 5. Licence

**Recommandation : MIT.**

- Déjà dans `common/Damba/v2/package.json` (`"license": "MIT"`).
- Standard pour les frameworks JS/TS (Express, Fastify, NestJS, Vitest, tRPC, etc.).
- Permissive — maximise l'adoption.
- Compatible avec une utilisation commerciale d'`@enumeria/*` privé (Enumeria utilise Damba sans contraintes).

**Action :** ajoute un `LICENSE` à chaque package (copie le même fichier).

**Alternative :** Apache 2.0 si tu veux la clause brevets explicite. Plus formel, légèrement moins répandu. Choisis ça si Damba devient un projet "entreprise-friendly" plus tard.
**Rejet :** GPL/AGPL — incompatible avec ton usage Enumeria privé sans virer copy-left.

---

## 6. Stratégie de tests

**Recommandation : Vitest par package + script racine.**

Chaque package a sa suite locale :
```
packages/damba-core/
├── src/
├── __tests__/
└── vitest.config.ts
```

À la racine :
```json
// package.json (workspace root)
{
  "scripts": {
    "test": "pnpm -r test",         // run tests in every package
    "test:core": "pnpm --filter damba-framework test",
    "check": "pnpm -r typecheck && pnpm -r test"
  }
}
```

Pourquoi :
- Chaque package est testable isolément (essentiel pour le CI parallélisé).
- Pas de config monolithique à maintenir.
- `pnpm -r` boucle sur tous les packages.

**Cible de coverage initiale :**
- `damba-framework` : 70%
- `@damba/dao` : 80% (DAO doit être solide)
- `@damba/queues` : 60% (ALS difficile à tester finement)
- `@damba/errors` : 95% (petit + simple)

**Alternative :** Jest — ce que `api/` utilise actuellement. Vitest est plus rapide, plus moderne, mieux pour les monorepos. Le coût de migration est faible (API quasi identique).
**Hybride possible :** garder Jest pour `api/`, Vitest pour les packages `@damba/*`. Acceptable mais double mental load.

---

## 7. CI

**Recommandation : GitHub Actions, matrix Node 20 + 22.**

`.github/workflows/ci.yml` :
```yaml
name: CI
on:
  pull_request:
  push:
    branches: [master, dev-v2]

jobs:
  check:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [20, 22]
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node }}
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm -r typecheck
      - run: pnpm -r test
      - run: pnpm -r build
```

**Pourquoi pas Node 18 :** EOL avril 2025, on est en mai 2026. Pas la peine de supporter une version morte.
**Pourquoi pas Node 24 :** pas LTS au moment de la décision (devient LTS oct 2026). À ajouter après.

**Plus tard, quand on publie :**
```yaml
publish:
  runs-on: ubuntu-latest
  needs: check
  if: github.ref == 'refs/heads/master'
  steps:
    - uses: changesets/action@v1
      with:
        publish: pnpm changeset publish
      env:
        NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
```

**Alternative :** GitLab CI, CircleCI. Aucune raison de partir sur autre chose que GitHub Actions si le repo est sur GitHub.

---

## Récap rapide

| # | Décision | Recommandation |
|---|---|---|
| 1 | Package manager | **pnpm workspaces** |
| 2 | Versioning | **Changesets** |
| 3 | Granularité initiale | **4 packages** (core, dao, queues, errors) |
| 4 | Scope npm | **@damba** (à vérifier) ou @dambajs |
| 5 | Licence | **MIT** |
| 6 | Tests | **Vitest par package** + script racine |
| 7 | CI | **GitHub Actions, Node 20+22** |

---

## Points d'attention transversaux

- **TypeScript version :** ≥ 5.4 partout (pour `customConditions`). À pinner dans le root `package.json` via `engines`.
- **Node minimum :** ≥ 20.10 (pour `import` natif des `.cjs` avec `customConditions`).
- **`peerDependencies` :** `damba-framework` doit déclarer `express` en peerDep, pas en dep, pour laisser l'utilisateur contrôler la version. Idem `typeorm` pour `@damba/dao`, `bullmq` pour `@damba/queues`.

---

## Action items immédiats

Avant la prochaine session de code :

1. **Toi (1 heure) :** relis ce doc, marque les décisions que tu veux changer.
2. **Toi (30 min) :** lance `npm view damba-framework` etc. pour vérifier la dispo du scope.
3. **Moi (la prochaine session) :** une fois ces 7 décisions verrouillées, on attaque **Phase 0** (stabilize) sur la base de pnpm + Changesets dès le départ — comme ça pas de migration plus tard.

Quand tu reviens, dis-moi simplement "OK" ou liste les décisions à ajuster.
