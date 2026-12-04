# Namib Error Monitor

Collecteur et tableau de bord d’erreurs réalisés pour le défi **« Un café, deux sucres, trois erreurs dans les logs »** — thème Exploitation. Le collecteur reçoit les événements envoyés par l’application Namib, garde un journal local et permet à l’équipe de retrouver un incident, d’identifier le composant touché et d’examiner son contexte technique.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Architecture et trajet des erreurs](#architecture-et-trajet-des-erreurs)
- [Types d’erreurs suivis](#types-derreurs-suivis)
- [Prérequis et installation](#prérequis-et-installation)
- [Lancer les deux applications](#lancer-les-deux-applications)
- [Faire apparaître des erreurs de démonstration](#faire-apparaître-des-erreurs-de-démonstration)
- [Utiliser le tableau de bord](#utiliser-le-tableau-de-bord)
- [API et format des événements](#api-et-format-des-événements)
- [Configuration](#configuration)
- [Stockage et conservation](#stockage-et-conservation)
- [Dépannage](#dépannage)
- [Fichiers du projet](#fichiers-du-projet)
- [Limites et préparation de la remise](#limites-et-préparation-de-la-remise)

## Fonctionnalités

- Réception d’événements JSON protégée par un jeton Bearer.
- Journal d’événements au format JSON Lines (`.jsonl`).
- Conservation glissante de sept jours.
- Connexion administrateur par HTTP Basic.
- Recherche textuelle dans la source, le composant, le type, le message, le diagnostic, la pile et les métadonnées.
- Filtres par période (24 heures, 3 jours ou 7 jours), type, source et composant.
- Fiche disponible pour chaque événement : date de l’erreur, heure de réception, type, source, composant, message, piste de diagnostic, pile (si fournie), métadonnées et identifiant.
- Interface responsive en français et route de disponibilité `/healthz`.

Le collecteur ne détecte pas les erreurs de Namib par lui-même : il enregistre les événements que l’application principale lui transmet.

## Architecture et trajet des erreurs

```mermaid
flowchart LR
    A[Incident dans Namib] --> B{Origine}
    B -->|Navigateur| C[index.html détecte l'erreur]
    C --> D[POST /api/logs/client]
    B -->|API, serveur web, HTTP| E[server.mjs appelle logError]
    D --> E
    E --> F[Journal local Namib\ndata/errors.jsonl]
    E -->|URL et jeton| G[POST /api/events]
    G --> H[Collecteur\ndata/events.jsonl]
    H --> I[Tableau de bord /admin]
```

Le serveur de Namib écrit d’abord une copie locale. Si `ERROR_MONITOR_URL` et `ERROR_MONITOR_TOKEN` sont configurés, il transmet ensuite l’événement au collecteur avec `Authorization: Bearer …`. Une indisponibilité du collecteur ne supprime pas le journal local. Le tableau de bord lit le journal du collecteur via une API protégée.

### Exemple : une page inexistante

1. L’utilisateur ouvre `http://127.0.0.1:4173/fichier-inexistant`.
2. Le serveur web Namib ne trouve pas cette ressource et répond en HTTP 404.
3. Namib appelle `logError` avec le composant `serveur-web`, le message `Ressource introuvable` et le contexte `{ path, method, status: 404 }`.
4. L’événement est écrit dans `Nuit-de-l-info-2026/data/errors.jsonl`, puis transmis à `POST /api/events`.
5. Le collecteur l’ajoute à `data/events.jsonl`. L’administrateur le retrouve dans l’interface par période, type, source, composant ou recherche textuelle.

Une réponse 404 est le résultat attendu de cet essai : **c’est l’événement 404 qui doit apparaître dans le journal**.

## Types d’erreurs suivis

Le type est calculé à partir du composant lorsqu’il n’est pas déjà indiqué dans l’événement.

| Type | Exemples dans Namib | Informations utiles |
|---|---|---|
| Navigateur | Exception JavaScript non gérée, promesse rejetée, ressource impossible à charger | Page, composant, message, ligne ou pile lorsqu’ils sont disponibles |
| API | Clé `OPENAI_API_KEY` absente, erreur ou réponse vide du fournisseur IA | Route (`api/chat`), statut de réponse et pile technique si disponible |
| Serveur web | Ressource ou fichier statique introuvable | Chemin demandé, méthode HTTP et statut 404 |
| Serveur HTTP | Requête HTTP invalide ou interrompue | Message et pile du serveur |
| Application | Catégorie de repli pour un composant non classé | Message, diagnostic, détails et métadonnées reçus |

Namib ne contient pas de base SQL dans cette réalisation : il n’y a donc pas d’erreurs SQL à collecter.

## Prérequis et installation

- Node.js 18 ou plus récent (le projet fonctionne sans paquet npm tiers).
- Le collecteur et Namib doivent être accessibles l’un à l’autre. En local, les deux tournent sur la même machine.
- Aucune commande `npm install` n’est nécessaire.

Les exemples Windows ci-dessous utilisent les dossiers locaux suivants :

- Collecteur : `C:\Users\rahme\OneDrive\Bureau\namib-error-monitor`
- Namib : `C:\Users\rahme\OneDrive\Bureau\namib\Nuit-de-l-info-2026`

Adaptez les chemins si les dossiers sont ailleurs. Il faut utiliser deux fenêtres de terminal distinctes : une pour chaque serveur.

## Lancer les deux applications

### Avec l’Invite de commandes Windows (`cmd`)

Dans la **première fenêtre `cmd`**, lancer le collecteur :

```cmd
cd /d "C:\Users\rahme\OneDrive\Bureau\namib-error-monitor"
set "INGEST_TOKEN=namib-demo-token-change-me"
set "ADMIN_USER=admin"
set "ADMIN_PASSWORD=cafe-deux-sucres"
node server.mjs
```

Laisser cette fenêtre ouverte. Dans la **deuxième fenêtre `cmd`**, lancer Namib avec le même jeton :

```cmd
cd /d "C:\Users\rahme\OneDrive\Bureau\namib\Nuit-de-l-info-2026"
set "ERROR_MONITOR_URL=http://127.0.0.1:4174/api/events"
set "ERROR_MONITOR_TOKEN=namib-demo-token-change-me"
node server.mjs
```

### Avec PowerShell

Dans la première fenêtre :

```powershell
cd "C:\Users\rahme\OneDrive\Bureau\namib-error-monitor"
$env:INGEST_TOKEN = "namib-demo-token-change-me"
$env:ADMIN_USER = "admin"
$env:ADMIN_PASSWORD = "cafe-deux-sucres"
node server.mjs
```

Dans la deuxième fenêtre :

```powershell
cd "C:\Users\rahme\OneDrive\Bureau\namib\Nuit-de-l-info-2026"
$env:ERROR_MONITOR_URL = "http://127.0.0.1:4174/api/events"
$env:ERROR_MONITOR_TOKEN = "namib-demo-token-change-me"
node server.mjs
```

### Adresses locales

- Application Namib : <http://127.0.0.1:4173>
- Tableau de bord : <http://127.0.0.1:4174/admin>
- Santé du collecteur : <http://127.0.0.1:4174/healthz>
- Identifiant local de démonstration : `admin`
- Mot de passe local de démonstration : `cafe-deux-sucres`

Après une modification de `server.mjs`, arrêter l’instance concernée avec `Ctrl+C`, puis la relancer. Si `EADDRINUSE` apparaît, une instance écoute déjà sur ce port : ne pas en démarrer une deuxième. Les variables `set` ou `$env:` doivent être définies **avant** le lancement du serveur dans la même fenêtre.

## Faire apparaître des erreurs de démonstration

Les deux serveurs doivent rester lancés dans leurs fenêtres.

### Serveur web : 404

Ouvrir <http://127.0.0.1:4173/fichier-inexistant>, puis actualiser le tableau de bord. L’événement doit apparaître comme `Serveur web` / `serveur-web`, avec le chemin demandé et le statut 404.

### API : clé de l’assistant non configurée

Le mode local affiche `Guide local actif` lorsque `OPENAI_API_KEY` n’est pas défini. Envoyer une question à l’assistant Namib provoque une réponse de repli et journalise l’erreur de configuration côté API. L’événement indique `API` / `api/chat` et explique qu’il faut configurer `OPENAI_API_KEY` pour activer l’assistant distant.

### Navigateur

Namib écoute les erreurs JavaScript non gérées, les promesses rejetées et les échecs de chargement de ressources. Quand l’une de ces erreurs survient, `index.html` envoie un signalement au serveur Namib, qui le journalise comme les autres événements.

## Utiliser le tableau de bord

Ouvrir <http://127.0.0.1:4174/admin> et se connecter. En haut du journal, les filtres sont :

1. **Recherche textuelle** : message, composant, source, type, diagnostic, pile et métadonnées.
2. **Période** : dernières 24 heures, 3 jours ou 7 jours.
3. **Type d’erreur** : navigateur, API, serveur web, serveur HTTP ou application, selon les événements reçus.
4. **Source** : par exemple `Namib`.
5. **Composant** : par exemple `serveur-web` ou `api/chat`.

Le bouton **Effacer les filtres** remet les filtres à leur valeur initiale; **Actualiser** recharge les événements. Chaque fiche affiche date et heure, source, type, composant, message et cause à vérifier. **Détails techniques et contexte** ouvre le diagnostic, la pile d’appel si elle existe, les métadonnées, l’heure de réception et l’identifiant de l’événement. Lorsqu’une pile n’est pas fournie, l’interface le précise au lieu de masquer la fiche.

## API et format des événements

### `POST /api/events` — ingestion

Authentification obligatoire : `Authorization: Bearer <INGEST_TOKEN>`. Le corps doit être du JSON valide et contenir un `message` non vide. Exemple :

```json
{
  "source": "Namib",
  "type": "Serveur web",
  "component": "serveur-web",
  "message": "Ressource introuvable",
  "diagnostic": "Le serveur ne sert pas le chemin demandé.",
  "details": "",
  "metadata": {
    "path": "/fichier-inexistant",
    "method": "GET",
    "status": 404
  }
}
```

Le collecteur ajoute un identifiant, l’horodatage de réception et le niveau. Il limite la taille du corps à 48 Ko et tronque les champs de texte longs. Une ingestion acceptée répond `202` avec l’identifiant créé.

### `GET /api/events` — consultation

Authentification HTTP Basic avec `ADMIN_USER` et `ADMIN_PASSWORD`. Paramètres optionnels :

- `days=1|3|7` — période consultée (maximum 7 jours).
- `q=texte` — recherche dans les champs textuels et les métadonnées.
- `type=API` — filtre exact par type.
- `source=Namib` — filtre exact par source.
- `component=api/chat` — filtre exact par composant.

Exemple : `GET /api/events?days=3&type=API&component=api%2Fchat`.

### `GET /healthz` — disponibilité

Répond `200` avec `{ "ok": true, "service": "namib-error-monitor" }` lorsque le collecteur fonctionne.

## Configuration

| Variable | Application | Obligatoire | Valeur locale par défaut |
|---|---|---:|---|
| `INGEST_TOKEN` | Collecteur | Oui | Aucune |
| `ADMIN_USER` | Collecteur | Non | `admin` |
| `ADMIN_PASSWORD` | Collecteur | Non | `cafe-deux-sucres` |
| `HOST` | Collecteur | Non | `127.0.0.1` |
| `PORT` | Collecteur | Non | `4174` |
| `ERROR_MONITOR_URL` | Namib | Pour transmettre au collecteur | Aucune |
| `ERROR_MONITOR_TOKEN` | Namib | Pour transmettre au collecteur | Aucune |
| `OPENAI_API_KEY` | Namib | Non, assistant distant facultatif | Aucune |

`INGEST_TOKEN` côté collecteur doit correspondre à `ERROR_MONITOR_TOKEN` côté Namib. Sans les variables d’intégration, Namib continue à conserver les erreurs localement mais ne les transmet pas au tableau de bord.

## Stockage et conservation

- Journal du projet principal : `Nuit-de-l-info-2026/data/errors.jsonl`.
- Journal du collecteur : `namib-error-monitor/data/events.jsonl`.
- Un événement JSON par ligne facilite la lecture et l’ajout progressif.
- Les journaux de plus de sept jours sont purgés lorsque le collecteur lit ou reçoit des événements.
- Les répertoires `data/` sont ignorés par Git et ne doivent pas être committés.

## Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| `EADDRINUSE` sur 4173 ou 4174 | Le serveur tourne déjà sur ce port | Arrêter l’ancienne instance avec `Ctrl+C`, puis relancer une seule fois |
| Le collecteur démarre avec « `INGEST_TOKEN` est obligatoire » | Le jeton n’a pas été défini dans cette fenêtre | Définir `INGEST_TOKEN` avant `node server.mjs` |
| Namib fonctionne mais le tableau est vide | Variables de transmission absentes, mauvaises ou définies après le démarrage | Arrêter Namib, définir les deux variables `ERROR_MONITOR_*`, puis redémarrer |
| POST d’ingestion renvoie 401 | Les jetons Namib et collecteur diffèrent | Mettre la même valeur dans `ERROR_MONITOR_TOKEN` et `INGEST_TOKEN` |
| Page admin renvoie à la connexion | Identifiant ou mot de passe incorrect | Vérifier `ADMIN_USER` et `ADMIN_PASSWORD` dans la fenêtre du collecteur |
| La route de démonstration affiche 404 | C’est le comportement prévu de l’essai | Revenir au tableau et actualiser : l’événement 404 doit y être enregistré |
| Aucun événement n’arrive lorsque le collecteur est arrêté | Namib n’a pas pu transmettre l’événement | Vérifier le journal local Namib puis redémarrer le collecteur; l’échec apparaît dans la console Namib |

Dans `cmd`, utiliser `set "NOM=valeur"`. Dans PowerShell, utiliser `$env:NOM = "valeur"`. Ces syntaxes ne sont pas interchangeables.

## Fichiers du projet

- `server.mjs` — serveur HTTP, authentification, ingestion, validation, rétention, API et route de disponibilité.
- `admin.html` — connexion, filtres, fiches d’erreur, explication intégrée et interface responsive.
- `README.md` — ce guide d’installation et d’utilisation.
- `data/events.jsonl` — journal généré à l’exécution; exclu du dépôt par `.gitignore`.
- Dépôt principal Namib : `../namib/Nuit-de-l-info-2026/` dans l’arborescence locale actuelle.
- Documentation détaillée de l’intégration Namib : `../namib/Nuit-de-l-info-2026/docs/defi-exploitation.md`.

## Limites et préparation de la remise

Le projet est actuellement documenté et utilisable en local. Pour remettre une démo au jury, il reste à publier le dépôt annexe et à déployer le collecteur derrière HTTPS avec des secrets propres à l’environnement. Les valeurs d’exemple et l’adresse `127.0.0.1` ne constituent pas une démo publique. Le lien du dépôt annexe, l’URL de démo et ses identifiants devront être ajoutés à la restitution après publication et déploiement.

Les identifiants affichés ici sont uniquement des valeurs de démonstration locale. Ne pas les conserver sur un serveur public.
