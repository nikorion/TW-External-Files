# TW-External-Files

[English](README.md) · **Français**

![Statut](https://img.shields.io/badge/statut-exp%C3%A9rimental-orange)
![TiddlyWiki](https://img.shields.io/badge/TiddlyWiki-%E2%89%A55.3.0-blue)

Source du plugin [TiddlyWiki](https://tiddlywiki.com) `$:/plugins/nikorion/external-files` (External Files). Sur un wiki servi par Node.js, un fichier binaire glissé ou importé (image, PDF, son…) est écrit dans le dossier `files` du wiki, et le wiki n'en garde qu'un petit tiddler qui pointe vers lui (`_canonical_uri`). La page envoyée au navigateur ne transporte plus tous les fichiers encodés en base64.

Ce README s'adresse à qui veut modifier le plugin. Le mode d'emploi se trouve dans le readme du plugin lui-même (`src/external-files/language/<lang>/readme.tid`).

## Installation

**Démo en ligne** : [nikorion.github.io/TW-External-Files](https://nikorion.github.io/TW-External-Files/), pour lire la documentation et voir les réglages. La démo est un wiki mono-fichier, où le plugin reste inactif.

**Depuis la bibliothèque de plugins nikorion** (TiddlyWiki propose ensuite chaque nouvelle version en mise à jour) :

1. Sur [nikorion.github.io/TW-Plugin-Library](https://nikorion.github.io/TW-Plugin-Library/), glissez le bouton **Bibliothèque de plugins nikorion** sur votre wiki (une fois par wiki).
2. Ouvrez *Panneau de configuration → Plugins → Obtenir d’autres plugins → Ouvrir la bibliothèque de plugins*, choisissez l’onglet nikorion et installez **External Files**.

**À la main** : téléchargez [`TW-External-Files-Plugin.json`](https://nikorion.github.io/TW-External-Files/TW-External-Files-Plugin.json) et glissez-le sur votre wiki.

Dans les deux cas, enregistrez, puis **redémarrez le serveur Node.js** : la route d’envoi et les commandes n’existent qu’une fois le plugin chargé par le serveur. Déclaré pour TiddlyWiki 5.3.0 ou plus récent ; seule la version 5.4.1 a été testée.

## Démarrer

```bash
pnpm install
pnpm dev      # wiki de dev avec rechargement à chaud ; l'URL (port libre au hasard) s'affiche au lancement
pnpm lint     # ESLint sur src/external-files/modules/
pnpm build    # dist/TW-External-Files-Plugin.json et la démo dans docs/
```

`pnpm build` demande le lien symbolique `nikorion/external-files` dans `TIDDLYWIKI_PLUGIN_PATH` (`pnpm dev` s'en passe). Le wiki de dev écrit ses fichiers dans `wiki/files/`, ignoré par git. Sa page Demo indique si le serveur fait tourner le plugin, les réglages en cours, les tiddlers qui pointent vers un fichier et les tiddlers binaires encore intégrés.

La démo publiée est un wiki mono-fichier : le plugin y est installé mais reste inactif, comme sur tout wiki qui n'est pas servi par Node.js.

## Organisation des sources

| Chemin (sous `src/external-files/`) | Rôle |
|---|---|
| `modules/routes/upload.js` | route serveur `POST /external-files/upload` |
| `modules/routes/status.js` | route serveur `GET /external-files/status` |
| `modules/startup.js` | côté navigateur : hook d'import, bouton de barre d'outils |
| `modules/utils.js` | réglages et règles de noms de fichier, communs aux deux côtés |
| `modules/commands/` | commandes `--external-files-out`, `--external-files-in`, `--external-files-export` |
| `modules/move.js` | ce que les deux premières commandes partagent : options, réécriture sûre d’un fichier de tiddler |
| `modules/node-files.js` | le dossier `files` sur le disque, commun à la route et aux commandes |
| `modules/server-mark.js` | note qu’un serveur tourne pour le wiki |
| `buttons/externalise.tid` | le bouton de barre d'outils |
| `notifications/` | notifications d'échec et de réussite |
| `settings.tid`, `default-config.multids` | onglet de réglages et valeurs par défaut |
| `language/` | chaînes (`lingo.tid`), readme, historique et licence par langue |

## Fonctionnement

**Côté navigateur.** Au chargement, `startup.js` vérifie que le wiki est synchronisé avec un serveur TiddlyWiki (adaptateur de synchronisation `tiddlyweb`) et que ce serveur répond à `GET external-files/status`. Sans ces deux conditions, rien ne change : wiki mono-fichier, ou serveur lancé avant l'installation du plugin. Ensuite, le hook `th-importing-file` prend en charge chaque fichier glissé ou importé *avant* que le cœur ne le lise dans le wiki. Un fichier binaire d'un type configuré et au-dessus du seuil de taille est envoyé avec `fetch`, tel quel dans le corps de la requête. En cas de réussite, le hook remet à la fenêtre d'import un tiddler avec `title`, `type` et `_canonical_uri`, sans texte. En cas d'échec, une notification en donne la raison et le fichier suit l'import normal.

**Côté serveur.** La route lit la requête en flux (`bodyFormat: "stream"`) : ni base64, ni JSON, ni limite de taille autre que le réglage. Elle exige `X-Requested-With: TiddlyWiki` et le droit `writers`, comme toute écriture dans le wiki. Le corps part dans un fichier temporaire `files/.external-files-<aléatoire>.part`, haché au passage (SHA-256), et n'est renommé qu'une fois complet : un envoi interrompu ou refusé ne laisse rien. Chaque erreur devient une réponse JSON (`{error, message}`) ; aucune exception n'est levée, donc le serveur ne s'arrête jamais sur une mauvaise requête.

**Noms de fichier.** `utils.sanitiseFileName` garde le nom lisible : normalisation NFC, caractères de contrôle retirés, `/ \ : * ? " < > |` remplacés par `_`, points de tête et points ou espaces de fin retirés, noms de périphériques Windows (`CON`, `NUL`, `COM1`…) préfixés par `_`. Le nom ne peut donc jamais sortir du dossier `files` ; la route le revérifie avec `path.resolve`. L'URI est construite avec `encodeURIComponent` et toujours relative (`files/ma%20photo.png`) : elle marche sous Node.js et dans un wiki mono-fichier enregistré à côté de son dossier `files`. Un `/files/…` absolu casserait le cas mono-fichier.

**Collisions.** Même nom et même contenu : le fichier existant est repris (`status: "reused"`). Même nom, autre contenu : `photo-2.png`, `photo-3.png`… (réglage `rename`, par défaut) ou le fichier est remplacé (réglage `overwrite`).

**Bouton de barre d'outils.** Affiché sur un vrai tiddler binaire qui contient encore son texte, quand le serveur fait tourner le plugin. Il décode le texte base64 en `Blob`, l'envoie par la même route, puis enregistre le tiddler sans son texte et avec `_canonical_uri`. Le titre et les autres champs restent, donc liens et transclusions marchent toujours. L'adaptateur de fichiers enregistre un tiddler qui a un `_canonical_uri` en fichier `.tid` et supprime les anciens fichiers `.png` et `.meta`.

**Commandes sortir et remettre.** Elles réécrivent directement les fichiers de tiddlers sur le disque et ne touchent pas au wiki en mémoire : la synchronisation n’a donc rien à enregistrer derrière elles. Chaque tiddler est traité à part : le nouveau fichier est écrit et comparé (SHA-256 ou octet par octet), et l’ancien n’est supprimé qu’ensuite. Le chemin vient de `$tw.utils.generateTiddlerFileInfo`, comme quand TiddlyWiki enregistre. Un tiddler dont le fichier en contient plusieurs, ou se trouve hors du dossier du wiki, est laissé de côté et signalé. Un serveur en marche garderait les anciens tiddlers en mémoire : à son démarrage, il laisse son numéro de processus dans un fichier du dossier temporaire, et les deux commandes refusent de s’exécuter tant que ce processus existe (`force` passe outre).

**Commande exporter.** Le modèle est rendu à travers un objet qui hérite du wiki et ne remplace que `getTiddler`, qui renvoie les tiddlers avec leurs fichiers intégrés. Modifier le vrai wiki ferait écrire ces fichiers dans le dossier `tiddlers` par l’adaptateur de fichiers. Sans modèle indiqué, la commande prend celui du `--build index` habituel (`$:/plugins/tiddlywiki/tiddlyweb/save/offline`, sinon `$:/core/save/all`).

**Réglages.** Les quatre tiddlers `$:/config/nikorion/external-files/…` sont lus par le navigateur et par le serveur, depuis la copie du wiki que tient le serveur : une seule source pour le seuil, la limite, les types et la règle de collision.

## Tests

Faits à la main le 2026-12-03 avec TiddlyWiki 5.4.1, Node.js 26 et Firefox, sur le wiki de dev (`pnpm dev`) :

- route : réponse à `GET status` ; refus sans `X-Requested-With` (403) ; nom avec espaces et accents écrit puis relu par `/files/` ; même nom et même contenu repris ; même nom et autre contenu renommé `-2` ; `../../evil.png`, `..\evil.png`, `CON.png`, `a<b>|c?.png` nettoyés, rien d'écrit hors de `files/` ; nom vide ou absent refusé (400) ;
- taille maximale : refus (413) annoncé par `Content-Length`, et en cours de flux sans lui ; client coupé à mi-envoi ; aucun fichier `.part` restant, serveur toujours en service ;
- navigateur, par glisser-déposer et par le bouton d'import : fichier au-dessus du seuil écrit à part et affiché depuis `files/`, fichier en dessous gardé intégré ; fichier trop gros : notification, puis import normal ; collision de noms ; bouton sur un tiddler intégré, avec un titre sans extension (`logo` → `files/logo.png`) et avec un fichier identique déjà présent ;
- `wiki/tiddlers/` après ces opérations : seulement des fichiers `.tid`, ni `.png` ni `.meta` ;
- démo mono-fichier ouverte depuis le disque : plugin inactif, import normal, un lien `files/…` affiche le fichier posé à côté du HTML.

Commandes, le 2026-12-26, avec TiddlyWiki 5.4.1 et Node.js 26, sur des copies de deux vrais wikis (dont un de 3 835 tiddlers, 304 fichiers sortis, 74 Mio) :

- chaque fichier sorti est identique à l’original (SHA-256) ; après `--external-files-in`, le dossier `tiddlers` revient à son état de départ, à l’octet près ;
- les exports faits avant et après le transfert contiennent les mêmes tiddlers, champ par champ, sauf la liste des chemins de fichiers que TiddlyWiki génère ;
- page envoyée par le serveur : 128 Mio avant, 29 Mio après, et tous les liens répondent ;
- mêmes noms, accents, fichier manquant, plusieurs tiddlers dans un fichier JSON, serveur en marche ; les deux exports ouverts depuis le disque dans Chrome et Firefox, images et police WOFF2 affichées.

## Travaux antérieurs

Le plugin ImportToExternalFile de Saq Imtiaz (2021) avait la même idée, par une route d'envoi et le hook `th-importing-tiddler`. Son dépôt n'indique aucune licence, donc aucun morceau de son code n'est repris ici : ce plugin est écrit de zéro. Il lit le fichier avant qu'il n'entre dans le wiki, envoie les octets bruts au lieu de base64 dans du JSON, ne lève jamais d'exception dans le serveur et construit des URI relatives avec des `/` sur tous les systèmes.

## Licence

MIT — voir `LICENSE`.
