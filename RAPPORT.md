# Rapport de projet — Namib Error Monitor

**Défi :** « Un café, deux sucres, trois erreurs dans les logs »  
**Thème :** Exploitation  
**Application intégrée :** Namib — Nuit de l’info 2026  
**Date du rapport :** 4 décembre 2026  
**État décrit :** version locale documentée et reliée au projet Namib

## 1. Résumé

Namib Error Monitor est un service annexe de collecte et de consultation des erreurs de Namib. Il reçoit des événements authentifiés, les conserve au format JSON Lines pendant sept jours et les présente dans un tableau de bord protégé. Le tableau permet de rechercher un incident par période, type, source, composant ou contenu technique.

L’intégration couvre plusieurs couches présentes dans Namib : le navigateur, l’API d’assistant, le serveur web et le serveur HTTP. Chaque erreur enregistrée contient une date, un composant, un message, un type et une piste de diagnostic. Une pile et des métadonnées sont conservées lorsqu’elles sont disponibles.

La solution fonctionne en local avec Node.js 18 ou plus récent et sans dépendance npm. Une publication et un hébergement public ne sont pas configurés dans l’état décrit par ce rapport.

## 2. Contexte et objectifs

Le défi demande à l’administrateur de retrouver rapidement les erreurs survenues dans les derniers jours, de localiser le composant concerné et d’obtenir un contexte suffisant pour diagnostiquer ou transmettre l’incident.

Les objectifs retenus sont :

1. capter des erreurs aux niveaux réellement utilisés par Namib;
2. enregistrer localement une copie des événements;
3. transmettre ces événements au collecteur lorsqu’il est configuré;
4. proposer une interface administrateur avec filtres et détails techniques;
5. documenter le lancement, la configuration, la démonstration et les fichiers de l’intégration.

## 3. Solution réalisée

La solution comporte deux dépôts locaux :

- **Namib Error Monitor** — serveur collecteur et interface de consultation;
- **Nuit-de-l-info-2026** — application principale qui détecte et transmet les erreurs.

Le serveur principal écrit chaque événement dans `data/errors.jsonl`, puis tente de le transmettre à `/api/events` du collecteur avec un jeton Bearer. Le collecteur valide ce jeton, ajoute l’horodatage de réception et un identifiant, puis ajoute l’événement à `data/events.jsonl`. L’interface interroge l’API de lecture, protégée par HTTP Basic.

```mermaid
flowchart LR
    A[Erreur dans Namib] --> B{Origine}
    B -->|Navigateur| C[index.html : error et unhandledrejection]
    C --> D[POST /api/logs/client]
    B -->|API, web, HTTP| E[server.mjs : logError]
    D --> E
    E --> F[Journal local Namib]
    E -->|Bearer token| G[POST /api/events]
    G --> H[Journal JSONL du collecteur]
    H --> I[API de lecture authentifiée]
    I --> J[Tableau de bord administrateur]
```

## 4. Types d’erreurs et diagnostic

| Type | Déclencheurs couverts | Exemple de diagnostic |
|---|---|---|
| Navigateur | Erreur JavaScript non gérée, promesse rejetée ou ressource non chargée | Indication de page, de composant et pile d’appel si disponible |
| API | Clé IA absente, réponse fournisseur en erreur, réponse vide ou échec de requête | Configuration `OPENAI_API_KEY`, statut fournisseur ou pile |
| Serveur web | Route ou ressource statique introuvable | Chemin, méthode HTTP et statut 404 |
| Serveur HTTP | Erreur de protocole ou connexion interrompue | Message et pile technique |
| Application | Composant ne correspondant pas aux catégories précédentes | Message et contexte envoyés par la source |

Le type est calculé à partir du nom du composant (`navigateur/...`, `api/...`, `serveur-web`, `serveur-http`) si la source ne l’a pas fourni. Le tableau affiche une « cause à vérifier » : c’est une piste de diagnostic, pas une affirmation automatique de la cause racine. La fiche conserve toujours le contexte et indique explicitement si aucune pile ou métadonnée n’a été fournie.

Namib ne possède pas de base SQL dans cette réalisation. Les erreurs de base de données ou de requête SQL ne sont donc pas applicables.

