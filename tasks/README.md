# Plan de réalisation — TunL v1

70 fiches en 11 jalons, toutes écrites. Chaque fiche tient dans **une session opencode** du modèle local.
L'orchestrateur (Claude) écrit les fiches détaillées **par lots** : chaque lot est ajusté après relecture de ce que
le modèle a réellement livré. Une fiche qui cite des signatures de code pas encore écrit finirait par mentir.

## Où on en est (2026-11-01)

- Lots 1 à 5 : **validés** (T01 → T30). Revue du lot 5 le 2026-10-20 : quatre défauts corrigés et figés
  (`e2e/review-lot5.spec.ts`, `src-tauri/src/sftp/transfer_reserve_tests.rs`), voir le commit de revue.
- Lot 6 : **validé** (T28c, T30b, T31 → T39). Revue du 2026-10-22 : deux défauts figés (`e2e/review-lot6.spec.ts`,
  `src-tauri/src/model/review_lot6_tests.rs`). T40 (revue de sécurité, faite par Claude) validée le 2026-10-25 : paquets du brouillon `v0.1.0` vérifiés, `.rpm` testé par Florian.
- Lot 7 : **validé** (T43 → T53), issu de la revue globale du 2026-10-27 (`docs/09-revue-globale.md`). Revue du
  2026-10-30 : le focus sur « Nom » de T44 ne marchait qu'au démarrage de l'app (son test passait par chance de
  timing, et la file de `dev` ne lance pas les e2e), corrigé et figé (`e2e/review-lot7.spec.ts`).
