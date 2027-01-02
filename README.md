# transportlive.be

Le site qui présente Trajeo, la carte en temps réel des transports en commun belges. L'application est ailleurs, sur trajeo.be. Ce dépôt contient aussi les redirections de transportlive.eu et monbus.be.

Du HTML et du CSS, en français, néerlandais et anglais. Aucun script dans les pages, aucun cookie, aucune ressource prise ailleurs : donc aucun bandeau. Seul le formulaire de la page « Participer », quand il est ouvert, envoie quelque chose à trajeo.be.

## Démarrer

Il faut Node 24. Il n'y a aucun paquet à installer.

```sh
npm run preview    # construit dist/, avec les champs manquants affichés en rouge et les robots refusés
npm run check      # liens, titres, langues, données structurées
docker build --build-arg MODE=preview -t website-transport .
docker run --rm --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 website-transport
npm run check:server               # redirections et en-têtes
npm run check:browser -- 127.0.0.1:8080 --shots    # largeurs, contrastes, clavier ; captures dans report/
```

Le serveur ne répond qu'aux noms du site. Pour le voir dans un navigateur, ajoutez `127.0.0.1 transportlive.be` à votre fichier hosts, puis ouvrez `http://transportlive.be:8080`. Retirez la ligne ensuite.

`check:browser` cherche Chrome, Chromium ou Brave ; sinon, donnez son chemin dans `BROWSER_PATH`.

Pourquoi un script de construction : les pages des trois langues partagent le même en-tête, le même pied, le même tableau et les mêmes liens entre langues. Écrites à la main, elles finiraient par se contredire. Le script tient dans `tools/build*`, sans dépendance.

## Avant la mise en ligne

Tout se règle dans `site.config.json`. `npm run build`, la version publique, **échoue** tant qu'un champ obligatoire est vide.

| Champ | Rôle |
|---|---|
| `publisher.responsible` | **Obligatoire.** La personne ou l'entité qui répond du site |
| `codeLicense` | **Obligatoire.** Le nom de la licence, ou `unpublished` si le code n'est pas publié |
| `publisher.street`, `companyNumber`, `vatNumber` | Facultatifs. Vides, la ligne n'apparaît pas |
| `providersConfirmed` | `false` : la page vie privée dit que OVH et Infomaniak sont « à confirmer ». Passez à `true` une fois les contrats en place |
| `repositoryUrl` | Facultatif. L'adresse publique du code |
| `contributionsOpen` | `false` : la page « Participer » donne l'adresse e-mail. `true` : elle montre le formulaire. Voir plus bas |
| `githubUrl` | L'organisation GitHub du projet. Vide, la ligne disparaît |
| `securityExpires` | Date de fin de `security.txt`, dans l'année. La construction échoue une fois la date passée, et `npm run check` échoue 30 jours avant : vérifiez que contact@trajeo.be est lu, puis repoussez-la |
| `appStatus` | `soon` = « Bientôt en ligne », sans lien. `open` = lien vers l'application |
| `robotsTraining` | `refuse` ou `allow` : les robots qui collectent des textes pour entraîner des modèles. Ceux qui répondent à une question en citant la page sont toujours admis. Gardez le même choix que trajeo.be |

Faites relire les mentions légales et la page vie privée par une personne compétente.

## Tenir le site à jour

- **État des fonctions** : `content/features.json`. `available`, `closed` (construit, mais fermé) ou `preparing`. Les listes, llms.txt et les phrases sur MCP, les photos et le film suivent. Ne mettez `available` que ce qui est en service.
- **Transporteurs** : `content/carriers.json`, avec la date de la vérification.
- **Textes** : `content/fr`, `nl` et `en`. Chaque page commence par son adresse, son titre et sa date `updated`. Changez la date quand le contenu change : elle va dans le plan du site. Une adresse changée casse les liens existants.
- **Robots** : `tools/build/robots.mjs` reprend la liste de `robots.rs` du serveur. Changez les deux ensemble.

### Captures de l'application

Elles montrent des données enregistrées, et les légendes le disent. Pour les refaire, lancez le serveur de l'application avec `FEED_MODE=replay`, puis l'application web, puis :

```sh
npm run screenshots -- http://localhost:18802
npm run share        # images de partage, une par langue
```

Regardez chaque image avant de la garder. Si la date des données change, corrigez aussi `recorded` dans les trois `common.json`.

### Polices

Sofia Sans, sous licence OFL (`assets/fonts/OFL.txt`), réduite aux lettres utiles. Un caractère absent s'affiche dans une autre police. Pour refaire un fichier, avec fonttools et brotli :

```sh
pyftsubset SofiaSans_400Regular.ttf --flavor=woff2 --output-file=assets/fonts/sofia-sans-400.woff2 \
  --layout-features=kern,liga,mark,ccmp,tnum \
  --unicodes=U+0020-007E,U+00A0-00FF,U+0152,U+0153,U+2013,U+2014,U+2018-201E,U+2026,U+20AC,U+2190,U+2192,U+2197,U+2212,U+2248,U+2264,U+2265
```

