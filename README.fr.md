# TW-External-Files

[English](README.md) · **Français**

![Statut](https://img.shields.io/badge/statut-exp%C3%A9rimental-orange)
![TiddlyWiki](https://img.shields.io/badge/TiddlyWiki-%E2%89%A55.3.0-blue)

Source du plugin [TiddlyWiki](https://tiddlywiki.com) `$:/plugins/nikorion/external-files` (External Files). Sur un wiki servi par Node.js, un fichier binaire glissé ou importé (image, PDF, police…) est écrit dans le dossier `files` du wiki, et le wiki n'en garde qu'un petit tiddler qui pointe vers lui (`_canonical_uri`). La page envoyée au navigateur ne transporte plus tous les fichiers encodés en base64.

Ce README s'adresse à qui veut modifier le plugin. Le mode d'emploi se trouve dans le readme du plugin lui-même (`src/external-files/language/<lang>/readme.tid`).

## Installation

Pas encore publié : ni dépôt GitHub, ni démo, ni entrée dans la bibliothèque de plugins nikorion pour l'instant.

Pour un wiki local : construisez le plugin (`pnpm build`, ci-dessous), glissez `dist/TW-External-Files-Plugin.json` sur le wiki, enregistrez, puis **redémarrez le serveur Node.js**. La route d'envoi n'existe sur le serveur qu'une fois le plugin chargé par lui. Déclaré pour TiddlyWiki ≥ 5.3.0 ; seule la version 5.4.1 a été testée.

## Démarrer

```bash
pnpm install
pnpm dev      # wiki de dev avec rechargement à chaud ; l'URL (port libre au hasard) s'affiche au lancement
pnpm lint     # ESLint sur src/external-files/modules/
pnpm build    # dist/TW-External-Files-Plugin.json et la démo dans docs/
```

`pnpm build` demande le lien symbolique `nikorion/external-files` dans `TIDDLYWIKI_PLUGIN_PATH` (`pnpm dev` s'en passe). Le wiki de dev écrit ses fichiers dans `wiki/files/`, ignoré par git. Son bac à sable indique si le serveur fait tourner le plugin, les réglages en cours, les tiddlers qui pointent vers un fichier et les tiddlers binaires encore intégrés.

La démo publiée est un wiki mono-fichier : le plugin y est installé mais reste inactif, comme sur tout wiki qui n'est pas servi par Node.js.

## Organisation des sources

| Chemin (sous `src/external-files/`) | Rôle |
|---|---|
| `modules/routes/upload.js` | route serveur `POST /external-files/upload` |
| `modules/routes/status.js` | route serveur `GET /external-files/status` |
| `modules/startup.js` | côté navigateur : hook d'import, bouton de barre d'outils |
| `modules/utils.js` | réglages et règles de noms de fichier, communs aux deux côtés |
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

**Réglages.** Les quatre tiddlers `$:/config/nikorion/external-files/…` sont lus par le navigateur et par le serveur, depuis la copie du wiki que tient le serveur : une seule source pour le seuil, la limite, les types et la règle de collision.

## Tests

Faits à la main le 2026-12-03 avec TiddlyWiki 5.4.1, Node.js 26 et Firefox, sur le wiki de dev (`pnpm dev`) :

- route : réponse à `GET status` ; refus sans `X-Requested-With` (403) ; nom avec espaces et accents écrit puis relu par `/files/` ; même nom et même contenu repris ; même nom et autre contenu renommé `-2` ; `../../evil.png`, `..\evil.png`, `CON.png`, `a<b>|c?.png` nettoyés, rien d'écrit hors de `files/` ; nom vide ou absent refusé (400) ;
- taille maximale : refus (413) annoncé par `Content-Length`, et en cours de flux sans lui ; client coupé à mi-envoi ; aucun fichier `.part` restant, serveur toujours en service ;
- navigateur, par glisser-déposer et par le bouton d'import : fichier au-dessus du seuil écrit à part et affiché depuis `files/`, fichier en dessous gardé intégré ; fichier trop gros : notification, puis import normal ; collision de noms ; bouton sur un tiddler intégré, avec un titre sans extension (`logo` → `files/logo.png`) et avec un fichier identique déjà présent ;
- `wiki/tiddlers/` après ces opérations : seulement des fichiers `.tid`, ni `.png` ni `.meta` ;
- démo mono-fichier ouverte depuis le disque : plugin inactif, import normal, un lien `files/…` affiche le fichier posé à côté du HTML.

## Travaux antérieurs

Le plugin ImportToExternalFile de Saq Imtiaz (2021) avait la même idée, par une route d'envoi et le hook `th-importing-tiddler`. Son dépôt n'indique aucune licence, donc aucun morceau de son code n'est repris ici : ce plugin est écrit de zéro. Il lit le fichier avant qu'il n'entre dans le wiki, envoie les octets bruts au lieu de base64 dans du JSON, ne lève jamais d'exception dans le serveur et construit des URI relatives avec des `/` sur tous les systèmes.

## Licence

MIT — voir `LICENSE`.
