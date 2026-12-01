# Lest

Suivi de prise de masse, de musculation et de sport, pensé pour être utilisé d'une main entre deux séries, même sans réseau en salle.

> Phases 1 à 5 terminées, puis refonte de la séance (ADR 0017) :
> - comptes sécurisés : code e-mail, double authentification, passkeys, export et suppression RGPD ;
> - **musculation** : séance en tableau, types de série, supersets, routines et programmes prêts à l'emploi, exercices perso, statistiques ;
> - **corps et nutrition** : pesées, mensurations, photos de progression chiffrées, journal des repas (table Ciqual, code-barres Open Food Facts), objectifs calculés ;
> - **autres sports** : course, vélo, natation… comme exercices de durée et de distance dans la séance ;
> - **mobile** : application installable, utilisable sans réseau (séance, repas, pesées, mensurations), notification de fin de repos.
>
> Suite possible : application native réutilisant le client API typé, voir la [roadmap](CLAUDE.md#roadmap).

<p>
  <img src="docs/captures/bilan.png" alt="Bilan : moyenne de poids sur 7 jours, rythme par rapport au repère de la prise de masse, activité des 8 dernières semaines" width="200">
  <img src="docs/captures/statistiques.png" alt="Mes statistiques sur 3 mois : séances, durée, volume, séries, records, semaines d'affilée" width="200">
  <img src="docs/captures/repas.png" alt="Journal des repas du jour : calories et macros par rapport aux objectifs, eau bue, aliments du petit-déjeuner" width="200">
  <img src="docs/captures/corps.png" alt="Tendance du poids sur 30 jours : pesées en points, moyenne sur 7 jours en trait, tableau des pesées" width="200">
</p>

<sub>Compte de démo (données de seed fictives), mobile, thème sombre. Les écrans d'exercices ne sont pas montrés ici : la licence RepDB exclut ses illustrations et ses noms du dépôt.</sub>

## Ce que fait Lest

- **Séance** : chaque exercice en carte, ses séries en tableau avec la colonne « Précédent » ; saisie d'une série en un appui, charge pré-remplie ; types de série (échauffement, normale, dégressive, échec), RPE, supersets, repos par exercice et minuteur, notes ; calculateur de disques et séries d'échauffement ; écran gardé allumé.
- **Routines** : programmes en dossiers, séances types avec leurs séries prévues, recopiées au démarrage ; « Mettre à jour la routine » depuis une séance faite ; bibliothèque de programmes prêts à l'emploi à recopier ; une séance passée se recopie ou devient une routine.
- **Exercices** : catalogue de 701 exercices illustrés (données RepDB), exercices perso (modifiables, archivables), fiche en quatre onglets (progression, historique, mode d'emploi, records) ; records de charge, de 1RM estimé (Epley ou Brzycki), de volume d'une série, de répétitions, de durée et de distance.
- **Autres sports** : course, vélo, natation… en exercices de durée et de distance dans la séance, avec fréquence cardiaque et ressenti.
- **Corps** : pesées et moyenne mobile sur 7 jours, mensurations, photos de progression chiffrées (archive ZIP téléchargeable).
- **Nutrition** : journal des repas et de l'eau, aliments de la table Ciqual (Anses), produits Open Food Facts au scan du code-barres, aliments perso, objectifs caloriques et macros calculés et modifiables.
- **Bilan et statistiques** : à l'accueil, poids et rythme par rapport à l'objectif, activité des 8 dernières semaines, adhérence nutrition, volume par muscle ; dans le profil, temps, volume, séries, records, régularité et muscles sur la période choisie. Chaque graphique a son résumé et son tableau.

Les données appartiennent à l'utilisateur : export JSON complet du compte (vérifié champ par champ, horodatages compris), archive ZIP des photos, suppression complète du compte.

### Installable et hors ligne

Lest s'installe comme une application (« Ajouter à l'écran d'accueil ») et fonctionne sans réseau en salle :

- les pages déjà ouvertes, le catalogue d'exercices déjà consulté, les routines, la séance en cours, le journal du jour et les aliments récents restent disponibles ;
- une série, un exercice, une séance démarrée ou terminée (cardio compris), un repas, l'eau, une pesée ou une mensuration saisis sans réseau s'affichent tout de suite, sont gardés sur l'appareil et partent dans l'ordre au retour du réseau ; l'écran dit combien de saisies attendent ;
- notification de fin de repos, si vous l'activez, quand l'app est en arrière-plan (iOS : application installée, 16.4 ou plus).

À savoir : ces données (saisies en attente comprises) sont gardées **en clair** sur l'appareil, 7 jours au plus, et effacées à la déconnexion ; leur protection est celle du téléphone (verrouillage, chiffrement du stockage). Choix et limites : [ADR 0015](docs/adr/0015-pwa-et-hors-ligne.md).

## Démarrage

Prérequis : Docker (Compose v2.22+) et [`just`](https://github.com/casey/just).

```sh
cp .env.example .env      # puis ajuster DJANGO_SECRET_KEY (et les ports si besoin)
just up                   # construit et lance toute la stack, rechargement à chaud
just migrate              # dans un second terminal, au premier démarrage
```

| Service | URL |
| --- | --- |
| Application | http://localhost:3000 (`WEB_PORT`) |
| API + doc interactive | http://localhost:8000/api/v1/docs/ |
| E-mails capturés (Mailpit) | http://localhost:8025 |

Compte de démo (`demo@example.com`, profil rempli, 8 semaines de séances poussée/tirage/jambes avec leurs records, 8 semaines de pesées et de mensurations, 2 semaines de repas et objectifs nutritionnels, 8 semaines de course et de natation en séances de cardio) : définir `LEST_USER_PASSWORD` dans le terminal, puis `just seed` (la première fois, importe aussi le catalogue RepDB avec ses images et la table Ciqual : quelques minutes). Autre compte déjà vérifié ; le mot de passe est lu dans l'environnement :

```sh
LEST_USER_PASSWORD='…' docker compose exec -e LEST_USER_PASSWORD api python manage.py create_verified_user --email moi@example.com
```

Sinon, s'inscrire sur `/inscription` et lire le code dans Mailpit.

`just` liste toutes les commandes : `test`, `lint`, `fmt`, `typegen`, `makemigrations`, `reset-db`… Composants : `pnpm --dir frontend storybook` (port 6006). E2E : voir [CLAUDE.md](CLAUDE.md#décisions-et-constats-de-la-phase-1-à-respecter) (build de prod en local).

## Architecture

Navigateur → Next.js (SSR + proxy `/api`) → API Django Ninja → PostgreSQL / Redis, avec un worker Celery et son planificateur (`beat`).

Le proxy Next.js est un *Backend for Frontend* : les jetons JWT d'allauth ne quittent jamais le serveur ; le navigateur n'a que des cookies `HttpOnly`, et aucun jeton n'est lisible par le JavaScript.

Détails : [architecture (C4)](docs/architecture.md) et les décisions dans [`docs/adr/`](docs/adr/) :

- [ADR 0001 — authentification JWT `django-allauth` derrière un proxy Next.js (BFF)](docs/adr/0001-choix-auth.md)
- [ADR 0002 — chiffrement au repos des secrets et champs sensibles (Fernet)](docs/adr/0002-chiffrement-au-repos.md)
- [ADR 0003 — écritures de séance idempotentes (UUID client, `PUT`), pour le hors-ligne](docs/adr/0003-ecritures-idempotentes-hors-ligne.md)
- [ADR 0004 — catalogue d'exercices importé de wger, sous licence CC-BY-SA](docs/adr/0004-donnees-exercices-wger.md) (remplacé par l'ADR 0006)
- [ADR 0005 — images des exercices : wger normalisées et servies par Lest, pictogrammes sinon](docs/adr/0005-images-exercices.md) (remplacé par l'ADR 0006)
- [ADR 0006 — catalogue d'exercices et images de RepDB, à la place de wger](docs/adr/0006-catalogue-repdb.md)
- [ADR 0007 — mesures corporelles chiffrées, tendances calculées en Python](docs/adr/0007-mesures-corporelles-chiffrees.md)
- [ADR 0008 — photos de progression chiffrées sur un volume privé](docs/adr/0008-photos-de-progression.md)
- [ADR 0009 — aliments : Ciqual en local, Open Food Facts au scan du code-barres](docs/adr/0009-aliments-ciqual-open-food-facts.md)
- [ADR 0010 — journal alimentaire chiffré, aliment recopié à la saisie](docs/adr/0010-journal-alimentaire-chiffre.md)
- [ADR 0011 — objectifs nutritionnels calculés et modifiables, données chiffrées](docs/adr/0011-objectifs-nutritionnels.md)
- [ADR 0012 — activités : catalogue de sports fixe, métriques validées, valeurs chiffrées (remplacé par l'ADR 0017)](docs/adr/0012-activites-catalogue-de-sports.md)
- [ADR 0013 — tableau de bord : lectures agrégées par les sélecteurs des domaines, en une route](docs/adr/0013-tableau-de-bord.md)
- [ADR 0014 — Basic-Fit : les données du membre seulement, par un adaptateur isolé et désactivable](docs/adr/0014-integration-basic-fit.md)
- [ADR 0015 — App installable et hors ligne, saisies en file d'attente](docs/adr/0015-pwa-et-hors-ligne.md)
- [ADR 0016 — Retirer l'intégration Basic-Fit](docs/adr/0016-retrait-basic-fit.md)
- [ADR 0017 — Modèle de séance complet : types d'exercice et de série, supersets, routines, activités fusionnées](docs/adr/0017-modele-seance-type-hevy.md)

## Qualité et sécurité

Chaque PR passe 22 contrôles : lint et types (ruff, mypy strict, ESLint, tsc), tests back et front, E2E Playwright + axe sur les images de prod, `check --deploy`, CodeQL, Semgrep, Bandit, Gitleaks, audits de dépendances, Hadolint et Trivy. Actions épinglées par SHA, images d'outils par digest, commits signés, Dependabot avec délai de 3 jours.

## Licence

Propriétaire, tous droits réservés. Voir [LICENSE](LICENSE).
