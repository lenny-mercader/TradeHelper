# TradeHelper

Application web pour suivre les marchés du monde entier, comparer des titres et s'entraîner à investir
avec de l'argent fictif, sur de vrais cours.

**[Ouvrir le site](https://trade-helper-rho.vercel.app)** : le marché, le catalogue, les fiches et le comparateur
se consultent sans compte.

![Carte du marché : les 150 plus grosses capitalisations américaines, par secteur](docs/captures/marche.png)

## But du projet

Suivre des titres de plusieurs pays demande souvent de jongler entre des sites, des devises et un vocabulaire difficile
quand on débute. TradeHelper réunit au même endroit :

- **un suivi mondial** : actions, ETF et cryptomonnaies, avec des montants et des performances comparables, ramenés
  à une même devise ;
- **deux niveaux de lecture** : un mode simple avec des explications, et un mode avancé avec les outils d'analyse,
  débloqué par trois questions sur les risques ;
- **un terrain d'entraînement** : un simulateur aux règles réalistes, pour apprendre sans risquer d'argent.

## Fonctionnalités

| | |
| --- | --- |
| **Marché** | Carte des capitalisations par pays ou par secteur, plus fortes hausses et baisses, rotation sectorielle, actualités de 12 sources |
| **Catalogue** | Environ 11 000 actions, 18 000 cotations d'ETF en Europe et aux États-Unis, et les plus grosses cryptomonnaies, avec filtres et tri |
| **Fiche d'un titre** | Cours, graphique de 1 jour à l'introduction en bourse, chiffres clés, actualités, ordre simulé |
| **Graphique avancé** | Chandeliers, Heikin Ashi, échelle logarithmique, une douzaine d'indicateurs (MACD, RSI, Ichimoku, Supertrend, VWAP...) et 12 outils de dessin |
| **Comparateur** | Jusqu'à 6 titres : performances, volatilité, extrêmes sur un an, courbes superposées |
| **Ma liste** | Titres suivis, favoris, tableau avec colonnes et filtres au choix |
| **Simulateur** | Jusqu'à 10 portefeuilles fictifs, ordres au marché, à cours limité et stop, frais simulés, journal de trading, comparaison à un indice |
| **Portefeuille réel** | Comptes PEA, CTO et crypto, saisie ou import CSV de Trade Republic, plus-values par année, mesures de risque |
| **Alertes et calendrier** | Alertes de prix avec e-mail facultatif, dates de résultats, de dividendes et de décisions de la Fed et de la BCE |
| **Assistant IA** | Serveur MCP : une IA (Claude, ChatGPT...) peut consulter les portefeuilles fictifs que l'utilisateur lui ouvre, et y passer des ordres |

Le site existe en français, anglais, espagnol, russe et chinois, s'affiche en 6 devises et propose 8 thèmes.

| Fiche d'une action | Comparateur |
| --- | --- |
| ![Fiche d'Apple avec son cours sur un an](docs/captures/action.png) | ![Quatre actions comparées sur un an](docs/captures/comparateur.png) |
| **Graphique avancé** | **Catalogue des ETF** |
| ![Graphique en plein écran avec les outils de dessin](docs/captures/graphique-avance.png) | ![Liste des ETF filtrable par bourse](docs/captures/catalogue-etf.png) |

## Architecture

```mermaid
flowchart TB
    U["Navigateur ou assistant IA"] --> V["Vercel : site React"]
    V -->|"/api et /mcp"| R["Render : API FastAPI"]
    R -->|vérifie les sessions| C["Clerk : comptes"]
    R --> DB[("Neon : PostgreSQL")]
    G["GitHub Actions : jobs planifiés"] --> DB
    G --> S["Massive, Yahoo Finance, BCE"]
    R --> S
```

| Partie | Technologies |
| --- | --- |
| **Site** (`front/`) | React 19, TypeScript, Vite, React Router, TradingView Lightweight Charts, CSS sans framework |
| **API** (`back/`) | Python 3.15, FastAPI, SQLAlchemy 2, Alembic, Pydantic, SDK MCP |
| **Données** | PostgreSQL (Neon en production, conteneur en local) |
| **Comptes** | Clerk : session vérifiée côté serveur, OAuth pour les assistants IA |
| **Automatisation** | GitHub Actions : contrôles à chaque push et mise à jour des données |
| **Hébergement** | Vercel (site) et Render (API, image Docker) |

### Choix techniques

- **Des données à la demande.** Stocker tout le marché mondial serait trop lourd : l'historique d'un titre est chargé à
  sa première ouverture, puis tenu à jour par les jobs.
- **Des prix gardés dans leur devise.** La conversion en euros se fait à la lecture, au taux BCE du jour de chaque
  séance. Les cours sont ajustés des divisions d'actions, pas des dividendes.
- **Un simulateur qui ne triche pas.** Un ordre ne s'exécute que sur une séance postérieure à celle où il est passé :
  impossible d'acheter à un prix déjà connu. Les positions sont toujours recalculées à partir des ordres.
- **Des calculs lourds hors du serveur web.** Les jobs tournent sur GitHub Actions et écrivent directement en base.
- **Un cache à deux niveaux**, en mémoire et sur le réseau de Vercel, réservé aux réponses publiques. Une réponse n'est
  jamais mise en cache par défaut.

### Sources de données

| Source | Usage |
| --- | --- |
| [Massive](https://massive.com) (offre gratuite) | Catalogue américain, clôtures de tout le marché américain, divisions d'actions |
| Yahoo Finance (`yfinance`, non officiel) | Actions de 25 bourses hors États-Unis, ETF, cryptomonnaies, historiques, cours différés, profils |
| BCE, par l'API [Frankfurter](https://frankfurter.dev) | Taux de change quotidiens |
| Flux RSS | Actualités |

### Jobs planifiés

| Job | Fréquence | Rôle |
| --- | --- | --- |
| `daily` | 5 fois par jour | Clôtures, actions hors États-Unis, ETF, cryptomonnaies, taux, calendrier, exécution des ordres simulés, alertes |
| `intraday` | Toutes les 20 min en semaine, pendant les séances | Cours différés et alertes |
| `profiles` | Toutes les 3 h | Secteur et capitalisation, 400 titres à la fois |
| `catalog` | Chaque dimanche | Catalogue américain |

## Sécurité et qualité

- **Données cloisonnées** : chaque route privée exige une session et ne lit que les données de son propriétaire.
- **Assistants IA limités** aux portefeuilles fictifs ouverts par l'utilisateur, jamais aux comptes réels.
- **Protection du serveur** : limites par visiteur et par compte, taille des requêtes bornée, adresses RSS privées
  refusées.
- **Site durci** : politique de sécurité du contenu (CSP) stricte, webhooks signés, conteneur sans droits
  d'administration, actions GitHub figées à une version précise.
- **Contrôles à chaque push** : près de 400 tests automatiques (pytest et Vitest), analyse du code, types et
  compilation.

## Lancer le projet en local

Il faut Docker, une clé [Massive](https://massive.com) et une application [Clerk](https://clerk.com), toutes deux
gratuites.

1. Copier `back/.env.example` en `back/.env` et le remplir :

   | Variable | Rôle |
   | --- | --- |
   | `MASSIVE_API_KEY` | Données américaines |
   | `CLERK_SECRET_KEY` | Vérification des sessions |
   | `CLERK_ISSUER` | Adresse de votre application Clerk (`https://....clerk.accounts.dev`), à ajouter au fichier |
   | `CLERK_WEBHOOK_SIGNING_SECRET` | Facultatif : suppression et changement d'adresse d'un compte |
   | `DATABASE_URL` | Fournie par Docker Compose |

2. Créer `front/.env.local` avec `VITE_CLERK_PUBLISHABLE_KEY=...`.

3. Démarrer, puis remplir la base :

   ```bash
   docker compose up --build
   docker compose exec back python -m app.jobs catalog
   docker compose exec back python -m app.jobs daily
   ```

Le site répond sur http://localhost:5173, l'API sur http://localhost:8000, et sa documentation interactive (toutes les
routes) sur http://localhost:8000/docs. Les migrations de la base s'appliquent au démarrage.

<details>
<summary>Lancer les contrôles</summary>

```bash
# back/
python -m pytest -q tests

# front/
npx oxlint src
npx tsc -b
npx vitest run
npx vite build
```

</details>

## Organisation du code

```text
back/
  app/routers/      routes de l'API
  app/services/     règles métier : simulateur, portefeuille, risque, catalogue, actualités
  app/providers/    accès aux sources : Massive, Yahoo, BCE, RSS, e-mails
  app/mcp_server.py serveur MCP
  app/jobs.py       jobs planifiés
  migrations/       schéma de la base (Alembic)
  tests/
front/
  src/pages/        une page par rubrique
  src/components/   éléments d'interface
  src/trading/      indicateurs, dessins et navigation des graphiques
  src/i18n/         textes des 5 langues et glossaire
docs/               audits d'ergonomie et captures
```

## Limites connues

- Les cours sont différés jusqu'à 15 minutes : ce n'est pas un outil de trading en temps réel.
- Yahoo Finance n'a pas d'API officielle : certaines données peuvent manquer par moments.

## Mentions

TradeHelper est fourni à titre informatif et ne constitue pas un conseil en investissement.

Graphiques : [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/).

© 2026 Lenny Mercader. Le code est public pour être consulté ; aucune licence de réutilisation n'est accordée.