## Formulaire de participation

La page `join` a deux formulaires HTML, sans script. Ils envoient à `apiUrl` + `/contributions` ; le serveur de l'application répond par une page de ce site, `sent.html` ou `not-sent.html`.

Pour ouvrir, dans cet ordre :

1. Sur le serveur : `CONTRIBUTIONS_ENABLED=true` et `PROJECT_URL=https://transportlive.be`. Désignez aussi un modérateur, ou lisez les demandes avec `bus-backend contributions list`.
2. Ici : `contributionsOpen` à `true`, et `takePart` à `available` dans `content/features.json`.

Pour fermer, faites l'inverse : le site d'abord.

- La politique de sécurité n'autorise l'envoi que sur les trois pages du formulaire (`dist/forms.map`), vers cette seule adresse. `'self'` s'y ajoute parce que Chromium applique la règle à la page de réponse.
- `Referrer-Policy` ne doit pas devenir `no-referrer` : le navigateur n'enverrait plus l'origine, et le serveur refuserait tout.
- Les règles des champs sont dans `tools/build/form.mjs`, et dans `dto.rs` du serveur. Les adresses des pages de réponse sont aussi dans `response.rs` du serveur. Changez les deux côtés ensemble.
- Pas de `autocomplete="off"` sur un champ : le navigateur oublierait le texte au retour en arrière.

`/.well-known/security.txt` donne l'adresse où signaler une faille. Le proxy ne doit garder pour lui que `/.well-known/acme-challenge/`.

## Domaines

`https://transportlive.be` est la seule adresse du site. Les autres noms y mènent en une seule redirection 301. Le chemin est gardé si la page existe, sinon on arrive à l'accueil. Un nom inconnu est refusé (421).

### DNS et certificats

| Nom | Enregistrement |
|---|---|
| `transportlive.be`, `transportlive.eu`, `monbus.be` | `A` (et `AAAA` s'il y a de l'IPv6) vers le serveur |
| `www.` de chacun | `CNAME` vers le nom sans `www`, ou les mêmes `A` et `AAAA` |

**Les six noms ont besoin d'un certificat**, y compris ceux qui ne font que rediriger : le navigateur le vérifie avant de lire la redirection. Un certificat par nom ou un seul pour les six, renouvelé automatiquement (Let's Encrypt par exemple). Si une zone a un enregistrement `CAA`, il doit autoriser cette autorité.

Aucun e-mail ne part de ces trois domaines. Pour que personne ne les imite, ajoutez à chacun : `TXT "v=spf1 -all"`, et `TXT "v=DMARC1; p=reject"` sur `_dmarc`. Ne touchez pas à la zone trajeo.be, qui reçoit contact@trajeo.be.

### Le proxy devant le conteneur

Le conteneur parle HTTP sur le port 8080. Le proxy termine TLS et doit :

- transmettre le nom demandé (`Host`) et le protocole (`X-Forwarded-Proto`) ;
- laisser passer HTTP jusqu'au conteneur. Sa propre redirection vers HTTPS ajouterait une étape : `http://monbus.be` → `https://monbus.be` → le site ;
- garder pour lui les demandes `/.well-known/acme-challenge/`, si les certificats en dépendent.

L'en-tête HSTS dure un an : une fois vu, le navigateur refuse HTTP pour ce nom. Vérifiez les certificats avant d'ouvrir.

### Si le registraire fait les redirections

C'est souvent proposé, et alors transportlive.eu et monbus.be n'ont pas besoin de pointer vers le serveur. Vérifiez trois choses, sinon gardez le conteneur : la redirection est une **301** et non un cadre (« masquée »), elle marche aussi en **https**, avec et sans `www`, et elle garde le chemin ou mène à l'accueil.

```sh
curl -sI https://www.monbus.be/projet    # une seule réponse 301, location: https://transportlive.be/projet
```

## Publication

Trois workflows, comme pour l'application : `ci.yml` vérifie, `merge.yml` fusionne une demande qui porte l'étiquette `merge`, `publish.yml` publie l'image sur Docker Hub depuis `main` ou un tag `v1.2.3`. Les réglages à faire une fois sont en tête de `publish.yml`. Tant qu'un champ obligatoire est vide, `publish.yml` échoue : c'est voulu.

Après la mise en ligne, déclarez le site et `sitemap.xml` dans Google Search Console et Bing Webmaster Tools. Rien ne garantit une place dans les résultats.

## Droits

Code : [AGPL-3.0](LICENSE). Elle ne couvre ni le nom Trajeo, ni l'abeille, ni les données, ni les caractères. Données : LETEC, STIB-MIVB, De Lijn et SNCB-NMBS, open data, CC BY 4.0, modifiées. Fond de carte des captures : OpenFreeMap, © OpenMapTiles, © OpenStreetMap. Pas de logo de transporteur.