## 5. Parcours de l’événement : exemple 404

1. L’utilisateur demande `/fichier-inexistant` sur Namib.
2. `server.mjs` ne trouve pas la ressource dans la liste des fichiers servis et répond HTTP 404.
3. Le serveur appelle `logError("serveur-web", ...)` avec le message `Ressource introuvable` et les métadonnées du chemin, de la méthode et du statut.
4. Namib écrit l’événement dans son journal local.
5. Si l’URL et le jeton du collecteur sont définis, Namib envoie le même événement au collecteur.
6. L’administrateur le consulte sur le tableau de bord et peut filtrer sur le type `Serveur web`, le composant `serveur-web`, la source `Namib` ou le texte de l’erreur.

Le statut HTTP 404 est attendu pour cet essai. La réussite se vérifie par la présence de l’événement dans le journal, pas par une réponse 200 à la page absente.

Un second exemple concerne l’API d’assistant : sans `OPENAI_API_KEY`, `/api/chat` répond 503 et journalise un diagnostic indiquant la configuration manquante. Le message reste consultable même si l’API distante n’est pas disponible.

## 6. Interface administrateur

L’interface est servie sur `/admin` par le collecteur. Après authentification, elle propose :

- recherche textuelle dans le message, le type, le composant, la source, le diagnostic, la pile et les métadonnées;
- filtre par période : 24 heures, 3 jours ou 7 jours;
- filtres par type, source et composant, alimentés par les événements de la période choisie;
- action pour effacer tous les filtres et action pour actualiser;
- résumé du nombre d’erreurs, des composants touchés et de l’heure de la dernière erreur;
- fiches affichant horodatage, type, source, composant, message et cause à vérifier;
- panneau de détails pour chaque événement, avec diagnostic, pile éventuelle, métadonnées, heure de réception et identifiant;
- aide intégrée décrivant le parcours des erreurs, les catégories et l’exemple 404.

Les valeurs reçues sont insérées dans le DOM comme du texte pour éviter qu’un message d’erreur soit interprété comme du HTML.

## 7. Fichiers et responsabilités

### Dépôt annexe `namib-error-monitor`

- `server.mjs` — serveur HTTP, authentification, routes `/api/events`, `/healthz`, `/admin`, validation, rétention et filtres API.
- `admin.html` — interface administrateur, filtres d’affichage, diagnostics, explication intégrée et styles responsives.
- `README.md` — instructions d’installation, de lancement, de configuration et d’utilisation.
- `RAPPORT.md` — présent rapport.
- `.gitignore` — exclut `data/` des fichiers versionnés.
- `data/events.jsonl` — journal créé à l’exécution.

### Projet principal Namib

- `server.mjs:20-47` — classification des types et création des pistes de diagnostic.
- `server.mjs:49-82` — fonction `logError`: génération de l’événement, écriture locale et transmission au collecteur.
- `server.mjs:143-163` — endpoint `POST /api/logs/client` pour les signalements du navigateur.
- `server.mjs:165-211` — journalisation des erreurs de l’API d’assistant.
- `server.mjs:220-240` — journalisation des ressources introuvables et erreurs de fichiers du serveur web.
- `server.mjs:250` — écoute des erreurs de protocole HTTP.
- `index.html:1365-1383` — écoute des erreurs JavaScript, des ressources et des promesses rejetées; envoi vers Namib.
- `.gitignore:1` — exclusion du journal local `data/`.
- `docs/defi-exploitation.md` — guide de lancement conjoint, démo, types d’erreurs et références aux fichiers.

## 8. API et données

### Ingestion

`POST /api/events` accepte un événement JSON si l’en-tête `Authorization` contient le jeton d’ingestion. Le champ `message` doit être une chaîne non vide. Le corps maximal est de 48 Ko. Le collecteur ajoute `id`, `receivedAt` et `level`, puis conserve notamment :

- `timestamp`, `receivedAt`, `id`, `level`;
- `type`, `source`, `component`, `message`, `diagnostic`;
- `details` (pile ou détails techniques, si disponibles);
- `metadata` (objet de contexte, par exemple chemin, méthode et statut).

L’ingestion acceptée répond `202`. Un jeton absent ou incorrect répond `401`; un JSON invalide ou un message vide est rejeté.

