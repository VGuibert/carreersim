# Career Sim

Application Angular 100 % frontend pour comparer un CV PDF à un métier du référentiel ROME,
repérer les compétences à acquérir et consulter des pistes de formation. N8N gère les appels
nécessitant des identifiants et l’analyse du CV ; aucun serveur applicatif supplémentaire n’est
nécessaire.

## Démarrer

```bash
npm install
npm start
```

Ouvrir ensuite `http://localhost:4200`. Pour produire les fichiers statiques :

```bash
npm run build
```

## Connecter N8N

Renseigner les deux URL publiques de webhooks dans `src/environments/environment.ts` :

- `franceTravailSearchWebhookUrl` : reçoit une requête `POST` avec le JSON `{ "title": "..." }`
  et retourne un tableau de métiers ROME.
- `resumeAnalysisWebhookUrl` : reçoit une requête `POST` `multipart/form-data` avec les champs
  `pdf` (PDF) et `code` (code ROME), puis retourne l’analyse.

Ces URL ne doivent contenir aucun identifiant secret. Configurer les identifiants OAuth France
Travail dans les credentials N8N, jamais dans le code Angular. Le navigateur doit pouvoir joindre
les webhooks (HTTPS et CORS autorisant l’origine de l’application). Protéger les webhooks contre les
abus et définir une durée de conservation adaptée aux CV, qui contiennent des données personnelles.

### Contrat du webhook métiers

Le workflow reçoit un `POST` JSON contenant le titre recherché :

```json
{ "title": "Développeur" }
```

Le webhook répond directement avec un tableau. Chaque entrée contient `code` et `metier`,
dont `code` et `libelle` :

```json
[
  {
    "code": "M1434",
    "metier": {
      "code": "M1434",
      "libelle": "Développeur / Développeuse d'audience"
    }
  }
]
```

Le workflow peut utiliser le service France Travail
[ROME fiches métiers](https://api.francetravail.io/partenaire/rome-fiches-metiers/v1/fiches-rome/fiche-metier)
avec ses identifiants côté N8N.

La recherche Angular reste en état de chargement jusqu’à la réponse HTTP du webhook. Dans le nœud
Webhook N8N, configurez la réponse sur **When Last Node Finishes** (ou utilisez un nœud **Respond
to Webhook** placé après la recherche France Travail). Ne choisissez pas **Immediately** et ne
placez pas la réponse avant la fin de la recherche : le navigateur recevrait alors une réponse
vide ou incomplète pendant que le workflow continue en arrière-plan.

### Contrat du webhook d’analyse

Le workflow reçoit le CV dans le champ binaire `pdf` et le code ROME choisi dans le champ
`code`. Il peut utiliser ce code pour récupérer la fiche métier. Après lecture du PDF et
comparaison avec le référentiel du métier, il répond avec un tableau. Le champ `result` de son
premier élément contient le JSON d’analyse sous forme de chaîne :

```json
[
  {
    "result": "{\"competenceFournis\":[\"Java 17\",\"Spring Boot 3\",\"Angular\"],\"competenceCommune\":[\"Data et nouvelles technologies\",\"Qualité\"],\"competenceManquante\":[\"Communication\",\"Multimédia\"]}",
    "": ""
  }
]
```

L’application décode le JSON contenu dans `result` et affiche les compétences fournies par le CV
(`competenceFournis`), communes (`competenceCommune`) et manquantes (`competenceManquante`).
Les compétences communes d’une même catégorie sont regroupées dans une seule carte.
Les anciens formats `competences_communes` / `competences_manquantes` restent acceptés. Dans les
catégories structurées, les noms `competence` ou `categorie` et les listes `competences_associees`,
`competences_identifiees`, `indices` ou `elements_du_profil` sont acceptés. Une catégorie textuelle
`Catégorie : description` est également séparée en nom et description. Si une catégorie ne fournit
pas de liste, `correspondance` ou `note` est affichée comme explication. Les compétences fournies
et manquantes sont facultatives et affichent un état vide si aucune n’est renvoyée.

## Organisation du code

- `src/app/features/analyzer/` : parcours de dépôt du CV, recherche métier et résultats.
- `src/app/core/models/` : contrats métier partagés.
- `src/app/core/services/` : appels HTTP vers les webhooks N8N.
- `src/environments/` : configuration des URL publiques des webhooks.

Le navigateur envoie directement les requêtes à N8N ; ses webhooks doivent donc gérer le CORS et
renvoyer les formats décrits ci-dessus. L’API France Travail nécessite une authentification :
son secret doit rester dans N8N, pas dans l’application frontend.