- Lot 8 : **validé** (T54 → T60, M10 : SFTP et onglets). Revue du 2026-10-31 : T59 relancée (job #78) puis
  complétée (titre d'un doublon, garde du dialogue de fermeture, `tabsRightOf`), critères visuels vérifiés sur
  captures du mock.
- Lot 9 : **prêt** (T61 → T64c, M10 : commandes enregistrées, clés SSH, RDP rapide, volets), écrit le 2026-11-01.
  Ordre conseillé : celui du tableau M10 (chaque fiche dépend de la précédente). Décisions prises à l'écriture :
  `docs/10-fonctions-a-venir.md` § « Décisions prises à l'écriture du lot 9 ».
- Jour, utilisable : une adresse `rdp://` (ou le champ « connexion rapide » de l'accueil) ouvre un onglet RDP direct, sans enregistrer une connexion (T63).
- À partir de T17b, `npm run review` démarre aussi les conteneurs SSH de test (podman, `npm run test:ssh`).
- En attente de Florian, dans la vraie app (`npm run tauri dev`) :
  - T10 et T11 : créer, modifier et supprimer une connexion, avec un bastion (voir « À regarder » des deux fiches) ;
  - T05 : instance unique, taille de fenêtre retenue ;
  - T12 et T15b : un mot de passe dans KWallet, l'import de ton vrai `~/.ssh/config` ;
  - T21 et T21b : **la première vraie session SSH** (sans bastion jusqu'à T22), avec un serveur absent de ton
    `~/.ssh/known_hosts` pour voir le dialogue de clé d'hôte.
  - T22 : une session derrière un vrai bastion (puis deux) ;
  - T25 → T26b : un onglet SFTP sur un de tes serveurs : parcourir, actions, téléchargement (`nom (1).ext`, aucun
    `.part` après annulation), envoi par le sélecteur et par glisser-déposer depuis Dolphin ;
  - T28b (FreeRDP 3 installé) : une session RDP directe, puis via bastion ; T29 : un réveil réel ; T30 : les pastilles
    sur ton réseau.
  - T28c : une session RDP via bastion, deux fois de suite : la 2ᵉ ne redemande pas le certificat ;
  - T30b : F5 dans la vraie app ferme les sessions SSH (`ss -tn` côté serveur) ; le focus revient au terminal ;
  - T31 → T32 : les Paramètres sur tes vraies données, un export puis un import dans un profil vide ;
  - T33 : la coche qui se dessine, et le tunnel en thème clair ; T34 : l'anneau de focus sur un onglet, les
    infobulles de la barre SFTP ;
  - T35 : la barre TunL sous KDE (déplacer, double-clic pour maximiser, Fermer rougit au survol) ;
  - T36 → T38 : un `npm run tauri build` (paquet `tunl`, entrée de menu, icône), puis le Flatpak (`flatpak-builder`).

## Comment Florian fait tourner une fiche

Objectif fixé par Florian (2026-09-26) : **économiser au maximum le quota Claude** et voir jusqu'où va le modèle
local. Claude n'intervient donc qu'**une fois par lot**, pas une fois par fiche.

```bash
cd ~/Documents/GitHub/TunL && opencode      # une session neuve par fiche
/tache T06                                  # le modèle code jusqu'à ce que `npm run review` soit vert
```

`/tache` impose le bon modèle et la méthode qui tient dans le contexte du modèle local : index de la fiche, tests
écrits par `scripts/contract-tests.mjs`, lectures ciblées, reprise après compaction. Un simple message (« Tu
t'occupes de T10 ») fonctionne aussi, puisque les règles sont dans `AGENTS.md`, mais sans ces rappels.

Après chaque fiche :
1. **Contrôle rapide, sans Claude** : `npm run review` (1 à 2 minutes). Il inclut `npm run rules` : règles projet,
   et tests du contrat de toutes les fiches livrées restés intacts. Les e2e échouent aussi sur une erreur console,
   et `expectSaneUi` vérifie la mise en page sans captures (voir `AGENTS.md`).
   - Vert : jeter un œil à l'app (`npm run tauri dev`, section « À regarder » de la fiche), puis fiche suivante.
   - Rouge, ou modèle arrêté sur un blocage : nouvelle session opencode, puis `/repare T06`. Le modèle relance la
     recette et corrige son code sans toucher aux tests.
   - Toujours rouge après `/repare` : prendre le modèle de la colonne **Repli**, ou demander à Claude
     « débloque T06 ».
2. **En fin de lot**, un seul message à Claude : « revue du lot N et écris le lot N+1 ». Claude relit tout le lot
   d'un coup : recette, exceptions `project-rules: allow`, tableau « Where it stands » du `README.md`, captures ciblées.
   Il corrige si besoin, transforme chaque défaut trouvé en contrôle automatique, puis écrit les fiches suivantes.

Noter au fil de l'eau ce qui cloche à l'écran (texte, alignement, couleur) : Claude le traitera à la revue de lot.

## Statuts

`à écrire` (fiche pas encore détaillée) → `prête` → `livrée` (le modèle a fini, `npm run review` vert) → `validée`
(relue par Claude à la revue du lot). Ce que Florian doit voir dans la vraie app est listé dans « Où on en est ».

## Jalons et fiches

### M0 — Fondations

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T01 | Initialiser le dépôt (Vite + React + Tauri 2 + Biome + Vitest) | — | moyen | Sonnet 5 · medium | validée |
| T02 | Design system : shadcn, tokens TunL, polices, thème, galerie | T01 | moyen | Sonnet 5 · medium | validée |
| T03 | i18n (en / fr) : infrastructure, clés typées, test de parité | T02 | faible | Haiku 4.5 · low | validée |
| T04 | Coquille de l'app (TopBar, Sidebar, TabBar, StatusBar, accueil vide), textes via i18n | T03 | moyen | Sonnet 5 · medium | validée |
| T05 | Socle Rust (AppError, chemins, état, logs, ts-rs) + `ipc.ts` et mock | T04 | moyen | Sonnet 5 · high | validée |
| T05b | Tests de recette dans le navigateur (Playwright) + `npm run review` | T05 | faible | Sonnet 5 · low | validée |

### M1 — Connexions

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T06 | Modèle de données Rust + validation + bindings + tests | T05b | moyen | Sonnet 5 · medium | validée |
| T07 | Store JSON atomique, `.bak`, `.corrupt`, migrations, permissions 0600 | T06 | moyen | Sonnet 5 · high | validée |
| T08 | Commandes CRUD connexions / groupes / réglages + ipc + mock | T07 | faible | Sonnet 5 · low | validée |
| T09 | Stores zustand + Sidebar branchée (sections, filtre, menu contextuel) | T08 | moyen | Sonnet 5 · medium | validée |
| T10 | Éditeur de connexion — Général + Authentification | T09 | moyen | Sonnet 5 · medium | validée |
| T11 | Éditeur de connexion — Réseau (bastion, WoL) + Avancé (SSH, RDP) | T10 | moyen | Sonnet 5 · medium | validée |
| T12 | Trousseau (oo7) : `secret_set/has/delete` + secrets dans l'éditeur | T11 | moyen | Opus 5 · high | validée |
| T13 | Palette de commandes + connexion rapide + aide des raccourcis (F1) | T15b | moyen | Sonnet 5 · medium | validée |
| T14 | Accueil : cartes favoris / récents, premier lancement | T13 | faible | Sonnet 5 · low | validée |
| T15 | Import `~/.ssh/config` : parseur, aperçu, application (backend + mock) | T12 | moyen | Sonnet 5 · medium | validée |
| T15b | Import `~/.ssh/config` : dialogue (tableau, sélection, groupe) | T15 | faible | Sonnet 5 · medium | validée |

### M2 — SSH

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T16 | Environnement de test podman (cible, bastion, hôte caché, clés de test) | T05b | moyen | Sonnet 5 · medium | validée |
| T17 | Prompts et `known_hosts` : `PromptBroker`, fichier des clés d'hôte, erreurs SSH (Rust) | T12 | moyen | Opus 5 · high | validée |
| T17b | Poignée de main SSH : TCP, confiance dans la clé d'hôte, tests contre podman | T17, T16 | **élevé** | Opus 5 · high | validée |
| T18 | Authentification : mot de passe, clé + passphrase, agent, keyboard-interactive | T17b | **élevé** | Opus 5 · high | validée |
| T19 | Session shell : PTY, flux d'octets, registre de sessions, `ssh_open` / `write` / `resize` / `close`, mock | T18 | **élevé** | Opus 5 · high | validée |
| T19b | Clés d'hôte : `known_hosts` lu comme OpenSSH (haché, jokers, `@revoked`), type de clé changé = refus | T19 | moyen | Opus 5 · high | validée |
| T20 | Composant terminal xterm.js 6 (thèmes, ajustement, recherche, liens, copier / coller, zoom) | T19 | moyen | Sonnet 5 · medium | validée |
| T21 | Onglets de session : terminal branché, étapes, erreur, fin, reconnexion, StatusBar | T20, T19b | moyen | Sonnet 5 · medium | validée |
| T21b | Prompts (clé d'hôte, mot de passe, passphrase, 2FA) et clé d'hôte changée | T21 | moyen | Sonnet 5 · medium | validée |

### M3 — Bastion

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T22 | Chaîne de bastions : résolution, cycles, direct-tcpip + connect_stream, étapes | T21b | **élevé** | Opus 5 · high | validée |
| T23 | Lien SSH réutilisable (`establish`) + tunnel local 127.0.0.1:port → cible via la chaîne (moteur pour le RDP) | T22, T29 | **élevé** | Opus 5 · high | validée |

### M4 — SFTP

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T24 | Backend SFTP : session, list, mkdir, rename, remove, chmod (+ ipc et mock) | T23 | moyen | Sonnet 5 · high | validée |
| T25 | Onglet SFTP : explorateur (fil d'Ariane, tableau virtualisé, tri, fichiers cachés) | T24 | moyen | Sonnet 5 · medium | validée |
| T25b | Explorateur SFTP : nouveau dossier, renommer, supprimer (avec le compte), droits, copier le chemin | T25 | moyen | Sonnet 5 · medium | validée |
| T26 | Transferts : moteur Rust (téléchargement, envoi), annulation, commandes, ipc et mock | T25b | **élevé** | Opus 5 · high | validée |
| T26c | Transferts : modèle et store (frontend) | T26 | moyen | Sonnet 5 · medium | validée |
| T26d | Transferts : panneau, téléchargement depuis l'explorateur (double-clic, menu) | T26c | moyen | Sonnet 5 · medium | validée |
| T26b | Envoi de fichiers : sélecteur natif et glisser-déposer depuis le bureau | T26d, T28b | moyen | Sonnet 5 · medium | validée |

### M5 — RDP

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T27 | Détection FreeRDP + constructeur d'arguments pur + tests exhaustifs | T08 | moyen | Sonnet 5 · medium | validée |
| T28 | RDP : lancement par `/args-from:stdin`, suivi, journal filtré, tunnel via bastion (+ ipc et mock) | T23, T27 | **élevé** | Opus 5 · high | validée |
| T28b | Onglet RDP : carte de session, journal, fin traduite, client introuvable | T28, T26d | moyen | Sonnet 5 · medium | validée |
| T28c | RDP via bastion : port de tunnel stable et `/server-name`, pour que FreeRDP vérifie le certificat | T28b | moyen | Sonnet 5 · medium | validée |

### M6 — Wake-on-LAN et disponibilité

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T29 | WoL : paquet magique, bouton, réveil avant connexion + attente du port | T22 | faible | Sonnet 5 · low | validée |
| T30 | Sondes de disponibilité (TCP, pastilles, latence) | T09 | moyen | Sonnet 5 · medium | validée |
| T30b | Corrections de la vraie app : une sonde par adresse, sessions fermées au rechargement, focus après un dialogue, opener 2.7 | T30 | moyen | Sonnet 5 · medium | validée |

### M7 — Finitions

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T31 | Onglet Paramètres : apparence, terminal, disponibilité, à propos | T30b | moyen | Sonnet 5 · medium | validée |
| T31b | Paramètres : SSH (valeurs par défaut, serveurs connus), SFTP (dossier de téléchargement), RDP (client) | T31 | moyen | Sonnet 5 · medium | validée |
| T32 | Export / import JSON des connexions (sans secrets), section « Sauvegarde » des Paramètres | T31b | faible | Sonnet 5 · medium | validée |
| T33 | Animations : tunnel de connexion, coche tracée, « Réduire les animations » aussi pour le CSS | T32 | moyen | Sonnet 5 · medium | validée |
| T34 | Accessibilité et clavier : `IconButton` partout, flèches dans la sidebar et les onglets, aide F1 | T33 | moyen | Sonnet 5 · medium | validée |
| T35 | *(optionnelle)* Barre de titre personnalisée avec repli natif | T34 | **élevé** | Opus 5 · high | validée |

### M8 — Distribution

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T36 | Icône d'app (SVG fourni dans `branding/`), paquet `tunl`, `.desktop`, metainfo AppStream, captures | T34 | faible | Sonnet 5 · low | validée |
| T37 | Paquets deb / rpm / AppImage + CI GitHub Actions (recette, audits, publication brouillon) | T36 | moyen | Sonnet 5 · high | validée |
| T38 | Flatpak (manifeste, FreeRDP embarqué, sources hors ligne) → Flathub | T37 | **élevé** | Opus 5 · high | validée |
| T39 | README public, CONTRIBUTING, LICENSE, CHANGELOG | T37 | faible | Haiku 4.5 · low | validée |
| T40a | Revue sécurité, 1ʳᵉ passe sur le code (constats seulement, aucune correction) | T38, T39 | moyen | Cyber Tiel | validée |
| T40 | Revue sécurité finale + liste de publication (**faite par Claude**) | T40a | — | Opus 5 · xhigh | validée |
| T41 | Paquet RPM pour COPR (spec, sources hors ligne, construction à chaque tag) | T37, T38 | moyen | Cyber Tiel | validée |
| T42 | Version de la spec RPM vérifiée par `check-version.mjs` | T41 | faible | Cyber Tiel | validée |

### M9 — Revue globale (lot 7)

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T43 | Barre latérale : la liste défile seule, Récents toujours affichés, groupes repliés conservés | T34 | faible | Sonnet 5 · medium | validée |
| T44 | Éditeur : un seul enregistrement, focus sur le nom, champs resserrés, plusieurs écrans en plein écran | T43 | faible | Sonnet 5 · medium | validée |
| T45 | Sessions : carte d'erreur explicite, questions retirées en fin de tentative, « Modifier » sur la carte RDP | T44 | moyen | Sonnet 5 · medium | validée |
| T46 | SFTP (interface) : un envoi ne ramène plus au dossier de départ, la suppression montre qu'elle travaille | T45 | faible | Sonnet 5 · medium | validée |
| T47 | SFTP (moteur) : envois simultanés sans collision, dossier refusé, comptage sans un `stat` par entrée | T46 | moyen | Opus 5 · high | validée |
| T48 | SFTP : un lien symbolique vers un fichier se télécharge comme un fichier | T47 | moyen | Sonnet 5 · high | validée |
| T49 | SSH : délai jusqu'à la clé d'hôte, boucle d'acceptation du tunnel, une copie en moins | T48 | **élevé** | Opus 5 · high | validée |
| T50 | Terminal : contrôle de flux des gros affichages, copie à la sélection groupée | T49 | **élevé** | Opus 5 · high | validée |
| T51 | Palette et menus : pas de groupe vide, connexion rapide RDP, favori sans coche, « bastion » en français | T50 | faible | Sonnet 5 · medium | validée |
| T52 | Import `~/.ssh/config` : notes et erreurs traduites, avertissements du fichier affichés | T51 | faible | Sonnet 5 · medium | validée |
| T53 | Réglages et sondes : deux changements rapprochés gardés, une seule alerte de sonde | T52 | faible | Sonnet 5 · medium | validée |

### M10 — Nouvelles fonctions (lots 8 et 9)

Périmètre et décisions : `docs/10-fonctions-a-venir.md`.

| Fiche | Titre | Dépend de | Risque | Repli | Statut |
|---|---|---|---|---|---|
| T54 | SFTP : sélection multiple, téléchargement et suppression en lot | T53 | moyen | Sonnet 5 · medium | validée |
| T55 | SFTP : téléchargement récursif d'un dossier | T54 | moyen | Opus 5 · high | validée |
| T56 | SFTP : envoi récursif d'un dossier | T55 | moyen | Opus 5 · high | validée |
| T57 | SFTP : éditer un fichier distant — moteur (dossier privé, surveillance, renvoi, conflit) | T56 | **élevé** | Opus 5 · high | validée |
| T57b | SFTP : éditer un fichier distant — interface | T57 | moyen | Sonnet 5 · medium | validée |
| T58 | SSH ↔ SFTP en un clic (ouvrir en SFTP, terminal dans le dossier) | T57b | faible | Sonnet 5 · medium | validée |
| T59 | Onglets : glisser pour réordonner, menu d'onglet (dupliquer, fermer les autres) | T58 | moyen | Sonnet 5 · medium | validée |
| T60 | Rouvrir les onglets de la dernière fois (réglage Jamais / Demander / Toujours) | T59 | faible | Sonnet 5 · medium | validée |
| T61 | Commandes enregistrées : modèle, `snippets.json`, commandes, ipc et mock | T60 | moyen | Sonnet 5 · high | livrée |
| T61b | Commandes enregistrées : palette, menu du terminal, Paramètres | T61 | moyen | Sonnet 5 · medium | livrée |
| T62 | Clés SSH : générer une paire ed25519 | T61b | moyen | Opus 5 · high | livrée |
| T62b | Clés SSH : installer la clé publique sur un serveur | T62 | moyen | Opus 5 · high | livrée |
| T63 | RDP rapide sans enregistrer (reprend le contrat de T51 sur `rdp://`) | T62b | moyen | Sonnet 5 · high | livrée |
| T64 | Terminal en volets : modèle et store | T63 | moyen | Opus 5 · high | prête |
| T64b | Terminal en volets : rendu, redimensionnement, focus, raccourcis | T64 | **élevé** | Opus 5 · high | prête |
| T64c | Terminal en volets : fermeture, reconnexion par volet, barre d'état | T64b | moyen | Opus 5 · high | prête |

## Chemin critique

```
T01 → … → T12 ─┬─ T17 → … → T21b → T22 → T29 → T23 ─┬─ T24 → T25 → T25b → T26 → T26b
T05b → T16 ─────┤                                     └─ T28 (avec T27) → T28b
                └─ T15 → T15b → T13 → T14        (validé jusqu’à T30)
T27, T32 : parallélisables après T08 · T30 : après T09
```

## Lots d'écriture des fiches

À partir du lot 2, les fiches sont au format **contrat** (types, comportement, pièges, tests) : c'est le modèle
local qui écrit le code (voir `AGENTS.md`).

| Lot | Fiches | Écrit quand |
|---|---|---|
| 1 | T01 → T05b | **validé** (T05b déjà au format contrat) |
| 2 | T06 → T11 | **validé** à la revue du 2026-09-27 (format contrat) |
| 3 | T12, T15, T15b, T13, T14, T16 | **validé** à la revue du 2026-09-28 |
| 4 | T17 → T21b | **validé** à la revue du 2026-10-18 (T19b ajoutée le 2026-10-11 après une revue de T17 → T19) |
| 5 | T22 → T30 (+ T25b, T26b, T26c, T26d, T28b) | **validé** à la revue du 2026-10-20 |
| 6 | T31 → T40 (+ T28c, T30b) | **validé** à la revue du 2026-10-22, T40 le 2026-10-25 |
| 7 | T43 → T53 | **validé** à la revue du 2026-10-30 (écrit le 2026-10-27, `docs/09-revue-globale.md`) |
| 8 | T54 → T60 (+ T57b) | **validé** à la revue du 2026-10-31 (écrit le 2026-10-30) |
| 9 | T61 → T64 (+ T61b, T62b, T64b, T64c) | écrit le 2026-11-01, à la revue du lot 8 |