### Consultation

`GET /api/events` exige l’authentification HTTP Basic et accepte `days`, `q`, `type`, `source` et `component`. `days` est limité à sept jours. Les filtres du tableau de bord utilisent les mêmes valeurs et la recherche couvre les informations techniques.

### Disponibilité

`GET /healthz` répond `200` lorsque le collecteur est en fonctionnement.

## 9. Installation et configuration locale

Prérequis : Node.js 18 ou supérieur. Aucune dépendance externe n’est requise.

Avec Windows `cmd`, démarrer le collecteur dans une première fenêtre :

```cmd
cd /d "C:\Users\rahme\OneDrive\Bureau\namib-error-monitor"
set "INGEST_TOKEN=namib-demo-token-change-me"
set "ADMIN_USER=admin"
set "ADMIN_PASSWORD=cafe-deux-sucres"
node server.mjs
```

Puis démarrer Namib dans une deuxième fenêtre :

```cmd
cd /d "C:\Users\rahme\OneDrive\Bureau\namib\Nuit-de-l-info-2026"
set "ERROR_MONITOR_URL=http://127.0.0.1:4174/api/events"
set "ERROR_MONITOR_TOKEN=namib-demo-token-change-me"
node server.mjs
```

Adresses locales : Namib sur `http://127.0.0.1:4173`, interface sur `http://127.0.0.1:4174/admin`, disponibilité du collecteur sur `http://127.0.0.1:4174/healthz`. Les identifiants de démonstration sont `admin` / `cafe-deux-sucres`.

Les variables d’environnement s’appliquent au terminal où elles ont été définies. Si Namib est déjà lancé, il faut arrêter cette instance avant de la redémarrer avec les variables de transmission. `EADDRINUSE` indique qu’un autre serveur occupe déjà le port.

## 10. Vérifications manuelles effectuées

Les essais ont été réalisés sur les deux serveurs locaux en fonctionnement :

| Scénario | Résultat observé |
|---|---|
| `GET /healthz` sur le collecteur | HTTP 200 et `ok: true` |
| Ouvrir une route inexistante de Namib | HTTP 404 attendu; l’événement est présent dans les deux journaux |
| Filtrer la collecte sur `type=Serveur web` | Les événements 404 de démonstration sont retournés avec le chemin et le statut |
| Envoyer une question à l’API sans `OPENAI_API_KEY` | HTTP 503 attendu; l’événement `API` explique que la clé manque |
| Filtrer la collecte sur `type=API` | L’événement de configuration manquante est retourné |

Ces vérifications sont des essais manuels de parcours. Le dépôt annexe ne contient pas de suite de tests automatisés ni de commande `npm test`.

## 11. Limites et sécurité

- Seules les erreurs détectées par les écouteurs du navigateur ou explicitement journalisées par le serveur sont collectées. Une erreur entièrement silencieuse, attrapée puis ignorée par un composant, ne remonte pas automatiquement.
- Les piles techniques dépendent du contexte d’origine; les erreurs sans pile utilisent le diagnostic et les métadonnées disponibles.
- Les journaux sont des fichiers locaux sans base de données ni sauvegarde intégrée.
- La valeur par défaut écoute sur `127.0.0.1`, ce qui convient à la démonstration locale, pas à une démo accessible au jury.
- Les identifiants et jetons d’exemple sont publics dans la documentation. Avant un hébergement, générer des secrets propres, configurer HTTPS et ne jamais publier les valeurs privées.
- Aucun hébergement public ni URL de démo n’est configuré dans l’état décrit. Le dépôt annexe n’a pas encore de lien distant configuré.

## 12. Conclusion et suite de remise

Les critères fonctionnels du défi sont couverts dans l’environnement local : collecte sur plusieurs couches, recherche des erreurs récentes, affichage du composant, du message, du diagnostic et du contexte technique. La documentation explique aussi l’installation et l’intégration au projet principal.

Pour une remise complète au jury, il reste à publier le dépôt annexe et à héberger le collecteur en HTTPS, puis à fournir l’URL de démonstration et les identifiants correspondants. Ces liens ne sont pas inventés dans ce rapport car ils ne sont pas encore disponibles.
