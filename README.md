# iPod Classic Launcher

[![Android CI](https://github.com/Nathmatt22/Ipod-App/actions/workflows/android.yml/badge.svg)](https://github.com/Nathmatt22/Ipod-App/actions/workflows/android.yml)

Un lanceur Android (application d'accueil) **plein écran** qui reproduit l'iPod Classic 6G et lit la musique **YouTube Music** grâce à la bibliothèque [InnerTubeX](https://github.com/MetrolistGroup/innertubex) (celle du projet Metrolist, intégrée dans l'application) et à **notre moteur de lecture embarqué** (`PlaybackManager`, `SabrDataSource`, Media3 ExoPlayer). Aucune application Metrolist n'est utilisée ni nécessaire : le catalogue et les flux audio viennent d'InnerTubeX, et la musique est décodée et jouée sur l'appareil par nos propres classes de lecture, sans jamais afficher d'interface Metrolist.

L'écran 320×240 (4:3) est légèrement réduit par rapport à la dalle (petites marges latérales, coins arrondis) et la Click Wheel tactile occupe le reste de l'écran, sans coque factice. Menus et polices fidèles, retour haptique sur la roue.

**APK prêt à installer : [dist/iPodClassic-Launcher-2.3.0.apk](dist/iPodClassic-Launcher-2.3.0.apk)** (~7,2 Mo, `minSdk 21` / Android 5.0+, `targetSdk 35`, `versionName 2.3.0`).

La 2.3.0 rend le launcher compatible avec les **anciens téléphones Android 5.0 à 6.0** (`minSdk 21`). Media3 passe de 1.11.2 à **1.8.0**, dernière version qui tourne sur Android 5.0 ; InnerTubeX et quackjs (déclarés Android 6.0) sont autorisés sur Android 5.0/5.1 par `tools:overrideLibrary` ; le *core library desugaring* fournit `java.time`, `java.util.function` et les streams sur Android 5/6 ; les appels réservés à Android 6+ (`checkSelfPermission`, `requestPermissions`, `getSystemService(Class)`) sont protégés ou remplacés. La notification indique maintenant « On-device player · YouTube Music ».

La 2.2.1 corrige la liste d'applications : sans déclaration `<queries>` dans le manifeste, Android 11+ ne laissait voir que le Play Store. Le manifeste demande maintenant les activités `MAIN` / `LAUNCHER`, donc toutes les applis installées apparaissent. La 2.2.1 introduit aussi une **clé de signature release fixe**, commune aux builds locaux et à la CI : les nouvelles versions s'installent par-dessus les précédentes (voir Installation).

La 2.2.0 remplace `Extras › Games` par **`Extras › Apps`** : liste de toutes les applications installées par l'utilisateur (hors applis système et hors lanceur), avec la liste à gauche et l'icône de l'application sélectionnée à droite. `Extras › Alarms`, `Calendars` et `Contacts` utilisent les données du téléphone quand elles sont lisibles (prochaine alarme, événements des 30 prochains jours, contacts avec numéro) et ouvrent sinon l'application correspondante ; `Clocks`, `Stopwatch` et `Notes` restent intégrés.

La 2.1.1 rend la validation du compte indépendante de `onPageFinished` : elle se répète tant que la page YouTube Music est ouverte et un bouton `Complete` permet de la lancer à la main. La 2.1.2 corrige la cause réelle du blocage : le client HTTP de l'application n'installait pas la sérialisation JSON de Ktor, donc toutes les requêtes avec compte échouaient avant l'envoi (validation `accountMenu`, bibliothèque connectée, lecture en compte). La 2.1.1 seule ne pouvait pas fonctionner.

Le projet est distribué sous **GPL-3.0** (voir [LICENSE](LICENSE) et [NOTICE](NOTICE)), en raison de l'intégration d'InnerTubeX, la bibliothèque moteur de Metrolist.

| Accueil | Musique | Now Playing |
| --- | --- | --- |
| ![Accueil](docs/screens/main.jpg) | ![Musique](docs/screens/music.jpg) | ![Now Playing](docs/screens/nowplaying.jpg) |

| Cover Flow | Carte retournée | Recherche |
| --- | --- | --- |
| ![Cover Flow](docs/screens/coverflow.jpg) | ![Carte](docs/screens/coverflow-card.jpg) | ![Recherche](docs/screens/search.jpg) |

| Extras | Horloge | Chronomètre |
| --- | --- | --- |
| ![Extras](docs/screens/extras.jpg) | ![Horloge](docs/screens/clocks.jpg) | ![Chronomètre](docs/screens/stopwatch.jpg) |

> Captures prises dans le harnais de prévisualisation navigateur avec une bibliothèque factice (voir plus bas), pas sur un appareil Android réel. Les captures n'ont pas été refaites pour les versions 2.1.0 à 2.3.0 : elles ne montrent ni le clavier de recherche, ni les écrans de compte, ni `Extras › Apps`, `Calendars` et `Contacts`.

---

## Fonctionnalités

- **Bibliothèque InnerTubeX + moteur de lecture embarqué** : le catalogue public YouTube Music (sections Accueil et Charts, plus recherche) et les flux audio sont fournis par InnerTubeX, la bibliothèque de Metrolist. La lecture est faite par notre moteur (`PlaybackManager`, `SabrDataSource`, Media3 ExoPlayer 1.8.0) dans un service de premier plan, ce qui permet d'écouter l'écran éteint ou une autre application ouverte. Aucune application Metrolist n'est requise.
- **Plein écran, sans coque factice** : la coque anthracite et son grain remplissent toute la dalle. L'écran 4:3 est placé en haut avec de petites marges latérales (environ 5 %) et des coins arrondis, et la Click Wheel est centrée dans l'espace restant (légèrement plus petite qu'en 2.0.0). En fenêtre large (aperçu ordinateur), l'écran passe à gauche et la roue à droite. Labels MENU / ⏮ / ⏭ / ⏯ et bouton central sont mis à l'échelle avec la roue. La roue réagit au doigt (Android) et à la souris (aperçu).
- **Navigation iPod** : rotation = pas de 15° avec hystérésis, centre = sélection, MENU = retour, appui long sur MENU = retour à l'accueil, ⏯ = lecture/pause, ⏭/⏮ = piste suivante/précédente. Transitions de pages animées (glissement).
- **Retour haptique** sur chaque cran de roue et action (tick / select / appui long / erreur), activable dans `Settings › Wheel Haptics`. Un **clicker piézo synthétique** (Web Audio) accompagne les clics, activable via `Settings › Clicker`.
- **Barre d'état** : titre du menu, icône lecture/pause, batterie réelle (verte, orange sous 20 %, éclair en charge).
- **Menu principal scindé** : liste à gauche, pochettes en fondu/Ken Burns à droite ; entrées configurables (`Settings › Main Menu`).
- **Compte YouTube Music (façon Metrolist)** : `Settings › Account` permet de se connecter avec **Google** (écran WebView `accounts.google.com`, puis récupération des cookies des hôtes YouTube et de la session InnerTube) ou, si Google refuse la WebView, avec un **jeton / cookie** (`SAPISID`, ou format `***INNERTUBE COOKIE*** = ...`). La validation démarre dès que la page YouTube Music est ouverte avec un cookie de connexion, et se répète toutes les 1,2 s ; un bouton **Complete** en haut de l'écran permet aussi de la lancer à la main (la page peut se connecter sans signaler la fin du chargement). Une fois connecté : **Liked Songs** et jusqu'à 6 playlists du compte apparaissent dans la bibliothèque, l'accueil et les charts utilisent la session, et la connexion est restaurée au lancement. `Sign Out` efface la session et les cookies WebView.
- **Musique** : Cover Flow, Playlists, Artists, Albums, Songs, Genres, Composers, Audiobooks, Search.
- **Now Playing** : pochettes dessinées sur `<canvas>` avec perspective inclinée et reflet, titre/artiste/album/numéro de piste, barre de progression brillante avec temps écoulé et restant, molette = volume (HUD), centre = cycle Progress → Shuffle (`Off / Songs / Albums`) → Rating (1–5 étoiles, mémorisé par morceau).
- **Cover Flow** : étagère 3D CSS, pochettes latérales inclinées, reflet, légendes ; centre = retourner la carte et choisir un morceau à lire.
- **Recherche** : clavier façon iPod (QWERTY, `del`, `space`, `Keyboard`, `Search`) qui se parcourt à la roue ; le centre tape le caractère. La touche `Keyboard` (ou un appui sur le champ de recherche) ouvre le vrai **clavier Android** : on tape au doigt puis on valide avec Entrée. Aperçu local instantané, recherche YouTube Music, résultats fusionnés et lecture directe.
- **Extras** : horloge analogique + numérique, chronomètre avec tours et remise à zéro, bloc-notes local ; **Alarms** affiche la prochaine alarme du téléphone et ouvre l'écran des alarmes de l'appli Horloge ; **Calendars** liste les événements des 30 prochains jours (autorisation calendrier demandée, un événement ouvre l'appli Calendrier à sa date) ; **Contacts** liste les contacts avec numéro (autorisation contacts demandée, un contact ouvre le composeur) ; **Apps** liste les applications installées par l'utilisateur, hors applis système, avec l'icône de l'application sélectionnée dans le volet de droite, et les ouvre au centre. Si la permission est refusée ou si les données ne sont pas lisibles, l'écran propose d'ouvrir l'appli correspondante.
- **Settings** : About (3 pages, bibliothèque, crédits et licences), Account (Google / Token, Refresh Account, Sign Out), Refresh Library, Shuffle, Clicker, Wheel Haptics, Brightness (molette + atténuation réelle de l'écran), Main Menu, Reset Settings.
- **Listes défilantes** : le défilement à la roue fonctionne désormais jusqu'au dernier élément (Songs, Playlists, résultats de recherche, Settings…) avec barre de défilement.
- **Démarrage direct** : plus de serveur ni de configuration Metrolist ; le compte reste optionnel. Au lancement, le launcher charge la bibliothèque YouTube Music ; en cas de perte de réseau, il propose de réessayer ou d'utiliser la **bibliothèque en cache hors ligne**.
- **Lanceur** : `HOME` + `DEFAULT` + `LAUNCHER`, plein écran immersif, écran maintenu allumé, portrait, bouton Retour matériel = MENU, bouton Accueil matériel = retour à l'accueil iPod.

## Bibliothèque InnerTubeX et moteur de lecture

- **InnerTubeX** (`com.github.MetrolistGroup.innertubex:innertubex`), commit `c49be6d7f7e00763bbe2879e0e16c0ef01ab3b2e`, celui qu'utilise Metrolist. C'est la bibliothèque YouTube / YouTube Music de Metrolist (GPL-3.0) : pages Accueil, Charts, recherche, albums, playlists, résolution des flux audio, clients InnerTube et jetons PO.
- **InnerTube** : `InnerTube(httpClient)` + `YouTubeStreams(innerTube, WebViewTokenProvider)` ; le client HTTP est Ktor avec le moteur OkHttp et `ContentNegotiation` (JSON kotlinx). Sans ce dernier, les requêtes connectées d'InnerTubeX (qui utilise un client dérivé sans réinstaller JSON) échouent à la sérialisation de leur corps.
- **Jetons PO** : `WebViewTokenProvider` d'InnerTubeX exécute BotGuard dans le processus séparé `:potoken` (service déclaré par la bibliothèque et fusionné dans le manifeste de l'application).
- **Lecture** : notre moteur embarqué, `PlaybackManager` + `SabrDataSource` + Media3 ExoPlayer **1.8.0** (flux directs et HLS ; dernière version compatible Android 5.0), dans `PlaybackService`, un service de premier plan de type `mediaPlayback`. Les flux SABR sont lus par le `DataSource` Media3 dédié (`SabrDataSource`) branché sur `PlayableStream.Sabr.audio(...)`. Aucune application Metrolist n'intervient dans la lecture.
- **Anciens Android (5.0/5.1 et 6.0)** : `minSdk 21` (Android 5.0+). InnerTubeX et quackjs déclarent Android 6.0 (API 23) dans leur manifeste ; l'application les autorise sur Android 5.0/5.1 avec `tools:overrideLibrary` (leur code Android n'utilise que des API disponibles depuis Android 5.0, hors rappel `onRenderProcessGone` ajouté en API 26). Le *core library desugaring* (`desugar_jdk_libs 2.1.5`) fournit `java.time`, `java.util.function`, `java.util.stream` et `Optional` utilisés par Kotlin, OkHttp, Ktor et InnerTubeX. Côté launcher, `checkSelfPermission`/`requestPermissions` (API 23) sont protégés et remplacés par `checkPermission` sur Android 5, `getSystemService(Class)` (API 23) est remplacé par `getSystemService(String)`, et l'activité de connexion surcharge aussi `shouldOverrideUrlLoading(WebView, String)` pour les WebView d'avant Android 7.
- **Bibliothèque par défaut** : `innerTube.home()` et `innerTube.charts()` ; chaque section qui contient des morceaux devient une playlist. Si les sections ne contiennent que des albums ou des playlists, quelques-unes sont chargées pour remplir la bibliothèque (et « Top Songs » sert de dernier recours). Le résultat est mis en cache dans le WebView et, en mémoire, pendant 10 minutes ; `Settings › Refresh Library` force un rechargement.
- **Compte** : `AccountLoginActivity` (WebView Google) → cookies fusionnés (`music.youtube.com`, `www.youtube.com`, `youtube.com`, `m.youtube.com`) + `yt.config_` / `ytcfg.data_` (`VISITOR_DATA`, `DATASYNC_ID`, `SESSION_INDEX`), vérification périodique (1,2 s) et bouton **Complete** indépendants de `onPageFinished`, validation par `accountMenu(WEB_REMIX)` et `accountsList(WEB)` (limité à 4 s), puis session InnerTube persistée (`SharedPreferences`) et restaurée au lancement. `FEmusic_liked_videos` fournit « Liked Songs » et `FEmusic_liked_playlists` les playlists du compte (6 au plus, avec pagination). Journal de diagnostic : `adb logcat -s iPodLogin iPodEngine` (aucun cookie n'est journalisé).
- **Recherche** : `innerTube.searchPage(query, SearchFilter.SONGS)`.
- **Protocole du pont WebView** : le launcher expose toujours `window.IpodNative.api(...)` avec `operations`, `list_playlists`, `get_playlist`, `search_songs`, `play`, `playback_control` et `now_playing`, mais tout est implémenté localement dans `IpodEngine.kt` (plus aucun appel HTTP vers un serveur local).

## Limites (honnêtes)

- **Non testé sur un appareil Android réel** : le build release et debug, le manifeste et l'APK ont été vérifiés ici, mais la lecture réelle d'un morceau YouTube Music (résolution du flux, jeton PO dans `:potoken`, SABR) n'a pas pu être exécutée faute d'appareil ou d'émulateur. Ce point reste à valider sur téléphone.
- **Compte et connexion** : la connexion Google passe par une WebView, que Google peut refuser ou limiter (d'où le fallback `Sign in with Token`). Elle n'a pas pu être testée sur un appareil réel. Depuis la 2.1.1, la validation ne dépend plus de `onPageFinished` (même correctif que dans Metrolist) : si la connexion semble bloquée sur YouTube Music, toucher **Complete** en haut de l'écran de connexion. La session peut expirer : `Settings › Account › Refresh Account` la revérifie et déconnecte proprement si elle n'est plus valide. Seuls « Liked Songs » et les 6 premières playlists du compte sont chargés ; sans compte, la bibliothèque reste le catalogue public (Accueil, Charts, recherche).
- **Cela dépend de YouTube Music** : InnerTubeX est un moteur non officiel. Si YouTube change ses clients, ses jetons ou ses formats, certaines chansons peuvent refuser de se lire jusqu'à une mise à jour d'InnerTubeX. Certains contenus (payants, réservés à un compte, retirés) ne sont pas lisibles.
- **Le flux SABR est simplifié** : `SabrDataSource` lit le flux depuis le début et ne gère pas le seek dans un morceau SABR (précédent/suivant relancent la piste). Les flux directs et HLS utilisent le lecteur standard.
- **Pas de seek/scrub, repeat, ni genres/compositeurs** : l'interface n'offre pas de barre de progression déplaçable. Genres, Compositeurs, Vidéos, Podcasts et Livres audio affichent un écran vide explicite ou « Not Available ».
- **Pochettes** : le launcher utilise la miniature YouTube `https://i.ytimg.com/vi/<video_id>/mqdefault.jpg` quand l'identifiant est exploitable, avec des **pochettes de secours originales générées** (aucun visuel Apple ou Ke$ha n'est embarqué). En l'absence de réseau, les pochettes de secours s'affichent.
- **`Now Playing`** figure toujours dans le menu principal ; sans lecture active il affiche « Not Playing ».
- **Listes par artiste/album** déduites des champs `artists` / `album` des morceaux ; un album « Unknown Album » peut apparaître si le champ est vide.
- **Extras** : seuls Clocks, Stopwatch et Notes fonctionnent entièrement dans le lanceur. Alarms lit la prochaine alarme (`next_alarm_formatted`) et ouvre l'appli Horloge ; Calendars et Contacts lisent les données Android (permissions `READ_CALENDAR` et `READ_CONTACTS`, refusables) ou ouvrent l'appli. Apps exclut les applis système non mises à jour (`FLAG_SYSTEM` sans `FLAG_UPDATED_SYSTEM_APP`) et le lanceur lui-même ; les applications récemment installées apparaissent à la prochaine ouverture de la liste. Le clic sonore et l'haptique dépendent du matériel.
- **Android 5.0+ requis** (`minSdk 21`) : Media3 1.8.0 est la dernière version qui tourne sur Android 5.0 ; Media3 1.9+ exige Android 6.0. InnerTubeX et quackjs déclarent Android 6.0 (API 23) et sont autorisés sur Android 5.0/5.1 par `tools:overrideLibrary`. Ce fonctionnement sur Android 5 n'est pas testé sur un appareil réel. Le jeton PO passe par la WebView : un WebView trop ancien (non mis à jour) peut empêcher certaines lectures ; les flux directs et HLS restent prioritaires.

## Installation

1. Copier [l'APK](dist/iPodClassic-Launcher-2.3.0.apk) sur le téléphone et l'installer (autoriser les sources inconnues).
2. Pour l'utiliser comme écran d'accueil : **Paramètres Android › Applications › Application d'accueil par défaut › iPod**. En cas de perte de connexion, l'écran `Connection` propose `Home Settings` pour ouvrir ce réglage.
3. Ouvrir l'application : la bibliothèque se charge depuis YouTube Music. Si le réseau est absent, choisir `Use Cached Library` pour retrouver la dernière bibliothèque enregistrée.

L'APK release (build local et CI) est signé avec une **clé fixe fournie dans le dépôt** : `keystore.properties` à la racine et `keystore/ipod-release.p12` (alias `ipodclassic`, mots de passe `ipodclassic`). Toutes les versions partagent donc la même signature : une nouvelle version s'installe par-dessus la précédente sans désinstallation, que l'APK vienne de `dist/` ou de la release GitHub. Cette clé étant publique, elle ne protège pas contre une réinstallation frauduleuse ; pour utiliser votre propre clé, remplacez `keystore.properties` et le fichier de clé (ou stockez-les dans des secrets CI).

Les APK publiés jusqu'à la 2.2.0 comprise étaient signés avec une clé de débogage propre à chaque build : pour passer à la 2.2.1, désinstallez une fois la version installée. Ensuite, les mises à jour s'installent directement.

## Utilisation du Click Wheel

- **Rotation** : faire glisser le doigt autour du cercle (15° par cran, hystérésis de 5° en cas de marche arrière ; zone morte autour du bouton central et dans les angles).
- **Centre** : sélectionner / ouvrir / lecture d'un résultat ; dans Now Playing, changer de bandeau ; dans Cover Flow, retourner la carte puis lire le morceau choisi.
- **MENU** : retour ; **appui long (≥ 560 ms)** : retour à l'accueil.
- **▶❚❚** : lecture/pause (ou lancer la recherche dans la grille de recherche).
- **▶▶| / |◀◀** : piste suivante / précédente (ou rechercher / effacer dans la recherche).
- **Recherche** : dans la grille de lettres, la roue choisit la touche et le centre la tape ; `Keyboard` ouvre le clavier Android (tactile). Dans l'aperçu navigateur, `Keyboard` place le curseur dans le champ et une saisie clavier simule le clavier Android (Entrée lance la recherche).
- **Clavier (aperçu navigateur)** : flèches = molette / boutons, Entrée = centre, Échap ou M = MENU, Espace = lecture/pause, H ou Début = appui long MENU.

## Compilation

Prérequis : **JDK 21**, Android SDK avec la plateforme **Android 37.0** et les **build-tools 37.0.0** (`ANDROID_HOME` ou `local.properties`), Gradle 9.9.4 (téléchargé par le wrapper). Le projet utilise AGP 9.5.3 avec le Kotlin intégré et le Kotlin Gradle plugin 2.5.0 (requis par InnerTubeX), `compileSdk` 37.0, `minSdk` 21, `targetSdk` 35.

```bash
./gradlew assembleRelease
# → app/build/outputs/apk/release/app-release.apk
cp app/build/outputs/apk/release/app-release.apk dist/iPodClassic-Launcher-2.3.0.apk
```

Dépendances principales : InnerTubeX (JitPack, commit `c49be6d…`), Ktor client OkHttp 3.6.2, Media3 ExoPlayer + HLS 1.8.0, kotlinx-coroutines, core library desugaring `desugar_jdk_libs` 2.1.5. L'interface reste dans `app/src/main/assets` (HTML/CSS/JS ES5 compatible avec les anciens WebView).

## Structure

```
app/src/main/java/com/ipodclassic/launcher/MainActivity.java   Activité, WebView, bridge natif (IpodEngine, haptique, volume, batterie…)
app/src/main/java/com/ipodclassic/launcher/IpodEngine.kt       Moteur : InnerTubeX, bibliothèque, recherche, compte, protocole IpodNative.api
app/src/main/java/com/ipodclassic/launcher/AccountLoginActivity.java  Connexion Google (WebView) et récupération de la session
app/src/main/java/com/ipodclassic/launcher/PlaybackManager.kt  File de lecture, ExoPlayer, résolution des flux, état now_playing
app/src/main/java/com/ipodclassic/launcher/PlaybackService.kt  Service de premier plan (mediaPlayback) et notification
app/src/main/java/com/ipodclassic/launcher/SabrDataSource.kt   DataSource Media3 pour les flux SABR d'InnerTubeX
app/src/main/java/com/ipodclassic/launcher/Track.kt            Modèles Track / PlaylistData et JSON du pont
app/src/main/assets/index.html                                 Écran plein cadre, roue, inclusions
app/src/main/assets/css/                                       base (fond plein écran, écran, roue), ui (listes), features (Now Playing/Cover Flow/Search), setup
app/src/main/assets/js/                                        core, api (moteur + cache + lecture), wheel, ui, player, screens, screens-more, screens-setup, app
app/src/main/res/                                              icônes, thème, libellé « iPod »
preview/                                                       Harnais navigateur (mock du bridge, jamais embarqué dans l'APK)
docs/screens/                                                  Captures pour ce README
dist/                                                          APK release
dist/ + keystore/ + keystore.properties                       APK et clé de signature release fixe
LICENSE, NOTICE                                                Licence GPL-3.0 et crédits
```

### Aperçu navigateur (optionnel)

Le harnais `preview/` simule `IpodNative` avec une bibliothèque factice (il ne lance pas le vrai moteur) :

```bash
python3 -m http.server 8000
# ouvrir http://localhost:8000/preview/
```

## Intégration continue (GitHub Actions)

Le workflow [`.github/workflows/android.yml`](.github/workflows/android.yml) s'exécute à chaque `push` sur `main`, à chaque `pull request` vers `main` et pour chaque tag poussé. Il :

- installe JDK 21 et les SDK Android `platforms;android-37.0` + `build-tools;37.0.0` ;
- construit les APK **release** et **debug** (InnerTubeX est résolu depuis JitPack) ;
- renomme et publie les deux APK en artefacts du run (`iPodClassic-Launcher-release`, `iPodClassic-Launcher-debug`, conservés 30 jours) ;
- publie une **release GitHub** contenant les deux APK et les notes de version générées : une fois par version, au premier `push` sur `main` (tag `v<versionName>`, par exemple `v2.3.0`), ou pour chaque tag poussé s'il n'a pas encore de release.

Le CI signe l'APK release avec `keystore.properties` et `keystore/ipod-release.p12`, la même clé que les builds locaux et `dist/`. Sans `keystore.properties`, Gradle retombe sur la clé de débogage.

## État de vérification

- **Vérifié** : build debug et release Gradle sans erreur (JDK 21, AGP 9.5.3, Kotlin 2.5.0, compileSdk 37.0) ; manifeste contrôlé avec `aapt2` (`com.ipodclassic.launcher`, `minSdk 21` / Android 5.0+, `targetSdk 35`, version 2.3.0, requête `<queries>` `MAIN`/`LAUNCHER`, `PlaybackService` `mediaPlayback`, `WebViewPoTokenService` en processus `:potoken`, `AccountLoginActivity`, permissions `INTERNET`, `ACCESS_NETWORK_STATE`, `VIBRATE`, `WAKE_LOCK`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `POST_NOTIFICATIONS`, `READ_CALENDAR`, `READ_CONTACTS`) ; signature v2 et alignement contrôlés avec `apksigner`/`zipalign` ; classes InnerTubeX présentes dans le dex ; déballage `desugar_jdk_libs` contrôlé dans le dex (`j$/time`, `j$/util/function`, `j$/util/Map`) pour Android 5/6.
- **Vérifié dans le navigateur (Chromium, harnais mock)** pour la version 2.1.0 : clavier de recherche QWERTY à la roue et au doigt, clavier Android simulé (focus du champ, saisie, Entrée), résultats de recherche et leur défilement, réduction de l'écran et de la roue, défilement jusqu'au bas des listes (Songs, résultats) avec barre, écran `Settings › Account` (Google simulé, jeton, Refresh, Sign Out) et apparition de « Liked Songs » / « My Mix » dans la bibliothèque. Les captures du README datent de la version 2.0.0. La 2.1.1 ne modifie que `AccountLoginActivity`, l'interface et `IpodEngine` (côté natif) : le harnais navigateur n'est pas concerné.
- **Non vérifié** : exécution sur un appareil Android réel ou un émulateur (aucun appareil disponible ici), lancement du service de lecture, lecture réelle d'un morceau YouTube Music via InnerTubeX, jeton PO WebView, flux SABR, comportement réseau réel et rendu du WebView Android 5/6. La connexion Google réelle dans la WebView (`AccountLoginActivity`), le clavier Android natif et la bibliothèque InnerTube connectée (Liked Songs, playlists) n'ont pas pu être testés ici : le harnais simule le compte. Les écrans 2.2.0/2.2.1 (`Extras › Apps`, `Alarms`, `Calendars`, `Contacts`) sont vérifiés dans le harnais navigateur avec des applications, événements et contacts factices, et par compilation seulement côté Android : liste réelle des applis installées (corrigée en 2.2.1 par `<queries>`, non testée sur téléphone), icônes réelles, permissions calendrier/contacts, ouverture des applis et des intents ne sont pas testés sur téléphone. La signature fixe est vérifiée localement sur l'APK 2.3.0 de `dist/` : même certificat SHA-256 que la release GitHub 2.2.1. Les correctifs de connexion 2.1.1 et 2.1.2 (vérification périodique, bouton `Complete`, cookies fusionnés, délai sur `accountsList`, `ContentNegotiation` JSON installé sur le client Ktor) sont vérifiés par compilation seulement ; en cas de souci sur téléphone, `adb logcat -s iPodLogin iPodEngine` indique l'étape atteinte. Ces points restent à valider sur téléphone, avec le fallback `Sign in with Token` si Google bloque la WebView. La compatibilité Android 5.0/5.1/6.0 de la 2.3.0 (Media3 1.8.0, `tools:overrideLibrary` pour InnerTubeX et quackjs, déballage Java, gardes d'API) est vérifiée par compilation et par inspection du manifeste et du dex uniquement : elle n'a pas pu être exécutée sur un téléphone ou un émulateur Android 5/6. En particulier, le service de jeton PO (WebView) et la lecture réelle sur Android 5 restent à essayer sur l'appareil.

## Crédits et licence

- Projet **fan-made**, non affilié à Apple, YouTube/Google ni au projet Metrolist. « iPod » et les noms associés appartiennent à Apple ; aucun logo, texte ou visuel Apple n'est embarqué.
- **InnerTubeX** : <https://github.com/MetrolistGroup/innertubex> — moteur YouTube / YouTube Music extrait de **Metrolist** (<https://github.com/MetrolistGroup/Metrolist>), commit `c49be6d7f7e00763bbe2879e0e16c0ef01ab3b2e`, licence **GPL-3.0**, copyright des contributeurs Metrolist.
- **Media3 / ExoPlayer** (Apache-2.0), **Ktor** (Apache-2.0), **OkHttp** (Apache-2.0), **kotlinx.coroutines** (Apache-2.0).
- Police **Open Sans** (SIL Open Font License 1.1) — voir `app/src/main/assets/fonts/OFL.txt`.
- Pochettes et photos de secours générées pour ce projet ; miniatures YouTube chargées à la demande depuis `i.ytimg.com` lorsqu'un identifiant de morceau le permet.
- Ce projet est distribué sous **GNU GPL v3.0 ou ultérieure** : voir [LICENSE](LICENSE) et [NOTICE](NOTICE). Le code source correspondant est publié dans ce dépôt.
