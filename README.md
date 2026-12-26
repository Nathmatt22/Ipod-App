# iPod Classic Launcher

[![Android CI](https://github.com/Nathmatt22/Ipod-App/actions/workflows/android.yml/badge.svg)](https://github.com/Nathmatt22/Ipod-App/actions/workflows/android.yml)

Un lanceur Android (application d'accueil) **plein écran** qui reproduit l'iPod Classic 6G : l'écran 320×240 (4:3) occupe toute la largeur en haut du téléphone et la Click Wheel tactile le reste de l'écran, sans coque factice ni marge autour. Menus et polices fidèles, retour haptique sur la roue, et liaison à **[Metrolist](https://github.com/MetrolistGroup/Metrolist)** via son API locale officielle — sans jamais afficher l'interface de Metrolist.

**APK prêt à installer : [dist/iPodClassic-Launcher-1.1.0.apk](dist/iPodClassic-Launcher-1.1.0.apk)** (~629 Ko, `minSdk 23` / Android 6.0+, `targetSdk 35`).

| Accueil | Musique | Now Playing |
| --- | --- | --- |
| ![Accueil](docs/screens/main.jpg) | ![Musique](docs/screens/music.jpg) | ![Now Playing](docs/screens/nowplaying.jpg) |

| Cover Flow | Carte retournée | Recherche |
| --- | --- | --- |
| ![Cover Flow](docs/screens/coverflow.jpg) | ![Carte](docs/screens/coverflow-card.jpg) | ![Recherche](docs/screens/search.jpg) |

| Réglages | Horloge | À propos |
| --- | --- | --- |
| ![Réglages](docs/screens/settings.jpg) | ![Clocks](docs/screens/clocks.jpg) | ![À propos](docs/screens/about.jpg) |

| Guide | Configuration | Hors ligne |
| --- | --- | --- |
| ![Guide](docs/screens/guide.jpg) | ![Configuration](docs/screens/setup.jpg) | ![Hors ligne](docs/screens/offline.jpg) |

> Captures prises dans le harnais de prévisualisation navigateur avec une bibliothèque factice (voir plus bas), pas sur un appareil Android réel.

---

## Fonctionnalités

- **Plein écran, sans coque factice** : la coque anthracite et son grain remplissent toute la dalle. L'écran 4:3 est collé en haut sur toute la largeur (sous la barre de statut) et la Click Wheel est agrandie et centrée dans l'espace restant (88 % de la largeur au plus). En fenêtre large (aperçu ordinateur), l'écran passe à gauche et la roue à droite. Labels MENU / ⏮ / ⏭ / ⏯ et bouton central sont mis à l'échelle avec la roue. La roue réagit au doigt (Android) et à la souris (aperçu).
- **Navigation iPod** : rotation = pas de 15° avec hystérésis, centre = sélection, MENU = retour, appui long sur MENU = retour à l'accueil, ⏯ = lecture/pause, ⏭/⏮ = piste suivante/précédente. Transitions de pages animées (glissement).
- **Retour haptique** sur chaque cran de roue et action (tick / select / appui long / erreur), activable dans `Settings › Wheel Haptics`. Un **clicker piézo synthétique** (Web Audio) accompagne les clics, activable via `Settings › Clicker`.
- **Barre d'état** : titre du menu, icône lecture/pause, batterie réelle (verte, orange sous 20 %, éclair en charge).
- **Menu principal scindé** : liste à gauche, pochettes en fondu/Ken Burns à droite ; entrées configurables (`Settings › Main Menu`).
- **Musique** : Cover Flow, Playlists, Artists, Albums, Songs, Genres, Composers, Audiobooks, Search.
- **Now Playing** : pochettes dessinées sur `<canvas>` avec perspective inclinée et reflet, titre/artiste/album/numéro de piste, barre de progression brillante avec temps écoulé et restant, molette = volume (HUD), centre = cycle Progress → Shuffle (`Off / Songs / Albums`) → Rating (1–5 étoiles, mémorisé par morceau).
- **Cover Flow** : étagère 3D CSS, pochettes latérales inclinées, reflet, légendes ; centre = retourner la carte et choisir un morceau à lire.
- **Recherche** : grille de caractères A–Z + espace + del, aperçu local instantané, recherche distante Metrolist (`center` sur une lettre / ⏯ / ⏭), résultats fusionnés et lecture directe.
- **Extras** : horloge analogique + numérique, chronomètre avec tours et remise à zéro, bloc-notes local ; Alarms / Calendars / Contacts / Games indiquent honnêtement qu'ils ne sont pas inclus.
- **Settings** : About (3 pages, taille du cache, SDK, etc.), Metrolist (token, serveur, refresh, guide), Shuffle, Clicker, Wheel Haptics, Brightness (molette + atténuation réelle de l'écran), Main Menu, Reset Settings.
- **Premier lancement / connexion** : écran de configuration avec collage du token depuis le presse-papiers (`Paste`), serveur avancé (hôte/port), guide pas à pas, écran de diagnostic `Connection` (réessayer, ouvrir Metrolist, réglages d'accueil Android) et mode **bibliothèque en cache hors ligne**.
- **Lanceur** : `HOME` + `DEFAULT` + `LAUNCHER`, plein écran immersif, écran maintenu allumé, portrait, bouton Retour matériel = MENU, bouton Accueil matériel = retour à l'accueil iPod.

## Ce que fournit Metrolist

Le launcher utilise uniquement l'API locale officielle **Metrolist Remote API** (Metrolist **14.2+**) :

- `GET /api/v1/operations` — vérification de compatibilité ;
- `POST /api/v1/list_playlists` puis `get_playlist` — construction de la bibliothèque (playlists, morceaux, artistes, albums) avec cache local ;
- `POST /api/v1/now_playing` — état de lecture (interrogé toutes les 1–2 s) ;
- `POST /api/v1/play` — lecture d'une playlist ou d'une file de morceaux (mode Shuffle Off / Songs / Albums géré par le launcher) ;
- `POST /api/v1/playback_control` — pause, reprise, toggle, suivant, précédent ;
- `POST /api/v1/search_songs` — recherche distante.

Les requêtes partent du code Java natif vers `http://127.0.0.1:8765` avec l'en-tête `Authorization: Bearer <token>`, sans en-tête `Origin`. Metrolist joue la musique en arrière-plan ; son interface n'est jamais affichée par le launcher.

## Limites (honnêtes)

- L'API Remote API 14.2 ne permet **pas** de seek/scrub, repeat, ni d'accéder aux genres, compositeurs, photos, vidéos, podcasts ou livres audio. Ces entrées affichent un écran vide explicite ou « Not Available ».
- L'API ne renvoie pas les pochettes : le launcher utilise la miniature YouTube `https://i.ytimg.com/vi/<video_id>/mqdefault.jpg` quand l'identifiant est exploitable, avec **pochettes de secours originales générées** (aucun visuel Apple ou Ke$ha n'est embarqué). En l'absence de réseau, les pochettes de secours s'affichent.
- `Now Playing` figure toujours dans le menu principal ; sans lecture active il affiche « Not Playing ».
- Les listes par artiste/album sont déduites des champs `artists` / `album` des morceaux ; un album « Unknown Album » peut apparaître si le champ est vide.
- La création/édition de playlists (`create_playlist`, `add_to_playlist`) n'est pas proposée dans l'interface : la gestion des playlists reste dans Metrolist.
- Extras : seuls Clocks, Stopwatch et Notes sont fonctionnels ; les autres entrées expliquent leur absence. Le clic sonore et l'haptique dépendent du matériel.

## Compatibilité Android 6 et Metrolist

- **Le launcher** compile avec `minSdk 23` : il s'installe et fonctionne dès **Android 6.0**. L'interface est en HTML/CSS/JS ES5 compatible avec les anciens WebView (pas de `let/const`, flèches, variables CSS, `gap`, etc.).
- **Metrolist 14.2+** demande **Android 7.0+** (`minSdk 24`, vérifié dans l'APK officiel). Sur Android 6.0, le launcher démarre, mais il ne peut pas se connecter à Metrolist 14.2+ ; le guide et la page About l'indiquent clairement. La liaison complète nécessite donc **Android 7.0 ou plus récent**.

## Installation

1. Copier [l'APK](dist/iPodClassic-Launcher-1.1.0.apk) sur le téléphone et l'installer (autoriser les sources inconnues).
2. Pour l'utiliser comme écran d'accueil : **Paramètres Android › Applications › Application d'accueil par défaut › iPod**. `Settings › Connection › Home Settings` ouvre directement ce réglage.
3. Au premier lancement, l'écran **Metrolist** s'affiche : configurez d'abord Metrolist (ci-dessous), puis `Paste` → `Connect`.

L'APK fourni est signé avec la clé de débogage standard (installable telle quelle). Pour une distribution ou des mises à jour signées avec votre propre clé, créez `keystore.properties` à la racine :

```properties
storeFile=chemin/vers/ma-cle.jks
storePassword=motdepasse
keyAlias=alias
keyPassword=motdepasse
```

## Configurer Metrolist

1. Installer **Metrolist 14.2 ou plus récent** (dépôt officiel : <https://github.com/MetrolistGroup/Metrolist>).
2. Ouvrir Metrolist › **Settings › Integrations › Remote API**, activer **Remote API** (garder l'accès local).
3. Ouvrir **Clients › Add client**, nommer le client « iPod Classic », copier le **token**.
4. Dans l'iPod : **Settings › Metrolist** (ou l'écran du premier lancement), toucher **Paste**, puis **Save & Connect**.
5. Laisser Metrolist installé et actif en arrière-plan (ne pas le balayer depuis les applications récentes).

Options avancées : `Advanced` permet de changer l'hôte (par défaut `127.0.0.1`) et le port (par défaut `8765`). Le token est stocké dans les `SharedPreferences` privées de l'application (`allowBackup=false`) ; il n'est jamais renvoyé au JavaScript après l'enregistrement.

## Utilisation du Click Wheel

- **Rotation** : faire glisser le doigt autour du cercle (15° par cran, hystérésis de 5° en cas de marche arrière ; zone morte autour du bouton central et dans les angles).
- **Centre** : sélectionner / ouvrir / lecture d'un résultat ; dans Now Playing, changer de bandeau ; dans Cover Flow, retourner la carte puis lire le morceau choisi.
- **MENU** : retour ; **appui long (≥ 560 ms)** : retour à l'accueil.
- **▶❚❚** : lecture/pause (ou lancer la recherche dans la grille de recherche).
- **▶▶| / |◀◀** : piste suivante / précédente (ou rechercher / effacer dans la recherche).
- **Clavier (aperçu navigateur)** : flèches = molette / boutons, Entrée = centre, Échap ou M = MENU, Espace = lecture/pause, H ou Début = appui long MENU.

## Compilation

Prérequis : JDK 17 et Android SDK avec la plateforme 35 et les build-tools 35.0.0 (`ANDROID_HOME` ou `local.properties`).

```bash
./gradlew assembleRelease
# → app/build/outputs/apk/release/iPodClassic-Launcher-1.1.0-release.apk
```

Le projet n'utilise qu'Android SDK + Java (aucune dépendance AndroidX) ; l'interface est dans `app/src/main/assets`.

## Structure

```
app/src/main/java/com/ipodclassic/launcher/MainActivity.java   Activité, WebView, bridge natif (HTTP local, haptique, volume, batterie, presse-papiers…)
app/src/main/assets/index.html                                 Écran plein cadre, roue, inclusions
app/src/main/assets/css/                                       base (fond plein écran, écran, roue), ui (listes), features (Now Playing/Cover Flow/Search), setup
app/src/main/assets/js/                                        core, api (Remote API + cache + lecture), wheel, ui, player, screens, screens-more, screens-setup, app
app/src/main/res/                                              icônes, thème, libellé « iPod »
preview/                                                       Harnais navigateur (mock du bridge et de l'API, jamais embarqué dans l'APK)
docs/screens/                                                  Captures pour ce README
dist/                                                          APK release
```

### Aperçu navigateur (optionnel)

Le harnais `preview/` simule `IpodNative` et l'API Metrolist avec une bibliothèque factice :

```bash
python3 -m http.server 8000
# ouvrir http://localhost:8000/preview/
```

## Intégration continue (GitHub Actions)

Le workflow [`.github/workflows/android.yml`](.github/workflows/android.yml) s'exécute à chaque `push` sur `main`, à chaque `pull request` vers `main` et pour chaque tag poussé. Il :

- construit les APK **release** et **debug** avec JDK 17 et le SDK Android 35 ;
- publie les deux APK en artefacts du run (`iPodClassic-Launcher-release`, `iPodClassic-Launcher-debug`, conservés 30 jours) ;
- pour un tag, crée ou met à jour une **release GitHub** contenant les deux APK et les notes de version générées.

Sans `keystore.properties`, l'APK release du CI est signé avec la clé de débogage, comme celui de `dist/`.

## État de vérification

- **Vérifié** : build release Gradle sans erreur ; manifeste contrôlé avec `aapt2` (package `com.ipodclassic.launcher`, `minSdk 23`, `targetSdk 35`, `HOME` + `LAUNCHER`, permissions `INTERNET`, `ACCESS_NETWORK_STATE`, `VIBRATE`, `allowBackup=false`) ; signature et alignement contrôlés avec `apksigner`/`zipalign`.
- **Vérifié dans le navigateur (Chromium)** avec le harnais mock : mise en page plein écran en portrait 390×844 et en fenêtre large 1200×800, navigation complète, roue à la souris (sens horaire/anti-horaire, seuils, centre, MENU, appui long), journal d'haptique, lecture optimiste + polling, Now Playing (3 bandeaux, volume, note), Cover Flow + carte, recherche locale/distante, réglages, extras, premier lancement, token invalide (401), mode hors ligne, cache.
- **Non vérifié** : installation et exécution sur un appareil Android réel ou un émulateur (aucun appareil disponible ici), rendu du WebView Android 6, vibration et clic sonore physiques, comportement réel de Metrolist 14.2 et de ses pochettes/réponses réseau. Ces points restent à valider sur téléphone.

## Crédits et licence

- Projet **fan-made**, non affilié à Apple ni à Metrolist. « iPod » et les noms associés appartiennent à Apple ; aucun logo, texte ou visuel Apple n'est embarqué.
- [Metrolist](https://github.com/MetrolistGroup/Metrolist) : projet tiers (GPL-3.0), non inclus dans cet APK ; il reste soumis à sa propre licence.
- Police **Open Sans** (SIL Open Font License 1.1) — voir `app/src/main/assets/fonts/OFL.txt`.
- Pochettes et photos de secours générées pour ce projet ; miniatures YouTube chargées à la demande depuis `i.ytimg.com` lorsqu'un identifiant de morceau le permet.
