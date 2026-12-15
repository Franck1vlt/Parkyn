---
name: multi-agent-tdd-pipeline
description: 'Workflow TDD complet d''une tâche Parkyn : test-planner → test-writer → vérification du rouge → code-writer → code-reviewer → code-merger, avec deux points d''arrêt seulement : le plan (tâches à risque) et la revue finale. Use this skill when the user asks to implement, add, fix or change a non-trivial feature, endpoint, business rule, permission rule or screen in Parkyn (backend or frontend), or refers to a task of the lot checklist in docs/lots/ (e.g. "on attaque la tâche X", "implémente…", "ajoute…", "corrige le bug…"). Do not use it for questions, explanations, a one-off review (use /review), docs-only edits, config tweaks or trivial one-line changes.'
argument-hint: "<tâche ou référence dans la checklist du lot>"
---

# Workflow TDD

Tâche demandée : $ARGUMENTS

Si `$ARGUMENTS` est vide (skill déclenché automatiquement), la tâche est celle décrite par Franck dans la conversation. Reformule-la en une phrase avant l'étape 1. Si elle est ambiguë, pose la question avant de lancer `test-planner`.

Tu orchestres la chaîne. Chaque sous-agent démarre sans contexte : transmets-lui à chaque appel tout ce dont il a besoin (tâche, plan validé, sorties des étapes précédentes utiles). Les sous-agents ne peuvent pas s'appeler entre eux : c'est toi qui enchaînes.

Points d'arrêt ⏸ : il n'y en a que deux.

1. Le plan de tests, **seulement si la tâche est à risque**. Sinon, tu affiches le plan et tu continues.
2. La revue finale (étape 6), avant le push.

Une tâche est **à risque** si elle touche l'authentification, les sessions, les permissions, `tenant_id`, une migration Flyway, ajoute une dépendance, change un invariant d'architecture du CLAUDE.md, ou si `test-planner` pose une question ouverte qui change le comportement attendu.

Hors de ces deux points, tu t'arrêtes seulement si une boucle échoue deux fois de suite ou si un sous-agent signale un invariant ou une dépendance. Tout le reste va dans le rapport final.

## Étape 1 : plan de tests (`test-planner`)

- Si la tâche est à risque : ⏸ **Franck valide le plan**, le corrige ou répond aux questions. Boucle avec `test-planner` jusqu'à validation. Écris .claude/state/approved-task.md. Première ligne : le nom exact de la branche courante. Ensuite : la tâche, la date, les décisions de sécurité prises par Franck.
- Sinon : continue directement à l'étape 2 et garde le plan pour le rapport final.

## Étape 2 : écriture des tests (`test-writer`)

- Transmets la tâche et le plan **validé** (avec les corrections de Franck).
- Si `test-writer` signale des écarts au plan, garde-les pour le rapport final. ⏸ Arrête-toi seulement si un écart change le comportement attendu.

## Étape 3 : vérification du rouge (toi)

1. Crée les signatures minimales listées (corps vide ou `throw new UnsupportedOperationException()`), sans aucune logique, pour que les tests compilent.
2. Lance chaque test annoncé :
   - backend : `cd parkyn-api && ./mvnw test -Dtest=...` (Docker doit tourner) ;
   - frontend : `cd parkyn-web && export PATH="/c/Users/valmo/.nvm/versions/node/v$(tr -d '\r\n' < .nvmrc)/bin:$PATH" && npm test -- --watch=false`.
3. Compare test par test le rouge obtenu au rouge annoncé, dans un tableau `Test | Rouge annoncé | Rouge obtenu | Conforme`.
   - Un test déjà vert, une erreur de compilation ou un échec pour une autre raison (`400` au lieu de `401`, etc.) n'est pas conforme.
   - Non conforme → retour à test-writer avec l'écart, sans m'arrêter. Si c'est le plan qui est faux, retour à test-planner puis reprends depuis l'étape 2.
   - Boucle jusqu'à ce que tous les rouges soient conformes.
   - Si ça échoue 2 fois de suite, ⏸ préviens Franck.
4. Fige les tests : `git add` de chaque fichier de test créé ou modifié (nommés un par un). C'est la référence que `code-reviewer` comparera.

## Étape 4 : code (`code-writer`)

- Transmets la tâche, le plan validé, la liste des fichiers de test et la sortie rouge.
- Si `code-writer` signale un invariant à contourner ou une nouvelle dépendance, ⏸ montre-le à Franck. S'il signale un test faux, renvoie à `test-writer` sans m'arrêter, et ⏸ seulement si ça revient deux fois.

## Étape 5 : relecture (`code-reviewer`)

- Transmets la tâche, le plan validé, la liste des fichiers de test figés et le résumé de `code-writer`.
- Affiche son rapport tel quel.
- `À reprendre` → renvoie les constats à `code-writer`, puis repasse par `code-reviewer`. Boucle jusqu'à `Validé`. Si le même constat revient deux fois, préviens Franck.
- `Bloqué` → ⏸ Franck tranche.
- `Validé` → passe directement à l'étape 6.

## Étape 6 : documentation et commit (`code-merger`)

1. Lance cd parkyn-api && ./mvnw spotless:apply et ajoute les fichiers reformatés de la tâche.
2. Appelle `code-merger` en **mode rapport** avec la tâche, le plan, le rapport de `code-reviewer` et la liste des fichiers.
3. Appelle `code-merger` en **mode commit** avec la liste des fichiers et un message au format Conventional Commits en français.
4. ⏸ **Revue finale.** Présente à Franck : le rapport de tâche, le tableau des rouges, le verdict du `code-reviewer`, le hash du commit, et **les 3 points du diff à regarder en priorité** avec le fichier et la raison. Franck relit, puis corrige ou pousse. Le commit est local et modifiable.
5. Fin : rappelle que le push sur `dev` et la PR sont faits par Franck.
