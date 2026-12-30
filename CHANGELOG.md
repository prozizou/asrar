## SW v47.91 — Diagnostics du 30/12 : Combinaisons fluide, export PDF vide, bruit en arrière-plan

- Combinaisons : la recherche rend la main à l’écran au plus toutes les 40 ms (avant : jusqu’à 0,7 s sur ordinateur et plus de 1 s sur téléphone pour k ≥ 5, car les pauses ne comptaient que les combinaisons complètes). « Arrêter » répond aussitôt ; la recherche est même un peu plus rapide.
- Al-Qalam : exporter en PDF ou en Word sans texte affiche « Aucun texte à exporter : écrivez ou générez d’abord un texte. » ; ce refus attendu (comme « trop volumineux ») n’est plus remonté comme une erreur JavaScript.
- Diagnostics : un script interrompu pendant que l’app est en arrière-plan (le téléphone coupe le réseau) n’est plus compté comme « Ressource indisponible ».

## SW v47.90 — Asrar Chat : « écrit… » dans la liste des discussions

- Liste des discussions : le dernier message est remplacé en direct par « écrit… » (en vert) pendant que le correspondant écrit.
- Groupes : « Awa écrit… » ou « 2 personnes écrivent… ».
- L'indicateur disparaît 6 s après la dernière frappe ; l'aperçu du dernier message revient.
- Fonctionnement :
  - écoute du signal temps réel `ac_typing/{cid}` (sans contenu, lisible par les seuls membres) des 40 discussions les plus récentes, hors chaînes ;
  - nom de qui écrit lu une fois par personne.
- `lib/asrarChat/live.js` : `freshTyping`, `typingLabel`, `subscribeTypingRaw`.

## SW v47.89 — Asrar Chat : présence dans la liste des discussions et des membres

- Discussions privées, dans la liste :
  - point vert sur la photo quand le correspondant est en ligne ;
  - « en ligne » (vert), ou la dernière fois en ligne : « il y a 12 min », « à 14:05 », « hier », « sam. », « 16 déc. ».
- Groupes, dans la liste : « ● 3 en ligne », c'est-à-dire les autres membres en ligne (sans soi).
- Membres d'un groupe : « en ligne » ou « vu il y a 12 min », « vu hier à 18:30 », « vu le 16 déc. »…
- En-tête d'un groupe : nombre des autres membres en ligne, comme dans la liste.
- Dernière présence plus précise partout (`lib/asrarChat/presence.js`) : « vu aujourd'hui à 14:05 », « vu hier à 23:50 ».
- Serveur (`conv.list`) :
  - un compte qui vous a bloqué ne montre pas sa présence ;
  - comptage limité aux groupes de 500 membres au plus, et à 2000 présences lues par appel.

## SW v47.88 — Asrar Chat : vocal partagé en MP3, lisible sur WhatsApp et les réseaux

- Retour du 30/12/2026 : un vocal partagé arrivait sur WhatsApp comme fichier « BIN » illisible (`Vocal ASRAR PRO.weba`, WebM/Opus).
- Le vocal est maintenant converti en MP3 sur le téléphone avant le partage :
  - mono, 22 kHz, 64 kbit/s, environ 0,5 Mo par minute ;
  - progression affichée (« Conversion du vocal en MP3… 40 % ») ;
  - bibliothèque `@breezystack/lamejs`, chargée seulement au partage d'un vocal.
- Les photos WebP sont jointes en JPEG.
- Conversion impossible sur l'appareil : aucun fichier illisible n'est joint, le lien permet d'écouter le vocal dans ASRAR PRO.
- Texte : « Rejoignez le groupe « ASRAR PRO » » au lieu de « Rejoignez « ASRAR PRO » sur ASRAR PRO ».

## SW v47.87 — Asrar Chat : vitesse des vocaux retenue, partage des messages sur les réseaux sociaux

- Vitesse de lecture des vocaux, comme WhatsApp :
  - bouton 1× → 1,5× → 2× à la place de la photo dès que l'écoute commence (et en pause au milieu) ;
  - vitesse retenue pour tous les vocaux, et à la prochaine visite (`ac-voice-rate`).
- Nouvelle action « Partager (WhatsApp, Facebook…) » sur un message (texte, vocal, photo, vidéo, document) :
  - le fichier est joint via la feuille de partage du téléphone, avec un texte et un lien vers ASRAR PRO ;
  - le lien est le lien d'invitation personnel au groupe quand le membre peut inviter (partage compté, arrivées attribuées au parrainage), sinon son lien de parrainage général ;
  - boutons WhatsApp, Facebook, Telegram et X (texte + lien), et « Copier le texte et le lien » ;
  - les sondages, publications et stickers ne sortent pas.
- Serveur : action `msg.share` (membre uniquement).

## SW v47.86 — Asrar Chat : messages vocaux compacts, comme WhatsApp

- Bulle de vocal environ 35 % moins haute :
  - photo de l'expéditeur avec pastille micro (à gauche pour mes vocaux, à droite pour les autres) ;
  - bouton lecture sans gros rond orange ;
  - forme d'onde plus fine, avec le point de lecture toujours visible ;
  - durée sous l'onde, à gauche ; heure et coches sur la même ligne, à droite.
- Pendant l'écoute, la vitesse (1× / 1,5× / 2×) remplace la photo, comme sur WhatsApp.
- Téléchargement et erreurs affichés à côté de la durée.

## SW v47.85 — Asrar Chat : la photo et sa légende ne disparaissent plus avant l'envoi

- Retour utilisateurs du 30/12/2026 : une photo avec légende disparaissait au moment d'envoyer.
- Cause : sur téléphone, le clavier ouvert pour la légende poussait « Envoyer » hors de l'écran. Toucher le fond pour fermer le clavier, ou appuyer sur « retour », fermait la fenêtre d'envoi. Quand le clavier se refermait pendant l'appui, celui-ci finissait aussi sur le fond.
- Fenêtre d'envoi d'un fichier (`AttachConfirm`) :
  - jamais fermée par un appui sur le fond ;
  - le bouton retour ne la ferme plus une fois une légende saisie (seuls « Fermer » et « Annuler ») ;
  - boutons « Annuler / Envoyer » toujours visibles ;
  - aperçu réduit quand le clavier est ouvert.
- `components/Modal.js` :
  - un appui sur le fond ne ferme une fenêtre que s'il a commencé sur le fond ;
  - une fermeture imposée par le navigateur prévient le composant au lieu de le laisser invisible.

## SW v47.84 — Diagnostics : mesure réseau précise (Resource Timing)

- Contexte : le diagnostic du 29/12/2026 montrait un serveur qui répond en 30 à 100 ms (Server-Timing), mais une attente de 1 à 5,6 s côté membre.
- Les diagnostics de lenteur reçoivent désormais les durées mesurées par le navigateur (`lib/resourceTiming.js`) :
  - `netQueue` : file d'attente et connexion avant l'envoi ;
  - `netConnect` : ouverture TCP+TLS ;
  - `netWait` : aller-retour jusqu'au premier octet ;
  - `netDownload` : réception du corps ;
  - `lag` : réponse déjà arrivée mais traitée en retard par une page trop occupée.
- Elles permettent de distinguer un réseau lent d'un téléphone occupé.
- Seules des durées sont transmises.

## SW v47.83 — Numéro WhatsApp : Côte d'Ivoire, Bénin et Congo acceptés

- Retour utilisateurs du 29/12/2026 : « 07 07 99 89 88 » (+225) était refusé (« Numéro invalide pour ce pays »), ce qui bloquait l'étape obligatoire du numéro WhatsApp.
- Cause : le 0 de tête du numéro local était toujours retiré (comme en France), sauf en Italie. Dans les pays suivants, il fait partie du numéro :
  - Côte d'Ivoire, avec des numéros à 10 chiffres depuis 2021 ;
  - Bénin, avec « 01… » depuis 2024 ;
  - Congo, avec 06… et 05….
- `lib/whatsappPhone.js` lit désormais le numéro local selon les règles de chaque pays (libphonenumber), avec repli sur l'ancienne composition.
- `lib/phoneCountries.js` (`composePhone`, aussi utilisé pour le Zikr) garde le 0 pour CI, BJ, CG et VA.

## SW v47.82 — Diagnostics : temps passé côté serveur

- Contexte : le diagnostic du 29/12/2026 montrait 1,1 à 2,2 s d'attente même en 4G ou wifi, sans pouvoir séparer réseau, démarrage à froid et traitement.
- Chaque API renvoie l'en-tête standard `Server-Timing` (`server/serverTiming.js`, posé par `setCors`) avec trois mesures :
  - `app` : traitement complet par la fonction ;
  - `auth` : vérification du jeton Firebase ;
  - `cold` : première requête de l'instance (démarrage à froid).
- `lib/api.js` lit cet en-tête et l'ajoute aux diagnostics de lenteur :
  - `timings.server` et `timings.serverAuth` ;
  - `timings.boot` et `cold: true` lors d'un démarrage à froid.
- Lecture : `headers − server` ≈ réseau, plus le chargement de la fonction lors d'un démarrage à froid.
- Seules des durées sont transmises.

## SW v47.81 — Asrar Chat : photo de l'expéditeur dans la notification

- La notification web d'un message affiche, à la place du logo ASRAR PRO :
  - en privé, la photo de profil de l'expéditeur ;
  - dans un groupe ou une chaîne, la photo du groupe (à défaut, celle de l'expéditeur).
- Présentation proche d'une messagerie (`meta.chat.icon` → `icon` du push).

## SW v47.80 — Asrar Chat : répondre depuis la notification

- Les notifications web d'un message Asrar Chat ont deux boutons : « Répondre » et « Marquer comme lu ».
- « Répondre » :
  - là où le navigateur propose une zone de saisie dans la notification (Chrome sur ordinateur), le message part directement, en réponse au message reçu ;
  - sinon (Chrome sur Android), la discussion s'ouvre avec le message cité et le clavier prêt (`?rep=`).
- « Marquer comme lu » : la discussion est marquée lue sans ouvrir l'application.
- Le service worker n'a pas de session : chaque notification porte un jeton signé (HMAC, 7 jours), limité au destinataire et à la discussion.
  - Fichiers : `server/asrarChat/notifToken.js` et `pages/api/asrar-chat-notify.js`.
  - Les règles habituelles s'appliquent : membre, suspension, blocage, limite de débit.
  - Clé : `CHAT_NOTIF_SECRET`, sinon dérivée des secrets serveur existants.

## SW v47.79 — Asrar Chat : nouvelle tentative après une coupure réseau

- Diagnostic du 27/12/2026 : au retour dans l'app (réseau mobile qui se réveille), les lectures d'Asrar Chat (msg.list, conv.online) échouaient en « Erreur de communication » puis réussissaient au sondage suivant.
- Les lectures d'Asrar Chat (discussions, messages, profils, explorer, commandes…) et l'accusé de lecture sont désormais relancés une fois après 0,7 s en cas de coupure ; délai d'attente normal (15 s) conservé pour ces pages plus lourdes.
- Même chose pour la lecture des J'aime et commentaires (`social` get).

## SW v47.78 — Parrainage : fenêtre « Partagez ASRAR PRO » jusqu'à 100 filleuls

- Fenêtre de partage du lien de parrainage (WhatsApp, Facebook, Telegram, X, autres applications, copier le lien) avec la progression « 37 / 100 ».
- S'ouvre à chaque ouverture de l'app puis toutes les 10 minutes d'utilisation ; « Plus tard » n'apparaît qu'après 10 secondes (retour et Échap sans effet avant).
- Pour tous les membres, abonnés compris, tant que leur lien n'a pas amené 100 filleuls ; jamais pour l'administration, ni sur la page Parrainage, ni par-dessus une autre fenêtre.
- Serveur : `/api/referral` (me) renvoie `goal` et `nudge`. Liens de partage communs dans `lib/socialShare.js`.

## SW v47.77 — Asrar Chat : bip des messages, application ouverte

- Un bip court sonne quand un message arrive alors qu'Asrar Chat est ouvert (au premier plan), quelle que soit la page d'Asrar Chat affichée ; deux bips pour une mention.
- Groupes coupés : pas de bip, sauf si l'on est mentionné. Jamais pour ses propres messages ; une rafale de messages ne donne qu'un bip.
- Application fermée ou en arrière-plan : inchangé, c'est la notification push qui sonne (pas de double son).
- Réglage « Son des messages » dans Profil (activé par défaut, mémorisé sur l'appareil).
- Serveur : le signal de boîte de réception porte `ring` pour les destinataires concernés.

## SW v47.76 — Asrar Chat : mentionner un membre avec @

- Dans un groupe, taper « @ » affiche la liste des membres (nom, pseudonyme, photo), filtrée au fil de la saisie ; un appui insère « @pseudo ». Clavier : flèches, Entrée ou Tab.
- Dans la bulle, la mention est mise en valeur et ouvre le profil ; sa propre mention est surlignée.
- La personne citée reçoit une notification « X vous a mentionné », même si elle a coupé les notifications du groupe (sans doublon avec la notification habituelle).
- Seuls les membres du groupe sont reconnus (pas l'auteur, pas d'adresse e-mail) ; mentions recalculées si le message est modifié.
- Serveur : champ `mentions` des messages, action `conv.mentionables`.

## SW v47.75 — Asrar Chat : discussions classées par onglets

- Liste des discussions en onglets **Toutes · Privées · Groupes · Chaînes** (Chaînes seulement si l'on en suit une), du plus récent au plus ancien.
- Chaque onglet indique le nombre de discussions non lues ; l'onglet choisi est retenu sur l'appareil.
- Bandeau « Premium offert » masqué dans l'onglet Privées.

## SW v47.74 — Asrar Chat : partager son lien de parrainage sur les réseaux sociaux

- Le bandeau « 3 mois de Premium offerts » est cliquable (« Partager mon lien ») : il ouvre une feuille avec la progression vers la récompense, le choix du groupe (les plus grands d'abord) et le lien personnel (code du groupe + pseudonyme).
- Partage direct sur **WhatsApp, Facebook, Telegram, X**, via « Autres applications » (feuille du téléphone) ou **Copier** ; chaque partage est compté dans « Inviter · parrainages ».
- Sans groupe partageable : bouton « Créer un groupe ». Code d'un groupe privé : administrateurs seulement.
- Serveur : action `invites.mine`.

## SW v47.73 — Asrar Chat : approbation des membres dans les groupes privés

- **Option « Approuver les nouveaux membres »** (groupe ou chaîne privé, à la création ou dans Infos) : le lien d'invitation n'ajoute plus directement, il envoie une **demande d'adhésion**.
- Les administrateurs sont notifiés, voient un bandeau « N demandes d'adhésion en attente » et un écran **Demandes d'adhésion** (Accepter / Refuser). La personne acceptée est notifiée ; le parrainage du lien est crédité à l'acceptation.
- Côté invité : « Demande envoyée. Un administrateur du groupe doit l'accepter ».
- Serveur : `ac_join_requests/{cid}/{uid}`, actions `conv.requests` et `conv.decide` (réservées aux administrateurs).

## SW v47.72 — Diagnostic du 26/12 : une requête de moins à chaque ouverture

- **Numéro WhatsApp** : un numéro déjà confirmé n'est revérifié auprès du serveur qu'une fois toutes les 6 h, au lieu de chaque ouverture (`contact-get` partait en même temps que check-access, notifications et push-subscribe : 1 à 5 s groupées en 3G). Un numéro retiré par l'administration est donc redemandé dans les 6 h.

## SW v47.71 — Secrets et Bibliothèque : j'aime et réponse sur les commentaires

- **J'aime** sur chaque commentaire (cœur + nombre), affiché aussitôt et conservé (`comments/{cat}/{key}/{id}/likes`, `book_comments/{livre}/{id}/likes`).
- **Répondre** à un commentaire : bandeau « Réponse à … », citation cliquable au-dessus de la réponse ; l'auteur cité est notifié.
- Comme dans Asrar Chat : saisie multi-ligne, Entrée = nouvelle ligne.
- Liste des commentaires d'un secret triée par date côté serveur.

## SW v47.70 — Diagnostics : requêtes gelées en arrière-plan ignorées

- **Diagnostics** : une requête en cours quand l'application passe en arrière-plan (écran éteint, autre application) n'est plus signalée comme « lente » ou « erreur réseau » — le téléphone la gèle, sa durée ne mesure rien (ex. `thread.list` « en attente » 13 min le 24/12).
- **Asrar Chat — commentaires** : la relève toutes les 10 s s'arrête quand l'application est masquée et reprend (avec une mise à jour immédiate) au retour.

## SW v47.69 — Diagnostic du 24/12 : compte plus rapide, Coran en chiffres plus fluide

- **/api/account ≈ 1 s plus rapide** à chaque ouverture : la vérification de révocation du jeton (aller-retour vers Firebase Auth) n'est plus faite pour les lectures (`contact-get`, `summary`), seulement pour les écritures et l'export. C'était la réponse lente la plus régulière (≈ 1,5 s même en 4G).
- **« Le Coran en chiffres »** : calcul du Coran entier ≈ 2,6× plus rapide (tables de valeurs indexées, comptage des mots sans double normalisation) — blocage d'≈ 1,1 s signalé sur téléphone.
- **Diagnostics** : l'action d'une API à actions multiples (ex. `msg.list` d'Asrar Chat) est enregistrée pour savoir laquelle est lente ; les échecs de préchargement d'image (indice next/image, sans effet visible) ne sont plus comptés comme « Ressource indisponible ».

## SW v47.68 — Commentaires : j'aime, réponses, plusieurs lignes

- Asrar Chat : chaque commentaire peut être **aimé** (❤ avec compteur, un par membre) et recevoir une **réponse** : « Répondre » affiche le commentaire cité au-dessus de la saisie, puis dans la réponse (toucher la citation y ramène). L'auteur du commentaire cité est prévenu.
- Saisie des commentaires sur **plusieurs lignes** : Entrée passe à la ligne, l'envoi se fait par le bouton « Envoyer » (Ctrl/⌘ + Entrée sur ordinateur). Valable aussi pour les commentaires des Secrets et de la Bibliothèque.

## SW v47.67 — Asrar Chat : la photo s'affiche dans les commentaires

- En ouvrant les commentaires d'une photo (ou vidéo, ou document), la pièce jointe est affichée en tête du panneau, avec sa légende, au lieu du seul mot « Photo ». Un toucher agrandit l'image ; un lien expiré est renouvelé automatiquement.

## SW v47.66 — Abajad : ؤ et ئ valent 1

- Dans les deux systèmes, les hamzas **ؤ** et **ئ** valent désormais **1** (comme ء), au lieu de la valeur de leur support (6 et 10). Table Maghrébi : ا 1, ب 2, ة 5, ت 400, ث 500, ج 3, ح 8, خ 600, د 4, ذ 700, ر 200, ز 7, س 300, ش 1000, ص 60, ض 90, ط 9, ظ 800, ع 70, غ 900, ف 80, ق 100, ك 20, ل 30, م 40, ن 50, ه 5, و 6, ى 10, ي 10, ء 1, ؤ 1, ئ 1.
- Le détail lettre par lettre affiche ؤ et ئ séparément. Un nouveau système personnel copié reprend ces valeurs.

## SW v47.65 — Abajad : mots de liaison (أدوات الربط), section « Débuts de phrase » retirée

- Les tronçons sont découpés sur les **mots de liaison** du Coran, en plus des signes de pause : وَ، فَ، ثُمَّ، أَوْ، أَمْ، بَلْ، لَٰكِنْ، حَتَّىٰ، أَمَّا، لِأَنَّ، بِمَا، كَيْ، إِذًا، إِنْ، إِذَا، لَوْ، لَوْلَا، مَنْ، مَا، إِذْ، حِينَ، قَبْلَ، بَعْدَ، يَوْمَئِذٍ، كُلَّمَا، أَنَّ، أَنْ، إِنَّ (et إِنَّهُ، أَنَّهُمْ…)، كَأَنَّ، إِنَّمَا، كَمَا، أَلَا، غَيْرَ، إِلَّا، مَعَ، كَذَٰلِكَ، مِثْلَ.
- Un tronçon commence sur une limite (début du verset, pause, mot de liaison) et s'arrête sur une limite : plus de section « Débuts de phrase ».
- مِنْ (« de ») n'est pas confondu avec مَنْ ; فَضْل، فَوْق… (ف de la racine) ne sont pas des liaisons.
- Le résumé indique le système utilisé (ex. « 241 en Petit : … »).

## SW v47.64 — Abajad : la liaison « وَ » sépare les tronçons

- Dans « Chercher un PM », la conjonction **وَ (et)** devient une limite de tronçon, comme les signes de pause : un tronçon peut commencer sur un mot lié par وَ et s'arrêter juste avant le prochain وَ. Ex. : 832 → « وَأَلْقَيْتُ عَلَيْكَ مَحَبَّةً مِّنِّى » (20:39) est désormais un **tronçon complet**.
- Les mots dont le wâw appartient à la racine (وَعَدَ, وَحْدَهُ, وَلِيّ, وَجْه, وَرَاء, وَيْل, وَازِرَة…) ne comptent pas comme liaison.
- « Débuts de phrase » : tronçons bien commencés mais arrêtés au milieu d'une proposition, toujours affichés à part.

## SW v47.63 — Abajad : « Débuts de phrase » en plus des tronçons complets

- Nouvelle section **« Débuts de phrase »** dans « Chercher un PM » : des tronçons qui commencent au début du verset ou après un signe de pause, mais s'arrêtent avant la pause suivante. Ex. : 832 → « وَأَلْقَيْتُ عَلَيْكَ مَحَبَّةً مِّنِّى » (Ṭâ-Hâ 20:39), qui n'apparaissait plus.
- Les « Tronçons complets » (de pause à pause) restent à part. Aucun tronçon commencé au milieu d'une phrase n'est proposé.

## SW v47.62 — Abajad : la hamza isolée (ء) vaut 1

- Dans les deux systèmes (Mashreqi et Maghrébi), la hamza isolée **ء** vaut désormais **1**, comme l'alif (au lieu de 0). Ex. : شيء = 311 (Mashreqi) / 1 011 (Maghrébi).
- Les totaux, le détail lettre par lettre, « Le Coran en chiffres » et « Chercher un PM » en tiennent compte. Un nouveau système personnel copié d'un système intégré reprend ء = 1.

## SW v47.61 — Abajad : seulement les tronçons complets

- « Chercher un PM dans le Coran » ne propose plus que des **tronçons complets** : du début du verset ou d'un signe de pause (ۖ ۗ ۚ ۛ ۘ) jusqu'au signe suivant ou à la fin du verset. Plus de phrases coupées au milieu (« Vers ta mère, afin que… »).
- ۙ (« ne pas s'arrêter ») et ۜ (simple respiration) ne sont pas des pauses. Signe collé au mot ou séparé par une espace : les deux sont reconnus.
- Section renommée « Tronçons complets », avec la règle rappelée sous le titre. Mots, versets entiers et sourates : inchangés.

## SW v47.60 — Asrar Chat : confirmation avant l'envoi d'un fichier

- Une photo, une vidéo ou un document choisi n'est plus envoyé tout de suite : une fenêtre **« Envoyer la photo ? »** (ou la vidéo, le document) montre l'aperçu, le nom, la taille et le destinataire.
- Légende facultative envoyée avec le fichier.
- **Annuler** n'envoie rien ; **Envoyer** lance l'envoi habituel (bulle « en cours », réessai en cas d'échec).

## SW v47.59 — Écriture spirituelle : écriture détachée épurée

- Surface plus sobre en mode « Écriture détachée » : une seule carte, sections séparées par des filets fins, libellés discrets, contrôles de même hauteur ; thème sombre et accent orange conservés.
- Texte arabe plus lisible : zone plus haute (jusqu'à 280 px), interlignage plus aéré, défilement interne discret.
- Lettres détachées : trois chiffres clés (lettres, total à écrire, parties), puis une grille régulière de pastilles (la lettre, sa valeur en dessous). Aperçu des 36 premières, bouton **Tout afficher** / **Réduire** (défilement interne une fois déplié).
- Bouton « Générer le texte » plein, sans halo. Toutes les fonctions sont conservées (sourate, suggestions, répétitions, parties d'un long texte, fichier et outils).

## SW v47.58 — Asrar Chat : 3 mois de Premium offerts toutes les 100 personnes amenées

- Toutes les **100 personnes** qui rejoignent un groupe ou une chaîne grâce au lien personnel d'un membre, celui-ci reçoit **3 mois de Premium**, automatiquement, ajoutés à son accès en cours. La récompense se renouvelle à chaque nouvelle tranche de 100.
- Chaque personne compte une seule fois, tous groupes confondus. Le membre reçoit une notification « 3 mois de Premium offerts ! » ; l'octroi figure dans ses achats.
- « Inviter · parrainages » affiche l'avantage avec une barre de progression (ex. 37 / 100) et les récompenses déjà gagnées.
- Une annonce dans la liste des discussions fait connaître l'avantage du partage (masquable).

## SW v47.57 — Asrar Chat : liens cliquables et parrainages

- Les liens dans les messages sont cliquables (http, https et www.). Un lien vers ASRAR PRO, par exemple une invitation à un groupe, s'ouvre sur place et fait rejoindre le groupe ; un autre site s'ouvre dans un nouvel onglet.
- Nouveau menu **« Inviter · parrainages »** dans un groupe ou une chaîne : chaque membre a son lien personnel (le lien du groupe suivi de son pseudonyme), avec les boutons Partager et Copier.
- Chaque partage est compté, et chaque personne qui rejoint par un lien est attribuée au membre qui l'a partagé (une seule fois par personne).
- Chaque membre voit ses chiffres : partages, personnes amenées, encore membres. Les administrateurs voient en plus le classement : qui a partagé le lien, combien de fois, combien de personnes chacun a amenées, et leurs noms.
- Groupe privé : seuls les administrateurs partagent le lien (c'est sa clé d'accès) ; groupe ou chaîne publics : tous les membres.

## SW v47.56 — Géomancie : rechercher dans les interprétations du thème

- Sous l'écu, une barre **« Rechercher dans les interprétations »** : un mot (ex. « maladie ») est cherché dans la Parole et le Secret final des 16 maisons, ainsi que dans l'interprétation du Juge (M15) et de la Sentence (M16).
- Résultats regroupés par maison (« Maison 6 – L'Épreuve »), avec seulement les phrases qui contiennent le mot, surligné ; nombre d'occurrences et de maisons affiché.
- Sans tenir compte des majuscules ni des accents (« sante » trouve « Santé ») ; un début de mot suffit (« mal » trouve « maladie »).
- Un appui sur un résultat ouvre la maison, où le mot reste surligné dans toutes les interprétations.

## SW v47.55 — Ancienne application Android : passage en un appui

- L'écran de l'ancienne application propose un seul bouton, **« Passer à la nouvelle ASRAR PRO »**, qui ouvre le navigateur sans rien copier. Il vise asrarpro.com (sans « www »), adresse que l'ancienne application ne réclame pas.
- Page relais asrarpro.com/decouvrir/passer-au-web : 1. désinstaller l'ancienne application (Play Store) ; 2. installer la nouvelle (www.asrarpro.com/installer, qui reste alors dans le navigateur).
- Tout le reste de asrarpro.com renvoie vers www.asrarpro.com. Tant que asrarpro.com n'est pas relié au site dans Vercel, l'écran garde l'ancien parcours (copier l'adresse), qui reste aussi en repli (« Le navigateur ne s'ouvre pas ? »).

## SW v47.54 — Chercher un PM : copier un tronçon

- Chaque résultat de « Chercher un PM dans le Coran » a son bouton **Copier** : le tronçon, le mot ou le verset trouvé (le passage surligné, avec ses voyelles) part dans le presse-papiers ; le bouton confirme « Copié ».

## SW v47.53 — Abajad : chercher un PM dans le Coran

- Abajad → **Chercher un PM dans le Coran** : un nombre et un système (Maghrébi, Mashreqi ou personnel) donnent tous les mots, tronçons de verset (mots consécutifs), versets entiers et sourates entières de même valeur, le passage surligné dans son verset. Exemple : 644 en Maghrébi → 12 mots (يدخل × 8, فصدقت, فاعتزلون, تدمر, الوسواس).
- Depuis un calcul, le lien « Chercher … (Maghrébi) dans le Coran » lance directement la recherche du total.
- Les versets s'affichent avec la police coranique d'Al Qalam : tous les signes du texte Uthmani sont rendus, y compris sur les téléphones qui n'en ont pas.

## SW v47.52 — Le Coran en chiffres : détail verset par verset

- Un appui sur une sourate ouvre ses versets : texte, rang dans le Coran (الترتيب في القرآن), mots, lettres et valeurs Mashreqi, Maghrébi et de vos systèmes. Al-Fatiha : 786 / 1 026, 581, 618, 241, 836 / 1 076, 1 072 / 1 282, 6 009 / 4 359.
- Les multiples de 19 (le nombre de lettres de la Basmala) ressortent en rouge, dans la liste des sourates comme dans les versets.
- Le bouton « Retour aux sourates » et le retour d'Android ramènent à la liste.

## SW v47.51 — Abajad : le Coran en chiffres

- Abajad → **Le Coran en chiffres** : pour chacune des 114 sourates, le nombre de versets, de mots et de lettres et les valeurs abjad Mashreqi (حساب الجمل التقليدي), Maghrébi et de vos systèmes personnels, avec en tête le total du Coran entier (6 236 versets). Al-Fatiha : 7 versets, 29 mots, 139 lettres, 10 143 et 9 183.
- Recherche d'une sourate par numéro ou par nom ; la Basmala en tête des sourates (2 à 114, sauf 9) peut être comptée ou non.

## SW v47.50 — Abajad : vos propres systèmes de valeurs

- Abajad → **Ajouter mon système de valeurs** : un nom, puis la valeur de chacune des 33 lettres — les 28 lettres et ة, ى, ء, ؤ, ئ, qui ont ici leur propre valeur. Remplissage rapide à partir du Maghrébi, du Mashreqi ou tout à 0.
- Chaque système s'affiche en carte à côté des deux systèmes intégrés (crayon pour le modifier ou le supprimer) et peut être décomposé comme eux. Les systèmes sont gardés sur l'appareil (jusqu'à 20).

## SW v47.49 — Abajad : décomposition du total

- Abajad → **Décomposer le total** : le total (Maghrébi par défaut, ou Mashreqi) est donné en facteurs premiers (1 026 = 2 × 3³ × 19) et en tous ses produits a × b, du plus petit facteur au plus grand (2 × 513, 3 × 342 … 513 × 2). Un total premier est signalé comme tel.

## SW v47.48 — Nouveau module Abajad (Sciences traditionnelles)

- Menu Sciences traditionnelles → **Abajad** : valeur abjad de n'importe quel texte arabe, dans les deux systèmes — حساب الجمل التقليدي (Mashreqi, Basmala = 786) et المغربي (Maghrébi, Basmala = 1026) —, avec le nombre de lettres et de mots et le détail lettre par lettre.
- Un verset ou une sourate entière se charge directement depuis le Coran (texte Uthmani, Basmala en option) ; voyelles, signes de récitation et numéros de versets sont ignorés, ٱ compte comme ا.
- Accès premium (formule 1 an), comme Al Qalam, Géomancie et Hatims. Les anciens liens /abajad et /abjad mènent de nouveau au module.

## SW v47.47 — Application web : plus de module Android chargé pour rien

- Le module Capacitor (propre à l'ancienne application Android) n'est plus téléchargé dans l'application web ni dans le navigateur : il ne sert qu'à la coquille native. Son chargement échouait parfois sur réseau lent et remontait en « Ressource indisponible » sur /menu (diagnostic du 20/12/2026).

## SW v47.46 — Refus des notifications : l'application se ferme

- Plus de seconde fenêtre « Les notifications sont bloquées » : un refus ferme l'application. Si le navigateur n'autorise pas la fermeture, un écran d'une ligne reste à la place (« ASRAR PRO ne fonctionne pas sans notifications… ») et disparaît de lui-même une fois les notifications autorisées dans les réglages.
- Plus d'invite automatique sans geste à la connexion : Chrome pouvait l'afficher puis l'écarter aussitôt (effet de « flash »), voire la compter comme un refus. La demande passe uniquement par le bouton « Activer les notifications ».

## SW v47.45 — Notifications obligatoires : bouton retour d'Android

- Le bouton retour d'Android fermait la fenêtre « Autoriser les notifications » (Chrome ferme une fenêtre modale au retour, sans possibilité de l'empêcher) : elle se rouvre désormais aussitôt tant que l'autorisation manque.

## SW v47.44 — Notifications obligatoires dès l'ouverture

- La fenêtre « Autoriser les notifications » s'ouvre avant le premier affichage de l'app quand l'autorisation manque : après un rechargement, on pouvait naviguer (ouvrir un secret…) pendant les quatre secondes qui précédaient son apparition.

## SW v47.43 — Notifications obligatoires

- La fenêtre « Autoriser les notifications » ne se ferme plus (ni « Plus tard », ni Échap, ni appui à côté) tant que l'autorisation n'est pas accordée : l'app reste inaccessible jusque-là.
- Notifications bloquées : marche à suivre dans les réglages du téléphone, puis « J'ai autorisé, continuer » ; vérification automatique au retour dans l'app, abonnement immédiat une fois l'autorisation accordée.
- Autorisation accordée mais abonnement impossible (réseau, réglage de Mon compte) : la fenêtre redevient fermable.

## SW v47.42 — Notifications dans l'application installée (PWA)

- Fenêtre « Autoriser les notifications » au démarrage quand l'appareil n'est pas abonné : l'invite automatique n'était présentée qu'une fois par navigateur, souvent déjà consommée dans Chrome avant l'installation de l'app ; l'application installée restait alors sans autorisation (« Non autorisé » dans Android). Le bouton « Activer les notifications » déclenche la demande d'Android.
- Notifications bloquées : la fenêtre explique comment les rétablir dans les réglages du téléphone. La demande revient chaque jour tant qu'elle n'est pas acceptée.
- Mon compte : réactiver « Autoriser les notifications sur mes appareils » réabonne aussi l'application web, plus seulement l'ancienne application Android.

## SW v47.32 — Démarrage plus léger et plus fiable (diagnostics du 12 décembre)

- Application Android et site : l'appareil n'est plus réenregistré pour les notifications à chaque ouverture ; une fois par jour pour le même compte et le même appareil, aussitôt après un changement de compte, de jeton ou du réglage des notifications. Une requête de moins au démarrage, au moment où l'accès, le badge et l'enregistrement partaient ensemble.
- Coupure réseau ou réponse illisible au démarrage (reprise du réseau mobile) : une seule nouvelle tentative automatique, uniquement pour la vérification d'accès, le badge et la liste des notifications et l'enregistrement de l'appareil — jamais pour un envoi ou une action.
- Notifications : un téléphone n'est plus notifié des messages de son propre auteur ; un appareil n'appartient qu'au dernier compte connecté.

## SW v47.31 — Motion Material 3 dans toute l'application

- Fondu à chaque changement de page, cartes et listes en cascade, onde au toucher sur les boutons et cartes, léger tassement à la pression.
- Asrar Chat : messages qui arrivent de leur côté, panneaux qui glissent (courbe emphasized), petites fenêtres qui s'agrandissent.
- Opacité et translation uniquement ; désactivé avec « réduire les animations ».

## SW v47.30 — Correctifs issus des diagnostics : Hijri et Planète dans l'app Android, Géomancie sur anciens iPhone

- Application Android : les rappels des phases Hijri, les notifications de changement d'heure planétaire et le diagnostic de l'alarme échouaient (« LocalNotifications.then() is not implemented ») ; plugins Capacitor renvoyés dans un objet ordinaire.
- Géomancie et Al Qalam : expressions régulières sans lookbehind, refusées par Safari avant 16.4 (la page ne se chargeait pas sur les anciens iPhone).

## SW v47.29 — Asrar Chat : déplacement fiable dans les vocaux, lecture du vocal suivant

- Vocaux : une seule durée de référence pour le compteur et la forme d'onde (fini 13:18, 8:23, 30:30) ; pendant le glissement, seule la position visée s'affiche, appliquée une fois au relâchement sans changer lecture/pause ; plus de retour à zéro ni de chargement pendant le geste.
- À la fin d'un vocal, le suivant de la discussion démarre seul.
- Discussion : « Chargement des messages… » jusqu'à l'arrivée de l'historique (plus de « Aucun message » trompeur).

## SW v47.28 — Vocaux corrigés, fichiers allégés, notifications effacées après 24 h

- Asrar Chat : durée et progression des vocaux corrigées (30 s affichées 30:30, progression bloquée à 0) ; durée mesurée à l'enregistrement, durée réelle du fichier à la lecture (corrige aussi les anciens vocaux).
- Photos converties en WebP et réduites à 2048 px avant l'envoi ; vocaux en Opus mono 24 kbit/s (≈ 180 Ko par minute), micro avec réduction de bruit.
- Notifications effacées 24 h après leur création (nouvelle notification, ouverture du centre, cron toutes les 5 min sur tous les comptes) ; tâches d'envoi terminées gardées 24 h au lieu de 30 jours.

## SW v47.27 — Asrar Chat : en ligne, vocal en pause, envoi confirmé, commentaires, sondages, messages payants, emojis et stickers

- Nombre de membres en ligne dans l'en-tête et liste « En ligne · N » ; présence du correspondant en privé.
- Vocal : pause, écoute avant l'envoi, reprise. Envoi confirmé : « Envoi… », puis coche, ou « Non envoyé » avec Réessayer/Annuler.
- Commentaires sous chaque message (discussion parallèle, auteur notifié). Messages supprimés retirés de la discussion et de l'aperçu.
- Menu « Joindre » : document, photo, galerie, sondage (2 à 10 réponses, date de fin), message gratuit ou payant (propriétaire et administrateurs ; aperçu flouté, paiement Wave, Orange Money, PI-SPI ou WhatsApp). Orange Money ajouté aux moyens de paiement des vendeurs.
- Sélecteur d'emojis et de stickers (formules arabes, grands emojis) à côté du champ message.

## SW v47.26 — Barres système Android lisibles en thème clair

- Les icônes de la barre d'état et de la barre de navigation suivent le thème de l'app (sombres en thème clair, claires en thème sombre) au lieu du thème du téléphone ; theme-color du navigateur aussi.

## SW v47.25 — Asrar Chat : téléchargement automatique des vocaux

- Comme WhatsApp : un vocal qui approche de l'écran est téléchargé en arrière-plan (deux à la fois) puis rangé sur l'appareil ; au toucher, lecture immédiate. Un toucher pendant le téléchargement l'attend au lieu de le doubler. Coupé en mode Économiseur de données.

## SW v47.24 — Asrar Chat : fichiers gardés sur le téléphone comme WhatsApp ; références Rouwhanes corrigées

- Asrar Chat : vocaux, images et documents rangés après le premier téléchargement puis relus depuis l'appareil (plus de nouveau téléchargement à chaque retour). Application Android : dossier `Android/media/com.Asrar/Asrar Pro/` (« Asrar Pro Audio » caché de la galerie, « Asrar Pro Images » visible, « Asrar Pro Documents » ouverts avec l'application du téléphone). Navigateur ou ancien APK : cache du navigateur, épargné par les purges du service worker.
- Rouwhanes : l'identifiant Firebase d'un verset n'est plus affiché comme référence.

## SW v47.23 — Commentaires sans e-mail ; Ma Boutique mobile ; Combinaisons, Rouwhanes et fiche produit refondues

- Commentaires (Secrets, Bibliothèque) : panneau inférieur opaque partagé (en-tête fixe avec compteur, liste chronologique, saisie fixée au-dessus du clavier), nom de profil ou « Membre », brouillon conservé en cas d'échec. Les API ne renvoient plus d'e-mail ni d'uid d'auteur (lectures groupées réduites au nombre et aux étoiles) ; nœud RTDB `comments/` fermé aux accès directs.
- Ma Boutique : en-tête compact (logo, nom, statut, Partager, Prolonger) et onglets Produits, Commandes, Paramètres ; menu ⋯ Modifier / Supprimer avec confirmation nominative ; statistiques repliables.
- Fiche « Ajouter un produit » : 1 à 5 photos (photo principale, compteur), prix FCFA formaté ; règle appliquée aussi par l'API (0 ou 6 photos refusées).
- Combinaisons : cartes compactes et panneau de détails (calcul LTR, « Copier la combinaison »).
- Rouwhanes : en-tête compact, champ arabe extensible, suggestions sous le champ, bouton « Afficher les Rouwhanes » jamais recouvert.

## SW v47.22 — Notifications instantanées ; Zikr collectif à l'image d'Asrar Chat ; boutiques du Marché lisibles

- Notifications : chaque message d'Asrar Chat et du Zikr collectif est notifié tout de suite (plus de pause de 8 s entre deux notifications). Livraison directe par destinataire, en parallèle, après la réponse HTTP ; le cron ne reprend que les échecs. Web push urgent pour les discussions.
- Zikr collectif : bulles, date, citation de vocal, coches, vocal et réactions sous la bulle comme Asrar Chat.
- Marché : favori de boutique dans sa propre colonne ; nom et sous-titre sur deux lignes au lieu d'être tronqués.

## SW v47.21 — Asrar Chat : réactions ajustées à leur contenu

- Les réactions (❤️ 🙏…) ne s'étirent plus sur toute la largeur sous la bulle : pastille compacte, à gauche sous les messages reçus et à droite sous les vôtres.

## SW v47.20 — Aucune publicité : abonnements uniquement ; site ouvert sur Android

- Toutes les publicités retirées : Adsterra (bannières, encarts dans les listes, lien sponsorisé, pub au clic), vidéos récompensées AdMob / Unity / LevelPlay (portail d'abonnement, Zikr collectif tous les 100 grains), bannières Android, choix publicitaires (UMP) dans Mon compte.
- Accès : un abonnement actif est la seule façon d'ouvrir les modules ; le serveur ne délivre plus de passe publicitaire (`/api/get-content` refuse sans abonnement, avant toute lecture). Endpoints `/api/ad-reward`, `/api/admob-ssv`, `/api/unity-ads-callback` supprimés ; `/api/check-access` ne renvoie plus de crédits publicitaires ; les anciens compteurs `ad_stats` sont ignorés.
- Paiement inchangé : Wave, PI-SPI et WhatsApp (message WhatsApp : « Je souhaite activer mon abonnement »).
- CSP sans domaines Adsterra ; `ads.txt` et `app-ads.txt` supprimés ; politique de confidentialité, pages « Découvrir » et « À propos » : aucune publicité.
- Site ouvert aux navigateurs Android : plus de redirection vers Google Play ni d'écran « s’utilise dans l’application » ; le menu propose « Application Android (facultatif) », qui ouvre l’application si elle est installée, sinon Google Play. Variable `NEXT_PUBLIC_IOS_WEB_ONLY` supprimée.
- Android 8.4.0 : SDK publicitaires (AdMob, Unity Ads, adaptateurs de médiation, UMP), APK de diagnostic de médiation et outil Ads Shower supprimés.
- Page et fenêtre « Soutenir ASRAR PRO » supprimées, avec tout ce qui les ouvrait : bouton du menu latéral et de Mon compte, invitation dans le menu, remerciements après un export (Al Qalam, Combinaisons, Géomancie, Rouhaniya, Wafq) et après les tours de chapelet, lien Wave de don.
- Asrar Chat, messagerie retravaillée (identité sombre et orange conservée) :
  - Vocaux : lecteur intégré à la bulle, disposé « lecture · forme d'onde · durée » (lecture/pause, forme d'onde réelle cliquable et glissable, durée puis progression, vitesse 1× / 1,5× / 2×, un seul vocal à la fois). Cause du « 0:00 / 0:00 » : lecteur natif sans préchargement, vocaux WebM sans durée dans l'en-tête, lien signé renouvelé à chaque relecture (toutes les 10 s) qui réinitialisait la lecture. Désormais : durée enregistrée à l'envoi ou calculée au décodage, fichier téléchargé une fois avec progression, connexion bloquée détectée (20 s), lien expiré renouvelé, bouton « Réessayer ». Anciens vocaux (sans marqueur audio) reconnus par leur nom de fichier au lieu de s'afficher comme vidéo.
  - Liens signés des images, vidéos et vocaux conservés entre deux relectures tant qu'ils restent valables ; renouvelés automatiquement s'ils échouent, y compris sur les pages anciennes.
  - Fil : bulles regroupées par auteur (nom une seule fois, pointe sur la première bulle), séparateur de date (« 23 novembre ») une fois par jour, bulles arrondies et aérées, heure sur sa propre ligne en bas à droite de chaque bulle (posée sur les photos), médias bord à bord, la vue ne saute plus en chargeant les messages précédents ni à l'arrivée d'un message pendant la lecture d'anciens.
  - Actions : appui long (ou clic droit) ; le bouton « ⋮ » de chaque bulle et le menu des contrôles natifs ont disparu (chevron discret au survol sur ordinateur).
  - Réponses : nom de l'auteur cité (« Vous » pour soi) et aperçu sur deux lignes, ou icône + type pour un média (« Message vocal · 0:24 ») ; toucher la citation ramène au message d'origine (chargé au besoin depuis les pages plus anciennes) et le met en surbrillance.
  - Coches orange : ✓ envoyé, ✓✓ lu par le correspondant ou par tout le groupe ; ✓✓ grises : lu par une partie du groupe. Discussion privée : lecture établie par le dernier message lu (plus fiable que l'heure).
  - « Infos du message » (vos messages) : envoyé, modifié, lu / pas encore lu ; en groupe, listes « Lu par » et « Pas encore lu » (nouvelle action serveur `msg.info`). L'heure exacte de chaque lecture n'étant pas enregistrée, elle n'est pas affichée.
  - Saisie : micro ou envoyer selon le texte, champ qui s'agrandit, enregistrement avec chronomètre, annulation (corbeille) et envoi ; arrêt automatique à 15 min ; un vocal peut répondre à un message. Arabe (RTL) et français (LTR) détectés par message, citation et aperçu.

## SW v47.19 — Al Qalam : écriture détachée des longues sourates par parties

- Plafond du texte entier porté à 3 000 000 lettres détachées (Al-Baqara, la plus longue sourate : ≈ 1 940 000).
- Au-delà de 300 000 lettres, découpage automatique en parties (sans couper une lettre) : sélecteur « Partie N sur M », chaque partie écrite et exportée séparément, fichier nommé « … - partie N sur M ». Al-Baqara : 7 parties ; Al-Waqi'a (≈ 137 000) tient en une seule.
- Simulation : Al-Baqara d'un seul tenant (≈ 3,9 millions de caractères) dépasse le budget d'export téléphone et le rendu PDF dure plus de 12 minutes sur ordinateur, d'où le découpage.

## SW v47.18 — Al Qalam : PDF Android avec texte, sans cadre sombre

- Android : le texte à imprimer n'est plus retiré dès l'événement « fin d'impression », émis avant le dessin de l'aperçu (le PDF sortait sans texte). Il reste masqué à l'écran et est remplacé au prochain export.
- Marges de page à 0 (sur Android elles prenaient le fond natif sombre de l'application) ; marge de 0,3 cm reportée dans le texte et répétée à chaque page.
- Impression : bande de la barre d'état et marges de sécurité retirées.

## SW v47.17 — Al Qalam : PDF sur fond blanc, sourates fiables, sourates dans l'écriture détachée

- PDF (impression) : fond blanc et texte noir forcés quel que soit le thème ; le thème sombre donnait une page noire illisible.
- Sourates et versets : copie locale d'abord (7 jours / 1 jour), puis serveur (`/api/list-content`, nouvelle source « sourate »), puis lecture directe de la base, puis ancienne copie. La lecture directe du nœud volumineux échouait souvent sur mobile.
- Écriture détachée : choix facultatif d'une sourate, dont le texte remplit le champ ; suggestions de versets pendant la saisie ; variantes ک, ٱ, ی comptées comme ك, ا, ي ; détail limité aux 60 premières lettres et alerte au-delà de 20 000 lettres.

## SW v47.16 — Al Qalam : écriture détachée

- Nouveau mode « Écriture détachée » dans Al Qalam : chaque lettre du texte est écrite isolée autant de fois que sa valeur dans le tableau maghrébin (`lib/abjad.js`), puis tout est réuni. Ex. : الله → ا ×1, ل ×30, ل ×30, ه ×5 (66 lettres).
- Détail lettre par lettre et total affichés sous le champ ; voyelles, chadda, tatwil et caractères non arabes ignorés ; limite de 20 000 lettres (`lib/alqalamDetachee.js`).
- Menu des modes : quatre cartes, deux par ligne.

## SW v47.15 — Asrar-chat : notifications façon messagerie

- Chaque message d'une discussion, d'un groupe ou d'une chaîne notifie (avant : seul le premier jusqu'à l'ouverture). Une rafale est regroupée : au plus un push toutes les 8 s par membre.
- Une notification par discussion, remplacée et qui ressonne à chaque message : titre avec le nombre de non-lus (« Élèves (3 nouveaux messages) »), corps avec les 4 dernières lignes.
- Nouveau canal Android « Asrar-chat », séparé de « Messages & Zikr ».
- Seul le début d'une série entre dans le centre de notifications et part sur WhatsApp ; les messages suivants ne sont que des push (`whatsapp: false`). Les discussions en sourdine ne notifient toujours pas.

## SW v47.14 — Asrar-chat : photo de groupe par le propriétaire

- Fiche « Infos » d'un groupe ou d'une chaîne : bouton « Ajouter une photo » / « Changer la photo », visible du seul propriétaire (créateur). La photo est enregistrée dès le choix et s'affiche dans la liste des discussions, l'Explorer et l'en-tête.
- Le serveur refuse une photo envoyée par un autre membre, administrateurs compris (`conv.update`) ; nom, description et visibilité restent modifiables par les administrateurs.

## SW v47.13 — Asrar-chat : moins de refus des règles, outil Ads Shower

- Asrar-chat : un visiteur d'une discussion publique (non membre) n'écoute plus `ac_signals` ; ces lectures étaient refusées par les règles RTDB à chaque ouverture. Il reste sur le sondage de 10 s ; le temps réel démarre dès qu'il rejoint la discussion.
- Règles RTDB : la production a été vérifiée identique à `rules/database.rules.json` (3 décembre).
- Nouvel outil de test séparé `tools/ads-shower` (APK, hors application) : boucle chargement / affichage / fermeture sur appareil de test forcé, Ad Inspector pour tester une source unique.

## SW v47.12 — Liens Wave : frais Wave de 1 % inclus

- Les liens marchands Wave des abonnements demandent le prix + 1 % de frais Wave, pour que le montant reçu corresponde exactement à la formule : 3 mois 15 150 FCFA, 6 mois 25 250 FCFA, 1 an 45 450 FCFA, Ma Boutique 5 050 FCFA (champ `waveAmount` dans `lib/plans.js`). Le palier d'accès `level` reste inchangé (15000 / 25000 / 45000).
- Quand Wave est choisi, l'écran d'abonnement affiche le montant Wave et la mention « + 1 % de frais Wave ». PI-SPI et WhatsApp gardent les prix d'origine. Le lien de contribution libre reste sans montant.

## SW v47.11 — Corrections issues des diagnostics du 29/11

- Marché : un seul chargement de fiche produit à la fois (des appuis répétés sur un réseau lent lançaient autant de requêtes, jusqu'au délai dépassé).
- Après un déploiement, un ancien fichier JS du site introuvable (`/_next/static/…`) recharge la page une fois (au plus une fois par minute) au lieu de laisser l'écran cassé (`lib/chunkRecovery.js`).
- Diagnostics : les erreurs réseau d'une requête interrompue pendant que l'application est en arrière-plan ne sont plus remontées ; le rendu de l'aperçu d'impression Android après un export PDF (Al Qalam) n'est plus compté comme un blocage.

## SW v47.10 — Le Marché s'ouvre directement depuis le menu

- La famille « Marché » du menu ouvre directement le Marché (plus de page de sous-menu ; `/menu/marche` redirige vers `/marche`).
- En-tête du Marché : flèche « Retour au menu » à gauche, accès « Boutique » (Ma boutique) et « Commandes » à droite. Le grand bouton « Menu » fixé en bas est supprimé.

## SW v47.09 — L'application s'ouvre sur le menu, le Marché devient une famille du menu

- Beaucoup de visiteurs s'arrêtaient au Marché (page d'accueil) sans ouvrir le menu : l'accueil `/` redirige désormais vers `/menu` (redirection 307 dans `next.config.mjs`) et le Marché vit sur `/marche` (`app/marche/page.tsx`).
- Nouvelle famille « Marché » en tête du menu : Marché Mystique (`/marche`), Ma Boutique, Demandes (`lib/modulesCatalog.tsx`, page `/menu/marche`). Plus de flèche « Retour au Marché » dans l'en-tête du menu.
- Anciens liens conservés : `/?item=` et `/?shop=` (liens courts `/s`, notifications, favoris) renvoient au Marché avec leurs paramètres ; les nouveaux liens et notifications pointent directement vers `/marche`.
- Bouton retour Android : le menu est l'écran racine (sortie), le Marché revient au menu. Les boutons « Retour » des modules mènent au menu. La bannière AdMob reste sur le Marché (surface `home`).

## Android 8.3.7 — Adaptateur ironSource Ads dans la médiation AdMob

- Adaptateur `com.google.ads.mediation:ironsource:9.6.0.1` : ironSource était configuré dans les groupes de médiation AdMob mais l'adaptateur manquait dans l'APK (Ad Inspector : « Adapter : Failed: Not found »), donc cette source n'enchérissait jamais.

## Android 8.3.6 — Blocs AdMob « high » en priorité, repli sur les blocs par défaut

- Chaque format essaie d'abord son bloc « high » (eCPM minimal élevé), puis, s'il ne renvoie aucune annonce, le bloc par défaut : ouverture (`1739268591` → `8571013678`), interstitiel (`6831813175` → `7998946847`), bannière (`6582345828` → `4160161224`), récompensé (`2847200667` → `9551701662`, aussi pour le préchargement), interstitiel avec récompense (`6939945186` → `3047224257`). Le natif du menu garde son bloc unique (`AdUnitChain.java`).
- La validation serveur des récompenses (`/api/admob-ssv`) accepte aussi les deux blocs « high » récompensés.

## Android 8.3.5 — Liftoff Monetize dans la médiation AdMob

- Adaptateur de médiation Liftoff Monetize (ex-Vungle) pour AdMob ; `app-ads.txt` complété (ligne DIRECT Liftoff et revendeurs). Configuration console : `docs/admob-mediation.md`.

## SW v47.08 — Pages publiques « Découvrir » (validation AdSense)

- AdSense refusait le site (« annonces sur des pages sans contenu d'éditeur ») : tout le site exige une connexion Google, le HTML serveur était vide (`PwaGate`) et le robot mobile de Google, qui se présente comme Android, était dérouté vers Google Play.
- Nouvelles pages publiques rendues sur le serveur, sans connexion ni publicité : `/decouvrir` (présentation), une page par module (`/decouvrir/<module>`), `/decouvrir/a-propos`, `/decouvrir/contact`. Textes dans `lib/publicPages.js`.
- `PwaGate` et `Providers` laissent passer ces pages ; les robots (Googlebot, Mediapartners-Google, AdsBot…) ne sont plus déroutés vers Google Play (`BOT_UA`, `lib/storeRedirect.js`).
- `robots.txt` (sans `/api/`) et `sitemap.xml` (pages publiques et politique de confidentialité) ; lien « Découvrir ASRAR PRO » sur l'écran de connexion du site.

## Android 8.3.4 / SW v47.07 — Bannières AdMob des écrans, Adsterra sur le site, verrou strict du Zikr, icônes nettes

- Bannière AdMob fixe en bas de l'écran pour les Secrets mystiques (`secrets`) et la Bibliothèque (`library`), comme sur le Marché (`home`). Le menu garde son encart natif ; l'app-open et l'interstitiel de transition restent limités à l'accueil et au menu (`AdMobDisplayAds.BANNER_SURFACES`, `lib/inFeedAds.js#displaySurface`).
- Adsterra réservé au site (iPhone/iPad et ordinateur) : encart 300x250 (iframe sandboxé chargé à l'approche) toutes les 6 cartes dans les Secrets, la Bibliothèque et le Marché, jamais en fin de liste, étiquette « Publicité » (`components/InFeedAd.js`) ; bandeau 320x50 en haut de la discussion du Zikr collectif, loin du champ de saisie. Jamais pour un abonné ; `NEXT_PUBLIC_ADSTERRA_BANNERS=0` les coupe.
- Le site rouvre sur ordinateur : seuls les navigateurs et PWA Android sont encore déroutés vers Google Play (`lib/storeRedirect.js`). Sur ordinateur, pendant la pause des formats web : bannières et Native Banner Adsterra (ni Social Bar ni Popunder).
- Application Android : plus AUCUN format Adsterra (ni Native Banner, ni bannières, ni bandeau des Ressources) ; uniquement les bannières AdMob et les vidéos récompensées. `NEXT_PUBLIC_ADSTERRA_IN_APP` n'est plus utilisée.
- Le verrou des 100 grains ne se lève plus après deux échecs de chargement : une vidéo absente, une coupure réseau ou une erreur laissent le compteur figé jusqu'à ce que l'utilisateur sans abonnement regarde une vidéo jusqu'au bout ou s'abonne. Ferme le contournement par mode avion ou bloqueur de publicités (DNS privé).
- Messages clairs selon la cause (aucune vidéo disponible, connexion, appareil) ; bouton « S'abonner » dans la fenêtre du verrou ; le verrou se lève dès que le compte est abonné (vérifié aussi en rouvrant la fenêtre).
- Couche avant de l'icône adaptative à la bonne taille (108 dp : 81 à 432 px selon la densité) : les anciens fichiers faisaient 36 à 192 px, la taille des anciennes icônes, et Android les agrandissait ~2,25× (icône floue).
- Écran de démarrage : logo dédié `splash_icon` (288 dp, jusqu'à 1152 px) au lieu de l'icône du lanceur, très agrandie et floue à cette taille. Fond du logo aligné sur l'icône (#EFEFEF).
- Toutes les tailles sont des réductions depuis `public/assets/logo-full.png` (640 px) : aucune n'est agrandie. Générateur reproductible : `scripts/generate-android-icons.py` (Pillow).
- Exports Word/PDF dans l'application : délai maximal (enregistrement 20 s, impression 8 s) pour que la fenêtre d'attente ne reste plus affichée indéfiniment (`lib/nativeFiles.js`).

## Android 8.3.3 / SW v47.06 — Attente des vidéos dans l'application

- La fenêtre Android « Continuer avec une publicité / Chargement… » est remplacée par une attente dans la fenêtre de l'application (`components/AdLoadingState.js`) : anneau aux couleurs de l'application, « Préparation de votre vidéo… », message après 8 s si la connexion est lente, bouton « Annuler » ; puis « Validation de votre point… » pendant la confirmation serveur. Fenêtre d'abonnement et verrou du Zikr collectif.
- Natif : mode `silent` de `showRewarded` (sans fenêtre, ouverture automatique dès que l'annonce est prête) et `cancelRewarded` (annule avant l'affichage, sans effet ensuite). Capacité `rewardedSilentLoading` ; les anciens APK gardent la fenêtre Android.
- Correction : quand aucune annonce n'était disponible, le pont Android répond « no_fill » sans erreur ; le site le traduisait en « vidéo interrompue ». Le message était faux et le verrou du Zikr n'était jamais levé dans ce cas. Les raisons natives sont maintenant traduites correctement (`nativeOutcomeReason`).

## Android 8.3.2 / SW v47.05 — Publicité récompensée préchargée

- Une publicité récompensée est gardée chargée « en attente » (`RewardedPreloader`) : elle s'affiche sans délai quand l'utilisateur la demande, et la suivante se recharge automatiquement dès que la précédente est affichée puis fermée. Le rapport AdMob montrait une latence de chargement moyenne d'environ 3,8 s et seulement 50 % des annonces trouvées effectivement affichées (l'utilisateur abandonnait avant l'affichage).
- Activé par le site seulement pour un compte sans abonnement dont le serveur propose les récompenses ; coupé (et l'annonce en attente jetée) pour un abonné ou à la déconnexion. Indépendant de ADS_PAUSED. Les anciens APK n'ont pas la capacité `rewardedPreload` : aucun effet.
- L'identifiant de vérification serveur (SSV) est posé juste avant l'affichage : aucune récompense n'est liée à une annonce préchargée. L'annonce en attente expire au bout de 50 min (AdMob : 1 h) ; après un échec de chargement, les nouvelles demandes sont espacées de 1, 2, 4… 15 min maximum.
- À prévoir dans les rapports AdMob : le « taux de diffusion » baissera (des annonces chargées ne sont pas affichées). Comparer les impressions et les revenus par utilisateur, pas ce taux seul.

## Zikr collectif — une vidéo récompensée tous les 100 grains pour continuer

- À chaque centaine récitée (100, 200…), application Android et comptes sans abonnement : le compteur est figé et une fenêtre demande de regarder une courte vidéo (1 point offert ; 10 points ouvrent une action). La vidéo ne démarre que sur « Regarder » (règle AdMob : une publicité récompensée est lancée par l'utilisateur, jamais automatiquement).
- « Plus tard » ferme la fenêtre mais le compteur reste en pause ; toucher le chapelet la rouvre. Le verrou est conservé si l'on quitte puis rouvre le groupe.
- Jamais d'enfermement par notre faute : après deux échecs de chargement (aucune annonce, erreur réseau), le verrou est levé et le comptage reprend. Une vidéo interrompue par l'utilisateur laisse le verrou ; une vidéo vue dont le crédit n'est pas encore confirmé le lève.
- Les abonnés, le site (iOS) et les restaurations de compteur (autre appareil) ne verrouillent rien. Le verrou est une règle d'interface : le serveur n'impose pas la pause.

## Android 8.3.1 / SW v47.04 — Nouvelle tentative des publicités et abonnement simplifié

- Un échec de chargement d’une publicité récompensée (aucune annonce, erreur réseau ou SDK) redemande une annonce au lieu d’abandonner : jusqu’à 3 nouvelles tentatives (1,5 s, 3 s, 5 s), chacune relançant la mise en concurrence AdMob / Unity Ads. Consentement refusé, arrière-plan, annulation et chargement dépassant 60 s ne sont pas réessayés. Aucun point sans confirmation serveur. Nécessite ce nouvel APK.
- Exports Word et PDF dans l’application : Al Qalam (Word, PDF classique, PDF de l’Ornement) et le Word des Hatims ne faisaient rien dans l’APK, la WebView ignorant les téléchargements blob: et window.print(). Le plugin AsrarNative enregistre désormais le fichier dans Téléchargements/ASRAR PRO (Android 10+) et ouvre la feuille de partage ; le PDF classique ouvre l’impression Android (« Enregistrer au format PDF »). Les APK antérieurs et le navigateur gardent l’ancien comportement. Nécessite ce nouvel APK.
- Fenêtre d’abonnement simplifiée (déjà en ligne via le site) : sous-titre redondant retiré, barre de progression des points, messages publicitaires raccourcis, cartes de paiement compactes.
- Site et PWA réservés à iOS : Android est redirigé vers Google Play, l’ordinateur voit un écran d’installation (`NEXT_PUBLIC_IOS_WEB_ONLY=0` au build pour le couper).
- Médiation AdMob : Unity Ads en enchères dans les groupes bannière, récompensé et récompensé intercalaire.

## Android 8.2.0 / SW v46.99 — Médiation AdMob et récompenses signées

- Google Mobile Ads pilote la médiation Android, avec les adaptateurs AdMob Unity/BIGO/Chartboost. Le SDK de médiation ironSource/LevelPlay est retiré de l’application principale.
- Bloc récompensé fourni par l’éditeur ; annonces Google de démonstration pour les builds debug. Consentement UMP et choix publicitaires conservés.
- Une publicité complète et un rappel Google SSV signé autorisent un crédit à usage unique. Doublons, signatures invalides, mauvais bloc, sessions périmées et anciens crédits Unity sont refusés.
- Le site reste sur les paiements manuels sans publicités. Les abonnés Android ne voient pas de publicité ; les modules du palier supérieur conservent leur condition d’accès. Les anciens APK conservent le parcours de paiement.

## SW v46.98 — Identifier les ressources indisponibles

- Les erreurs de scripts et liens indiquent le chemin du fichier sans paramètres, leur type et l’état de connexion à l’observation. Les fichiers distincts ne sont plus regroupés dans un même incident.
- Le navigateur ne donne pas le statut HTTP pour cet événement : aucun statut ou cause serveur n’est inventé.

## SW v46.97 — Diagnostics détaillés

- Contexte technique nettoyé, chronologie bornée, réseau et écran pour les incidents ; étapes auth/token/en-têtes/JSON des API et positions de leur appelant.
- Tâches Word/PDF lentes (> 1 s), erreurs interceptées et temps des dialogues séparés. Les données privées restent exclues.

## SW v46.96 — Accueil : reprise du catalogue après une coupure réseau

- Une seconde tentative, après 400 ms, pour les échecs réseau brefs et les erreurs de passerelle du catalogue. Les délais de 15 s et les refus 4xx ne sont pas répétés automatiquement.
- Reprise au retour de la connexion ou au retour au premier plan après un échec, bouton « Réessayer le chargement » et annulation des reprises lorsque la page est quittée.
- Les produits restent visibles si seules les fiches boutique sont indisponibles ; une boutique partagée n’est pas déclarée supprimée sur la base d’une lecture interrompue.
- Les diagnostics API distinguent désormais NetworkError, AbortError et SyntaxError, sans enregistrer de message libre ni de jeton.

## SW v46.95 — Al-Qalam : préparation des exports et interface réactive

- Word/PDF : extraction rapide du texte brut, préparation par étapes et calibration PDF répartie sur plusieurs tâches. Les documents dépassant deux millions de caractères sont refusés avant duplication/compression avec un message permettant de réduire le volume.
- Le temps passé dans une boîte native d’impression/enregistrement est soustrait des mesures de gel ; les vrais blocages de préparation et le temps restant du même traitement restent surveillés au-delà d’une seconde.
- Ornement et PDF vectoriel : mise en page, HarfBuzz et tracés calculés dans un Worker, annulé lorsque les paramètres changent. L’export attend la composition correspondant au cadre choisi.
- Réutilisation du calage d’un vœu dans les boucles identiques, cache vectoriel borné à six pages et aperçu limité aux pages proches de l’écran.
- Le texte de l’ornement n’est développé qu’à l’ouverture de l’outil ; au-delà d’un million de caractères, un message remplace la préparation. Le contenu du document source reste conservé.

## SW v46.94 — Lenteurs de plus d’une seconde et rapports TXT

- Seuil strictement supérieur à 1 000 ms pour les réponses API lentes et les blocages d’interface ; mesure Long Tasks sur Chrome/Android, heartbeat de repli sur les autres navigateurs.
- Regroupement des lenteurs répétées en attente avec compteur d’occurrences cumulé dans Firebase RTDB et conservation de la durée maximale.
- Panneau admin-v38 : téléchargement TXT d’un incident ou des résultats filtrés depuis le navigateur du téléphone, avec les traces et durées exactes pour correction.

## SW v46.93 — Diagnostics de bugs et lenteurs pour l’administration

- Remontée automatique des erreurs JavaScript/React, ressources indisponibles, échecs et lenteurs API, blocages visibles prolongés de l’interface.
- Diagnostics techniques nettoyés avant l’envoi et à la réception : aucun message libre, contenu de formulaire, corps HTTP, paramètre d’URL ou jeton enregistré.
- Regroupement journalier par incident/version/appareil, quotas partagés, réouverture après réapparition et conservation sur 30 jours UTC avec nettoyage quotidien.
- Les erreurs serveur existantes sont aussi consultables dans la rubrique « Bugs et lenteurs » du panneau d’administration (mise à jour du projet admin associée).

## SW v46.92 — Géomancie : raisonnement de chaque maison affiché

- Fenêtre d’une maison (M1 à M14) : nouveau bloc de calcul — « Adama (1222) occupe la maison d’Issa (1212) : la figure de M2 se trouve en M6 », puis Parole (occupant + figure de repos, avec la maison de la figure obtenue), Juge (occupant de M15) et Parole + Juge (secret final).
- « Étape 1 » devient « Parole ». Méthode inchangée et vérifiée par un test reprenant l’exemple : Adama + Issa = Idrissa (M4) ; Idrissa + Ibrahima = Youssouf (M1).
- Même méthode appliquée au Juge (M15, repos : Ousmane) et à la Sentence (M16, repos : Moussa), quelles que soient les figures qui les occupent : raisonnement, Parole et Parole + Juge s’ajoutent au verdict et à la Sentence.
- Méthodologie (bloc de calcul, formule « Juge + M1 = Sentence ») visible uniquement pour le compte propriétaire ; les autres comptes ne voient que les résultats (Parole, Secret final, Sentence) et leurs interprétations.

## SW v46.91 — Géomancie : interprétations aérées et justifiées

- Le texte d’interprétation (un seul bloc dans Firebase) est affiché une phrase par ligne, introduite par « Interprétation 1 : », « Interprétation 2 : »… : retour à la ligne à chaque point (et après « ! », « ? », « … »), sauts de ligne existants respectés ; « 3.5 » n’est pas coupé.
- Texte justifié avec césure française, interligne 1,7, « Interprétation N : » en orange ; domaine plus lisible.
- Logique de découpage testée (lib/readableText.js) ; données Firebase inchangées.

## SW v46.90 — Écriture spirituelle : onglets Fichier / Outils, sans doublons

- La section « Outils » devient « Fichier et outils », en deux onglets :
  - Fichier : Copier, Modifier, Partager, PDF, Word, nom du document, Cumuler / Vider (blocs cumulés) et Rechercher dans le texte ;
  - Outils : Ornement et taille du texte.
- La barre d’actions répétée sous le résultat est retirée ; un lien « Copier, partager ou exporter : onglet Fichier » y mène.
- Droits inchangés : copier, modifier et partager restent libres ; exports, cumul, recherche et ornement restent réservés aux abonnés.

## SW v46.89 — Apostrophes dans les titres, boutons sans étoile

- Zikr collectif : les titres (et les messages, vœux, formules libres) acceptent l’apostrophe, les guillemets et « & » — « Pour se rapprocher d’Allah » n’est plus transformé en « d Allah ». Seuls « < », « > » et « ` » restent retirés.
- Boutons « Déterminer les heures planétaires » (Planète) et « Générer le texte » (Écriture spirituelle) : icône étoile retirée.
- Étoile remplacée ailleurs : horloge (aperçu verrouillé de Planète), icône d’information (indication de la liste des zikrs), cœur (zikrs de salawat).

## SW v46.88 — Zikr collectif : liste refondue (Découvrir → Participer)

- Titre « Zikrs collectifs », phrase d’explication et, pour un compte qui n’a encore rejoint aucun zikr, une indication « Pour commencer, choisissez un zikr ci-dessous puis appuyez sur Participer ».
- Onglets Découvrir / Mes zikrs / Terminés avec compteurs.
- Une carte par ligne : icône (selon la formule), titre, texte arabe, barre de progression, total / objectif, pourcentage, participants, état (En cours, Créé par vous, À valider) et une seule action claire : Participer, Reprendre, En attente ou Complet.
- « Créer un zikr collectif » en bouton secondaire en bas de liste ; états vides explicites par onglet.
- Modération (À valider) et demandes d’adhésion conservées en tête ; données, droits et sondage inchangés.

## SW v46.87 — Zikr collectif : tous les pays pour le numéro WhatsApp

- Rejoindre un zikr : la liste des indicatifs passe de 47 pays à tous les pays et territoires (224, indicatifs UIT) ; « Pays fréquents » en tête, puis « Tous les pays (A–Z) ».
- Détection automatique du pays par la langue du navigateur pour tous les pays ; aide précisant qu’on peut aussi saisir le numéro complet avec « + ».
- Bouton « Demander à rejoindre » plus lisible : orange plein et texte foncé quand il est actif, neutre quand il est désactivé.

## SW v46.86 — Zikr collectif : discussion refondue

- En-tête compact : nom du Zikr (invocation repliable), participants et présence en ligne, loupe de recherche et menu (« Partager le zikr » y passe).
- Bulles : gris foncé reçues, vert profond envoyées (clair : blanc / vert pâle), 85 % de largeur maximum, regroupement par auteur (nom et avatar une seule fois), « queue » en tête de série.
- Pied de bulle sur une ligne : réactions en petites pastilles, heure, statut (coche envoyé, double coche lu ; le détail des lecteurs reste au toucher).
- Plus de « ⋮ » permanent : appui long ou glissement (réponse) sur mobile, clic droit ou survol à la souris, touche Entrée au clavier ; nouvelle action « Partager ».
- Recherche dans la discussion : compteur, résultat précédent/suivant, message trouvé encadré, recherche dans les messages précédents.
- Dates en filet et pastille (« Aujourd’hui », « Hier », sinon jj/mm/aaaa) ; citation de réponse compacte à barre orange ; lecteur vocal compact (lecture, onde, durée, vitesse).
- Saisie : bouton « + » (photo, appareil), champ arrondi extensible, micro remplacé par Envoyer dès la saisie.
- Vignettes d’images allégées (Cloudinary f_auto/q_auto/720 px), image complète à l’agrandissement ; styles centralisés (variables --zm-*).

## SW v46.85 — Zikr collectif : écran Participants refondu

- En-tête : une seule flèche retour, titre « Zikr collectif », partage et menu.
- Carte compacte du zikr : légende, nom, formule arabe, translittération, créateur · participants · en ligne.
- 4 indicateurs : participants, ont récité, en ligne, inactifs.
- Recherche instantanée (nom, e-mail pour le créateur), tri (total, aujourd’hui, en ligne d’abord, nom) et filtres Tous / En ligne / Actifs / Inactifs avec compteurs.
- Liste : rang (podium pour les 3 premiers, indépendant des filtres), avatar et présence, nom, total de grains, progression du jour, rythme et actions de modération selon le rôle ; votre ligne mise en évidence (« Vous »).
- « Notifier les inactifs » : les comptes déjà avertis ne sont plus relancés (pas de notification en double) ; suivi « N déjà avertis · prochaine échéance dans X j ».
- Adapté aux petits écrans (320 px : noms sur deux lignes au lieu d’être coupés).

## SW v46.84 — Soutien : sans « J’ai déjà contribué », WhatsApp pour se renseigner

- Bouton « J’ai déjà contribué » retiré partout : la fenêtre du menu s’affiche à chaque session, pour tous.
- WhatsApp sert à demander comment effectuer l’envoi : bouton « Demander comment envoyer », message prérempli « Pouvez-vous m’indiquer comment effectuer l’envoi (Wave ou PI-SPI) ? ». Le bouton d’envoi de justificatif est retiré.
- « Passer » / « Plus tard » sur toute la largeur.

## SW v46.83 — Menu : soutien présenté à chaque session

- À l’ouverture du menu (page la plus visitée), la fenêtre « Soutenir ASRAR PRO » s’affiche une fois par session ; le bouton « Passer » devient actif après un compte à rebours de 5 secondes (ni croix, ni Échap, ni clic à côté pendant l’attente).
- « J’ai déjà contribué » l’écarte pendant 30 jours ; « Passer » ne vaut que pour la session en cours.
- Quitter le menu avant son apparition l’annule (jamais par-dessus une autre page ou une autre fenêtre).

## SW v46.82 — Asrar-chat : paiement direct par Wave Business ou WhatsApp

- Lien Wave Business renseigné par le vendeur : « Payer X FCFA avec Wave » ouvre Wave directement, montant prérempli.
- Numéro Wave seulement : « Payer par Wave via WhatsApp » ouvre la discussion WhatsApp du vendeur avec la commande déjà écrite (plus de numéro à recopier).
- PI-SPI : alias à copier et bouton « Contacter le vendeur sur WhatsApp ».
- Le contact WhatsApp utilise le numéro WhatsApp du vendeur, sinon son numéro Wave.
- Le contenu reste verrouillé jusqu’à la confirmation de réception par le vendeur.

## SW v46.81 — Asrar-chat : corrections après les premiers essais

- Contenu payant : l’administration ne le voit plus déverrouillé en navigation normale (seulement en « vue modération » depuis un signalement) ; l’auteur voit un bandeau rappelant que les autres comptes n’ont que l’aperçu flouté et le prix ; prix affiché en pastille avec cadenas.
- Profil créé automatiquement depuis le compte Google (nom, photo, pseudonyme tiré de l’e-mail), modifiable dans Profil : plus d’écran d’accueil.
- Fenêtres : vraies feuilles (bas d’écran sur téléphone, centrées sur ordinateur) au lieu de pages entières ; menu d’un message, nouvelle discussion, transfert et déclaration de paiement en petit dialogue centré.
- Champ pseudonyme : double contour supprimé ; plus d’effet de soulèvement des boutons au survol.

## SW v46.80 — Asrar-chat : messagerie sociale et vente de contenus

- Nouveau module « Asrar-chat » (menu Spiritualité), navigation Discussions · Explorer · Publier · Achats · Profil, thèmes clair/sombre.
- Messagerie : discussions privées, groupes et chaînes (publics ou sur invitation), texte, vocaux, photos, vidéos, documents ; réponses, réactions, transferts, modification, suppression ; accusés de lecture, présence, « en train d’écrire », notifications push, recherche globale, partage de profil, administration des groupes, blocage et signalement.
- Publications gratuites ou payantes (article, photo, album, vidéo, audio, document, prestation) avec titre, description, aperçu, prix en FCFA, durée d’accès et conditions ; publiables directement dans une discussion ou une chaîne. Avant paiement : aperçu flouté et cadenas, bouton « Déverrouiller pour X FCFA ».
- Paiement direct au vendeur (Wave avec montant prérempli, PI-SPI, WhatsApp) : commande à référence unique, déclaration de la référence par l’acheteur, déverrouillage uniquement après confirmation du vendeur (ou de l’administration), jamais sur simple déclaration ; référence réutilisée signalée ; litiges, remboursements (accès retiré).
- Bibliothèque des achats, favoris, notes ; vitrine vendeur ; tableau des ventes et revenus (commission configurable suivie par vente).
- Fichiers dans un espace privé, servis par liens signés temporaires (15 min) ; aperçus floutés calculés dans le navigateur.
- Administration : statistiques, commission, signalements (copie du seul élément signalé), litiges, suspensions, journal d’audit.

## SW v46.79 — Visioconférence Google Meet

- Nouveau module « Visioconférence » (menu Spiritualité) : chaque utilisateur peut proposer une réunion Google Meet (titre, lien Meet, date, durée, description).
- Comme le Zikr collectif, l’administration valide chaque proposition : en attente, elle n’est visible que de son créateur ; une fois approuvée, tous les utilisateurs sont notifiés et la voient dans la liste.
- Refus par l’administration : la proposition est supprimée et son créateur averti. Une modification par le créateur repasse en validation.
- Seuls les liens meet.google.com sont acceptés ; au plus 3 visioconférences programmées par compte ; les réunions terminées disparaissent de la liste.
- Badges « Bientôt » et « En cours », bouton « Rejoindre sur Google Meet » (application Meet ou navigateur).

## SW v46.78 — Durcissement de sécurité (audit complet)

- Tâches planifiées : le secret n’est plus accepté dans l’URL (`?secret=`), seulement dans l’en-tête `Authorization: Bearer`, pour qu’il ne finisse jamais dans les journaux.
- Contact WhatsApp : l’ancien lien `/api/wa?product=` ne redirige plus vers le numéro du vendeur (fin de l’aspiration des numéros) ; le contact boutique passe par une commande.
- Likes et commentaires : seules les catégories de l’application sont acceptées (plus d’écriture dans des nœuds arbitraires).
- Discussion Zikr : les pièces jointes doivent venir du compte Cloudinary d’ASRAR PRO.
- Boutique : limite de requêtes par vendeur et au plus une annonce « nouveau produit » à tous toutes les 30 minutes (anti-spam de notifications).
- Limites de requêtes sur la lecture des contenus, catalogues, thèmes, accès et avis de la Bibliothèque.
- Administration : un jeton révoqué (compte désactivé, déconnexion forcée) est refusé immédiatement.
- Android 8.0.6 : sauvegarde automatique désactivée et session WebView exclue des sauvegardes et transferts (empêche la copie de la session sur un autre appareil).
- Dépendance fast-xml-parser mise à jour (alerte de sécurité).

## SW v46.77 — Fenêtre « Soutenir ASRAR PRO » (contribution volontaire)

- Après une action réussie (texte généré, Sourate seule, export Word ou PDF dans Écriture spirituelle ; écu de Géomancie ; résultats de Combinaisons ; calcul des Rouwhanes ; export Word des Hatims ; objectif du chapelet atteint), une fenêtre propose de soutenir l’application : Wave (montant libre), PI-SPI (alias à copier), WhatsApp.
- Au plus une fois par jour, pour tous les comptes ; « Plus tard » : pas avant 3 jours ; « J’ai déjà contribué » : pas avant 30 jours. Jamais pendant une action, ni par-dessus une autre fenêtre.
- Entrée « Soutenir l’application » toujours disponible dans le menu profil et dans Mon compte.
- Test zikr-warning adapté à la règle « retrait seulement à 0 grain ».

## SW v46.76 — Android : bouton retour direct vers le menu (APK 8.0.5)

- Le bouton retour d’Android ne repasse plus par toutes les pages déjà visitées : il ferme d’abord la fenêtre ou la fiche ouverte, puis ramène directement au menu depuis n’importe quel module (même une sous-page, ex. carré 7 × 7), puis du menu au Marché ; sur le Marché, double appui pour quitter.
- Nécessite l’application Android 8.0.5 (MainActivity demande la décision à la page). Les versions précédentes gardent l’ancien retour.

## SW v46.75 — Icônes SVG à la place des emojis dans toute l’application

- Toutes les icônes emoji de l’interface sont remplacées par des icônes SVG (même famille, couleur du thème) : boutons Retour et Fermer, étoiles d’avis, statistiques et actions de la boutique, Bibliothèque, Combinaisons, chapelet (réglages, objectif, séries, série de jours, badge), Zikr (privé, rappel, vœux), Marché (boutique vérifiée, lieu, image indisponible), installation et abonnement, mise à jour requise, publicités, page d’erreur, Rouwhanes, Géomancie, export Word des Hatims.
- Symboles des sept planètes (Planète, Date du jour) dessinés en SVG (`components/PlanetGlyph.js`) au lieu des caractères ♄ ♃ ♂ ☉ ♀ ☿ ☽, souvent affichés en emoji couleur sur Android.
- Messages éphémères (toasts) : icône SVG selon le type (succès, erreur, info) au lieu de « ✅ » / « ❌ » dans le texte.
- Indicatif téléphonique du Zikr : code pays (« SN +221 ») au lieu du drapeau emoji.
- Marqueurs CSS (chevrons, main) et page d’aperçu des liens partagés : SVG.
- Titres des notifications sans emoji (le centre de notifications affiche déjà une icône par type).
- Conservés volontairement : messages WhatsApp pré-remplis et textes de partage (texte envoyé à d’autres applications), réactions et emojis saisis dans la discussion des Zikr (contenu des messages), notifications locales des alarmes planétaires (texte système).

## SW v46.74 — Écriture spirituelle : nouvelle interface

- En-tête compact (retour, titre, menu ⋮ : changer de mode, outils, réinitialiser) et une seule surface de réglages, nettement moins haute.
- Mode d’écriture en pastille avec un bouton « Changer » discret.
- Sourate : sélecteur compact affichant le nom et le nombre de versets ; « Sans voyelles / Avec voyelles » en contrôle segmenté.
- Champ arabe RTL qui s’agrandit avec le texte (jusqu’à 220 px, puis défile).
- Répétitions : compteur − / + avec saisie numérique, validation (1 à 30 000) et accord singulier/pluriel ; l’aide indique l’effet (« insérée 3 fois entre chaque verset (7 versets) »).
- Un seul bouton principal « Générer le texte » (répétition ou intercalation selon le mode) ; « Sourate seule » reste en action secondaire.
- Outils (Documents, Recherche, Ornement, taille du texte) repliés dans la même surface, en puces.
- Résultat juste sous les réglages, avec Copier, Modifier, Partager, PDF et DOCX ; les exports utilisent un nom par défaut si aucun n’est saisi.
- Plus aucun emoji : blocs cumulés (monter, descendre, modifier, supprimer, enregistrer, annuler, Rasm), fenêtres d’export, messages de l’ornement et avertissement d’aperçu utilisent de vraies icônes SVG.

## SW v46.73 — Hatims : triangle et liste des carrés

- Liste des carrés : quand le nombre de cartes est impair, la dernière (11 × 11) occupe toute la largeur au lieu de laisser un vide à côté, avec sa miniature et son texte centrés.
- Les traits du Hatim triangulaire (carré 3 × 3, méthode « Triangulaire ») s’arrêtent au bord de chaque cercle au lieu de le traverser jusqu’au nombre ; le fond des cercles est désormais opaque.

## SW v46.72 — Hatims : carrés ajustés à la largeur, pourtour orange

- Les carrés (3 × 3 à 11 × 11) tiennent toujours dans la largeur de l’écran, sans défilement : chaque case vaut 1/N de la largeur (7 × 7 → 14,29 % par case). La taille des chiffres s’adapte à la case ; le curseur A⁻/A⁺ l’agrandit jusqu’à la place disponible.
- Les cases du pourtour sont orange (couleur du thème), avec un texte foncé en thème sombre et blanc en thème clair.

## SW v46.71 — Menu : « Continuer » limité au dernier module ouvert

- La section Continuer n’affiche plus qu’une carte : le dernier module ouvert, même s’il est aussi en favori.

## SW v46.70 — Menu : nouvelle présentation

- En-tête : bouton retour intégré à la barre (plus de bouton « ← Retour » sur sa propre ligne), logo sur fond blanc, séparateurs fins autour du titre et de la cloche, avatar cerclé d’orange.
- Titres de section (Continuer, Favoris, Explorer) précédés d’une barre orange.
- Continuer : ligne pleine largeur avec flèche, fond légèrement orangé.
- Favoris et pages de famille : pastille d’icône plus grande, séparateur vertical entre l’icône et le texte, étoile et cadenas plus visibles.
- Explorer : modules séparés par « • », badge « Accès premium » avec couronne, compteur de modules retiré.

## SW v46.69 — Notifications WhatsApp : boutiques, Zikr, alarmes planétaires, date du jour, Bibliothèque

- Boutiques : le propriétaire est prévenu quand un produit ou la boutique est aimé (une fois par personne), commenté ou noté — centre de notifications, push et WhatsApp.
- Zikr collectif : les messages de la discussion partent aussi sur WhatsApp pour les membres qui l’ont activé.
- Heure planétaire : l’alarme cochée (cloche) est aussi envoyée sur WhatsApp à son heure, sur le web comme sur Android (alarme Android déclarée au serveur avec la position, la sonnerie reste locale).
- Date du jour : le 1er et le 16 de chaque mois, grégorien ou hégirien, notification à tous les utilisateurs (WhatsApp compris), dès 7 h.
- Bibliothèque : l’administration est prévenue quand un livre ou un manuscrit est aimé ou commenté.
- Options par notification (`inApp`, `push`, `whatsappBroadcast`) dans la file de notifications.

## SW v46.68 — Notifications WhatsApp par le compte officiel ASRAR PRO

- Nouveau canal de notification : le compte WhatsApp Business d’ASRAR PRO (API WhatsApp Cloud de Meta) envoie les notifications à qui l’a demandé, comme un service client. Activation dans Mon compte → Mes préférences → Notifications WhatsApp, avec le numéro au format international.
- Seules les notifications ciblées partent sur WhatsApp : demandes de produit et réponses, messages des Zikr, accès activé… Les annonces envoyées à tous restent dans l’application et en push, pour maîtriser le coût facturé par Meta.
- Un seul modèle de message approuvé (`asrar_notification`), bouton lien facultatif. Une panne temporaire de Meta est réessayée, un numéro refusé est abandonné pour ce message.
- Le réglage n’apparaît qu’une fois `WHATSAPP_CLOUD_TOKEN` et `WHATSAPP_PHONE_NUMBER_ID` définis. Mise en place : `NOTIFICATIONS_WHATSAPP.md`.
- Correctif : enregistrer les préférences de notification n’efface plus les autres réglages du compte.
- Politique de confidentialité : mention de Meta / WhatsApp Business.

## SW v46.67 — Marché : demander un produit dans une boutique

- Chaque boutique du Marché propose « Demander un produit » : le client décrit le produit qu’il cherche (500 caractères au plus, 5 demandes en attente par boutique).
- Seul le propriétaire de la boutique voit les demandes reçues, avec le nom et l’e-mail du client. Il peut répondre (ou modifier sa réponse) et supprimer chaque demande. Le client ne voit que ses propres demandes et la réponse de la boutique ; il peut retirer sa demande.
- Notifications ciblées : le propriétaire est prévenu d’une nouvelle demande, le client de la réponse (ouverture directe de la boutique).
- Nouvelle route `/api/product-requests` (actions `list`, `create`, `reply`, `delete`). Données dans `product_requests/{boutique}/{id}`, lues et écrites uniquement par le serveur ; index `uid` et `at` ajoutés aux règles RTDB.

## SW v46.66 — Zikr collectif : retour à la ligne, vocaux de 15 min, menus compacts, retrait seulement à 0 grain

- Discussion : sur téléphone, la touche Entrée fait un retour à la ligne et l’envoi passe par le bouton ➤. Sur ordinateur, Entrée envoie et Maj+Entrée revient à la ligne.
- Vocaux jusqu’à 15 minutes (au lieu de 2), enregistrés à 32 kbit/s : environ 3,6 Mo pour 15 min. À 15 min, le vocal s’arrête et s’envoie normalement.
- Menus et fenêtres de la discussion ajustés à leur contenu : feuille compacte en bas d’écran sur mobile, fenêtre centrée sur ordinateur (ils occupaient tout l’écran). Réactions sur une ligne.
- Avertissements : à l’échéance des 7 jours, seul un membre qui n’a récité aucun grain est retiré. Un membre qui a déjà participé reste dans le groupe et son avertissement est levé.

## SW v46.65 — Zikr collectif : barre de saisie de la discussion affinée

- Un seul contour de focus, arrondi, sur la pilule de saisie : le rectangle orange qui s’ajoutait à l’intérieur (contour global des champs) a disparu.
- Barre détachée de la conversation par un filet, boutons image, emoji, micro et envoi alignés en bas quand le message s’étend sur plusieurs lignes.
- Compteur discret des caractères restants à l’approche de la limite de 500 (en rouge une fois atteinte).

## SW v46.64 — Journal d’activité complet envoyé à l’administration

- Chaque utilisateur connecté envoie automatiquement, à l’ouverture de l’application, son e-mail, son pays (adresse IP), l’heure et son appareil (`user_sessions/{uid}`, `activity_feed`) — plus de case « Autoriser la mesure des visites ».
- Nouvelle composante `components/ActivityTracker.js` : chaque page ouverte et chaque bouton, lien ou onglet touché est envoyé par lots à `/api/track` (type `actions`, 30 au plus, toutes les 10 s et à la mise en arrière-plan). Le contenu des champs saisis n’est jamais envoyé.
- Page Compte et politique de confidentialité mises à jour.

## SW v46.63 — Statistiques d’administration : mesure d’audience anonyme pour tous

- Le panneau d’administration affichait 0 visite et aucun pays : la mesure détaillée (« Autoriser la mesure des visites ») est décochée par défaut, et presque personne ne l’active. `/api/track` tient désormais, pour **tous** les comptes, des compteurs anonymes et agrégés : `analytics/daily/{jour}` (visites, visiteurs uniques du jour, type d’appareil, pays) et `analytics/geo/{AAAA-MM}/{pays}` (utilisateurs distincts du mois). Ni identifiant, ni e-mail, ni page. Le journal détaillé par compte reste réservé aux comptes qui l’acceptent.
- Politique de confidentialité et page Compte : mention de ces compteurs anonymes.

## SW v46.62 — WhatsApp : ouverture directe (application et site Android), emojis intacts

- Messages WhatsApp : le lien passe désormais par `api.whatsapp.com/send` au lieu de `wa.me`, dont la redirection remplaçait les emojis (🌙, 📦, 🏪, 💰, 🔖) par « � ». Partout : site, ordinateur, iPhone, application.
- Site ouvert dans Chrome sur Android (y compris l’application web installée) : WhatsApp s’ouvre directement (lien `intent://`), sans nouvel onglet ni page « Ouvrir l’application » ; si WhatsApp n’est pas installé, la page web de WhatsApp s’ouvre à la place. Ordinateur et iPhone : nouvel onglet, comme avant.

- Application Android : le repli automatique vers la page web de WhatsApp (wa.me) est supprimé. L’application ne met pas la page en pause quand WhatsApp s’ouvre : le repli se déclenchait donc pendant que WhatsApp était ouvert, et l’on retrouvait la page « Ouvrir l’application / Télécharger » au retour.
- Si WhatsApp ne semble pas s’être ouvert après 2,5 s, un bandeau « WhatsApp ne s’est pas ouvert ? » propose « Ouvrir dans le navigateur » (aussi au-dessus d’une fiche produit ouverte) ; rien ne s’ouvre sans action.

## SW v46.61 — WhatsApp direct dans l’application, pages retirées, Zikr simplifié, Géomancie

### WhatsApp s’ouvre directement dans l’application

- Application Android : les contacts WhatsApp (demande au Marché, assistance abonnement, paiements, boutique, Zikr) ouvrent directement la discussion préremplie dans WhatsApp (`whatsapp://send`), sans passer par la page web « Ouvrir l’application / Télécharger » de WhatsApp. Les emojis du message ne sont plus abîmés.
- Si WhatsApp n’est pas installé, repli automatique sur le lien wa.me après 2,5 s. Site web : inchangé.

### Pages retirées

- Tafsir al-Ahlam et le générateur de talisman Wafq sont supprimés (ils n’étaient plus dans le menu). Anciens liens : `/tafsir` → Outils, `/wafq` → Hatims (`/wafq/carre`, inchangé).

### Zikr

- Panneau « Gestion du groupe » supprimé : « Modifier le zikr » (fenêtre) et « Supprimer le zikr » (créateur seul dans le groupe) sont dans le menu ⋮ du créateur.
- Le menu ⋮ d’un participant s’ouvre vers le haut quand il passerait sous la barre de navigation (dernières lignes de la liste) : « Exclure du groupe » reste visible.

### Géomancie

- Figure de Repérage = M1 + M3 + M5 + M16 (L’Âme, L’Entourage, Les Projets, La Sentence Finale), au lieu de M2 + M4 + M7 + M8.
- « Le vœu » retiré pour l’instant (écran, PDF et texte de partage).

## SW v46.60 — Style épuré clair/sombre, boutique à 5 000 FCFA et partage, site Android

### Nouveau style épuré, thèmes clair et sombre

- Palette commune refaite pour les deux thèmes : fond neutre uni (gris très foncé / gris très clair), cartes pleines et nettes, ombres discrètes, un seul accent orange (contrastes AA, texte foncé sur l’orange en sombre, blanc en clair).
- Fond animé (nébuleuse, étoiles) et halos retirés.
- Marché, Al-Qalam, Combinaisons, Géomancie, Rouwhanes, menu, fenêtres d’abonnement et de paiement : couleurs violettes/bleues codées en dur remplacées par la palette commune ; le panneau de paiement suit désormais le thème (sombre en sombre, blanc en clair).
- La bascule clair/sombre reste dans le menu latéral.

### Pages adaptées à toutes les largeurs d’écran

- Planète débordait sur les petits écrans (320–360 px) : l’étiquette de nature passe désormais sous la planète quand la place manque.
- La page des combinaisons (99 Noms) se réduisait à la largeur de son contenu et laissait de grandes marges vides : elle occupe désormais toute la largeur de l’écran. Un test vérifie que chaque vue prend toute la largeur d’un téléphone.

### Planète : heure en cours réservée aux abonnés

- Sans abonnement, la carte « Heure planétaire actuelle » est floutée : seul un gabarit fictif est affiché (planète, horaires, nature, temps restant et heure suivante ne sont jamais envoyés à l’écran), avec « Débloquer avec l’abonnement ».
- L’activation des alertes de changement d’heure dans l’application Android demande aussi l’abonnement. Horloge, période jour/nuit, régent du jour, lever et coucher restent visibles.

### Partage des boutiques sur les réseaux sociaux

- « Partager ma boutique » dans Ma Boutique et « Partager cette boutique » sur la page d'une boutique du Marché : feuille de partage du téléphone (WhatsApp, Facebook, TikTok…) ou copie du lien.
- Lien `/s?k=shop&i=<vendorKey>` : aperçu avec le nom et le logo de la boutique, puis ouverture du Marché directement sur la boutique (`/?shop=`). Le code de parrainage de celui qui partage est ajouté au lien.

### Boutique à 5 000 FCFA par mois

- « Ma Boutique » : une seule formule, 5 000 FCFA par mois (fin des formules 1 mois à 10 000 et 3 mois à 25 000 FCFA).
- Mêmes moyens de paiement que l’abonnement : Wave (lien marchand à 5 000 FCFA), PI-SPI (copie de l’alias) ou WhatsApp, puis justificatif sur WhatsApp. Activation manuelle de la boutique après vérification, comme avant.

### Site accessible sur Android

- Le verrou qui redirigeait les visiteurs Android du site vers Google Play (fenêtre « Ouvrir l’application / Installer ») est supprimé : le site s’utilise normalement dans le navigateur Android, comme sur iPhone et ordinateur. L’application reste disponible. La variable `NEXT_PUBLIC_ANDROID_APP_REDIRECT` n’est plus utilisée.

## SW v46.59 — Paiement PI-SPI avec activation manuelle

- PI-SPI proposé à côté de Wave et WhatsApp dans le dialogue d’abonnement et Mon compte.
- Alias de réception fourni par l’éditeur, copie avec repli Android, montant de la formule et instructions de paiement depuis une application compatible.
- Justificatif transmis par WhatsApp avec la formule et le compte ASRAR ; activation après vérification manuelle du paiement reçu.

## SW v46.58 — Panneau de paiement mobile

- Dialogue présenté en panneau blanc au bas de l’écran mobile, avec cartes Wave/WhatsApp sélectionnables et bouton Continuer.
- Choisir un moyen ne lance aucun paiement : seule la confirmation ouvre Wave ou WhatsApp. Durées, tarifs et vérification du paiement conservés.
- Pause des publicités et accès des abonnés inchangés.

## SW v46.57 — Pause des publicités, accès par abonnement

- Publicités, préchargements, bannières et liens sponsorisés en pause sur le site et dans l’application. Intégration conservée pour réactivation après confirmation des régies.
- Actions protégées proposées via le dialogue simple Wave/WhatsApp ; accès activé après vérification du paiement.
- Vérification serveur maintenue : pas de contenu réservé ni de passe publicitaire pendant la pause ; les abonnés actifs gardent tous leurs modules.

## Publication app-ads.txt — Chartboost

- Ajout des 621 déclarations Chartboost manquantes à partir des 766 lignes fournies par l’éditeur ; 145 étaient déjà présentes.
- Publisher ID `6aee950ef78154dc70ef45e7` déclaré en DIRECT ; conservation de toutes les lignes Google et BIGO, soit 1 294 déclarations uniques au total.
- Mise à jour du fichier public sans nouvel envoi Android ; un nouveau scan Chartboost reste à effectuer après déploiement.

## Android 8.0.4 — Préparation Chartboost

- Adaptateur Chartboost 5.12.0 / SDK 9.14.1 dans l’application et le diagnostic LevelPlay ; dépôt Maven officiel limité aux dépendances Chartboost.
- AGP 8.13.2 pour la compatibilité R8 avec Kotlin 2.3 ; signal non destiné aux enfants transmis à Chartboost avant initialisation, selon la politique du service.
- Nouvelle version native à publier pour activer cette intégration sur les appareils ; validation et première requête Chartboost sur téléphone à effectuer.
- Déclarations `app-ads.txt` Chartboost encore attendues du compte éditeur ; aucune ligne ni aucun identifiant inventé.

## SW v46.56 — Somme du milieu de l’étoile à quinze cases

- Les cinq cases du milieu donnent désormais la même constante que chacune des cinq lignes, avec quinze entiers positifs différents.
- Nouvelles combinaisons couvrant toutes les constantes entières à partir de 38, paires comme impaires ; six sommes vérifiées.
- Tour du milieu identifié dans la copie, les vérifications et les exports PNG/SVG. Pour 158 : 29 + 32 + 33 + 34 + 30 = 158.

## SW v46.55 — Étoile à 15 cases, constantes paires et impaires

- Modèle à 15 cases proposé par défaut dans l’étoile à cinq branches : cinq entiers par ligne, tous positifs et différents, pour toute constante entière à partir de 38.
- Une case supplémentaire sur chaque ligne, distinguée en violet dans les exports ; exemple 903 conforme à l’aperçu validé.
- Modèle original à dix cases conservé dans le choix du modèle, avec ses constantes paires. Chiffres orientaux, copie, exports PNG/SVG et contrôle d’accès conservés.
- Les actualisations de la discussion Zikr n’effacent plus les avertissements d’envoi de vocaux ; correction d’une course révélée par les contrôles automatiques.

## SW v46.54 — Hatim étoile à cinq branches

- Nouveau choix « Étoile 5 branches » dans les hatims 5×5, avec dix nombres et cinq alignements de même somme.
- Disposition du modèle reproduite pour la constante 24 ; constantes paires à partir de 24, chiffres latins ou orientaux, copie et exports PNG/SVG.
- Contrôle d’accès existant conservé et méthodes Base / Askandria toujours disponibles.

## SW v46.53 — Politique de confidentialité publique

- Page publique `/confidentialite.html`, accessible sans connexion ni redirection Android.
- Coordonnées actualisées : asrarlilahi66@gmail.com, +221 77 350 05 95 et www.asrarpro.com.
- Description des données du compte, contenus, localisation, publicités, prestataires et demandes de suppression ; liens depuis la connexion et Mon compte.

## Android 8.0.3 / SW v46.52 — Préchargement des publicités

- Préparation d’une annonce pour les comptes gratuits avant le clic et de la suivante pendant la vidéo en cours.
- Bouton « Regarder » disponible lorsqu’une annonce est prête ; chargement indiqué dans le dialogue.
- Respect du consentement publicitaire, retrait des annonces préparées après changement de confidentialité ou déconnexion.
- Validation conservée : affichage, récompense et fermeture de la même publicité sont requis pour débloquer une action.
- Compatibilité du site avec les anciens APK et maintien du dialogue simple Wave / WhatsApp.

## Android 8.0.2 / SW v46.48 — Médiation LevelPlay, publicités et abonnements

- Préparation locale de LevelPlay : adaptateurs Unity Ads, Google et BIGO ; consentement UMP ; visionnage récompensé confirmé avant déblocage. Identifiants réels renseignés et médiation activée dans la configuration locale ; diffusion sur appareil à valider.

- Les liens directs vers une recette attendent la vérification initiale de l’abonnement, sans bloquer un abonné au démarrage.

- Publicité nécessaire avant chaque action contrôlée : aucune continuation sur absence, erreur ou vidéo interrompue. Contrôle de visibilité du bloc web, attente ou abonnement ; messages WhatsApp aérés et références courtes.

- Retrait du SDK et du plugin Google Play Billing, ainsi que des achats individuels dans l’interface. Les anciennes demandes publiques de paiement répondent 410. Historique et remboursements conservés côté serveur.
- Application toujours gratuite avec publicités. Abonnements sans publicités de 3 mois (15 000 FCFA), 6 mois (25 000 FCFA) et 1 an (45 000 FCFA), par WhatsApp ou liens marchands Wave.
- Choix et renouvellement des formules dans Mon compte ; ouverture externe de Wave sur Android et confirmation WhatsApp personnalisée. Activation manuelle après vérification du paiement, sans déblocage au simple clic.

## Android 8.0.1 / SW v46.47 — WhatsApp dans l'application Android

- Application : version 8.0.1 (publication Google Play avec les pubs Unity plein écran de la 8.0.0, jamais publiée seule).

- L'application Android (WebView) ne pouvait pas ouvrir de nouvelle fenêtre : les demandes WhatsApp (Marché, commandes, abonnement, assistance) ne partaient pas. Dans l'application, le lien est maintenant confié à Android (navigation principale vers wa.me, que Capacitor ouvre dans WhatsApp) ; les liens `/api/wa` sont d'abord résolus avec `format=json`. Sur le site, rien ne change (nouvel onglet).

## SW v46.46 — Pubs Adsterra dans l'application Android

- L'application Android (qui charge le site) affiche désormais les bannières Adsterra et le Native Banner aux comptes sans abonnement, sans nouvelle version de l'application. Formats exclus dans l'application, pour respecter les règles Google Play : Social Bar (imite une notification), Popunder et onglet Smartlink (ouvrent le navigateur), offre « Retirer les publicités » par WhatsApp. Coupable sans code : `NEXT_PUBLIC_ADSTERRA_IN_APP=0`.

## SW v46.45 — Relevé des appareils

- À chaque visite (comptes ayant activé les statistiques), la catégorie d'appareil — application Android, site sur Android, iPhone / iPad, ordinateur — est ajoutée à `analytics/visits/{jour}/{uid}/platform` (`lib/platform.js`, `pages/api/track.js`). Jamais le user-agent lui-même. Lue par l'administration (Statistiques → Appareils).

## Android 8.0.0 / SW v46.44 — Retour de l'application Android

- Site ouvert sur Android : redirection vers la page Google Play de l'application (une fois par visite ; « Ouvrir » si elle est installée, sinon « Installer »), puis fenêtre « Ouvrir l'application / Installer depuis Google Play » au retour, avec une sortie de 7 jours pour qui ne peut pas installer. iPhone, ordinateur, robots et l'application elle-même : aucun changement. Désactivable : `NEXT_PUBLIC_ANDROID_APP_REDIRECT=0`.
- Le message « ASRAR PRO continue sur le web » de l'application est supprimé.
- Application : lien d'ouverture `asrarpro://open` depuis le site ; publicité plein écran Unity (`Interstitial_Android`) aux actions des comptes sans abonnement, au plus une fois toutes les 3 minutes et jamais dans la première minute ; version 8.0.0.

## SW v46.43 — Bannières réactivées

- Bannières Adsterra (bas des pages, colonnes latérales, fenêtre de 5 s) et Native Banner réactivés à la demande du propriétaire ; seules les pubs adultes restent bloquées chez Adsterra. Coupables sans code : `NEXT_PUBLIC_ADSTERRA_BANNERS=0`, `NEXT_PUBLIC_ADSTERRA_NATIVE_SRC=` (vide).

## SW v46.42 — Relevé des blocages de la politique de sécurité

- La politique de sécurité (CSP, `lib/csp.js`) signale désormais chaque blocage (`report-uri /api/csp-report`) sans rien débloquer. `pages/api/csp-report.js` agrège par jour, type et domaine dans `analytics/csp/{jour}` (aucune URL complète, aucune donnée personnelle), avec limite de débit et plafond quotidien.
- But : savoir quels domaines des régies publicitaires (Social Bar, mesures d'affichage des bannières…) sont bloqués chez les vrais visiteurs, avant d'assouplir la politique en connaissance de cause.

## SW v46.41 — Bannières coupées

- Bannières Adsterra (bas des pages, colonnes latérales, fenêtre de 5 s) et Native Banner coupés : ils affichaient des annonces de casino et de paris et n'étaient presque pas comptés par Adsterra. Restent le Smartlink (pub au clic et lien « Sponsorisé ») et le Social Bar.
- La fenêtre de 5 s affiche un message de remerciement à la place de la bannière.
- Réactivables : `NEXT_PUBLIC_ADSTERRA_BANNERS=1` et `NEXT_PUBLIC_ADSTERRA_NATIVE_SRC=<url>`.

## SW v46.40 — Mesure des pubs sautées

- La fenêtre de compte à rebours relève si l'onglet de pub est fermé aussitôt (< 2 s), avant la fin des 5 s, ou laissé ouvert. Compteurs agrégés envoyés au plus toutes les 10 min (`/api/track`, type `ad_stats`), seulement si le compte a activé les statistiques, stockés dans `analytics/ads/{jour}` et renvoyés par les stats admin (`ads.today/week/month`).

## SW v46.39 — Compte à rebours de 5 s après chaque pub

- Après la pub au clic, une fenêtre affiche une bannière Adsterra 300x250 et « Votre résultat arrive dans N s » ; le bouton « Continuer » n'apparaît qu'au bout de 5 s (temps passé sur l'onglet de pub compris). Fermer l'onglet de pub tout de suite ne fait donc gagner aucun temps.
- Bannières Adsterra regroupées dans `components/AdsterraBanner.js`.

## SW v46.38 — Pub obligatoire à chaque action

- Chaque action (ouvrir un secret, Calculer, Générer…) ouvre une pub dans un nouvel onglet pour les visiteurs sans abonnement valide ; si le navigateur bloque l'onglet, l'action ne s'exécute pas et une fenêtre explique comment autoriser les pop-ups (ou retirer les pubs).
- Bibliothèque : la pub s'ouvre au clic, puis « Ouvrir le document » (un navigateur n'autorise qu'un onglet par clic).
- Plus d'intervalle d'une minute entre deux pubs (`NEXT_PUBLIC_ACTION_AD_INTERVAL_SECONDS` supprimée).

## SW v46.37 — Pub au clic sur les boutons d'action

- Ouvrir un secret, un document, Calculer, Générer… ouvre une pub Adsterra (Smartlink) dans un nouvel onglet pour les visiteurs sans abonnement valide, sur le web uniquement, au plus une fois par minute (`NEXT_PUBLIC_ACTION_AD_INTERVAL_SECONDS`).
- Le Popunder Adsterra « global » (n'importe quel clic) est désactivé par défaut pour éviter deux onglets au même clic (réactivable via `NEXT_PUBLIC_ADSTERRA_POPUNDER_SRC`).

## SW v46.36 — Fin de l'application Android

- Dans l'APK uniquement : fenêtre « ASRAR PRO continue sur le web » invitant à installer la version web (PWA). Aucun nouvel APK requis (l'APK charge le site en direct). « Plus tard » la reporte au lendemain.

## SW v46.35 — Application gratuite avec publicités

- Tous les modules (y compris premium) sont gratuits pour tous (`FREE_FOR_ALL`).
- Les publicités s'affichent à tout visiteur sans abonnement valide, y compris non connecté ; un abonnement valide les retire.
- Bouton « Retirer les publicités » sous les bannières : ouvre les formules, demande validée sur WhatsApp.
- « Mon compte » affiche le vrai statut d'abonnement ; badge « Accès premium » et cadenas masqués dans le menu.

## SW v46.34 — Smartlink Adsterra

- Lien « Sponsorisé » (Smartlink Adsterra) sur la page 404 et sous les résultats de Combinaisons, Wafq, Géomancie, Planète et Hijri. Mêmes règles que les autres pubs : site web uniquement, jamais pour un abonné.

## SW v46.33 — Publicités Adsterra

- Publicités Adsterra sur le site web uniquement (jamais dans l'APK ni pour les abonnés) : Social Bar, Popunder, Native Banner, bandeaux 320x50 / 468x60 / 728x90 selon la largeur d'écran, pavé 300x250 et colonnes 160x300 / 160x600 sur grand écran. Pubs adultes désactivées.
- CSP élargie aux domaines Adsterra (bicea.org, afders.org).

## 7.9.4 Android / SW v46.30

- Réveil natif pour les heures planétaires sélectionnées : programmation locale exacte, sonnerie en boucle sur le volume des alarmes et arrêt depuis la notification.
- Restauration après redémarrage, annulation durable, protection contre les déclenchements en double ou périmés ; arrêt de sécurité à dix minutes.
- Sons ASRAR et doux embarqués ; autorisations Android et mise à jour des anciens APK expliquées dans l’interface.
- Version Android 7.9.4 et code de livraison augmenté.

# CHANGELOG

## 2026-10-28 — Suivi des participants au Zikr collectif

- Messages WhatsApp personnalisables avec méthode et progression, avertissement
  enregistré dans l’application et badge privé pour les modérateurs.
- Retrait du groupe après sept jours sans récitation suivant l’avertissement,
  via le cron des rappels ; compte ASRAR et total récité conservés.
- Reprise d’activité annulant l’avertissement et retrait idempotent avec reprise
  après panne ; file indexée sans scan global des membres. SW `v46.29`.

## 2026-10-28 — Inscriptions arabes de l’étoile

- Remplacement des quatre petites étoiles par جبريل, ميكائيل, اسرافيل et
  عزرائيل aux positions demandées ; محمد au milieu de chaque côté.
- Ajustement des textes aux espaces disponibles, dans la vue et les exports
  PNG/SVG sur fond blanc. SW `v46.28`.

## 2026-10-28 — Hatims compacts et export PNG

- Étoile vide au démarrage et champ « Entrer le nombre », sans constante préremplie.
- Retrait des explications des vues Hatims, outils compacts et vérifications repliées.
- Export PNG blanc haute résolution en plus du SVG ; chiffres mesurés et ajustés
  dans les régions du diagramme, sans agrandir la page. SW `v46.27`.

## 2026-10-28 — Constante libre pour les sept alignements

- Retrait du modèle à six alignements et du choix de configuration.
- Saisie instantanée de toute constante entière S ≥ 57, avec 18 entiers
  positifs distincts et sept sommes exactes ; six bases vérifiées, sans
  solveur ni dépendance supplémentaire. SW `v46.26`.

## 2026-10-28 — Étoile à sept alignements

- Configuration S = 57 : valeurs 1 à 18 sans répétition et sept alignements
  de six cases vérifiés automatiquement, positions du schéma conservées.
- Sélection entre les deux modèles, contrôle partagé indépendant du rendu,
  copie et export adaptés au nombre d’alignements. SW `v46.25`.

## 2026-10-28 — Étoile magique à 18 cases

- Choix Étoile dans le Hatim 6 × 6 : génération instantanée selon la constante
  S, à partir de 38, avec vérification des six alignements et des 18 valeurs.
- Diagramme SVG responsive, copie numérotée et export SVG autonome ; saisies
  hors plage refusées, accès premium conservé. SW `v46.24`.

## 2026-10-28 — Choix des méthodes Hatims

- Sélecteurs compacts en deux colonnes pour les tailles 3, 5 et 8 :
  libellés courts, méthode active visible et aide contextuelle.
- Choix accessibles au clavier avec boutons radio natifs ; explications
  détaillées dépliables et espacement des champs resserré. SW `v46.23`.

## 2026-10-28 — Copie des recettes

- Retrait du téléchargement PDF dans Secrets mystiques.
- Copie numérotée réservée au compte vérifié prozizou298@gmail.com, avec
  reprise manuelle si le presse-papiers est indisponible. SW `v46.22`.

## 2026-10-28 — Présentation de la bibliothèque

- Titres des cartes masqués visuellement selon le choix de présentation ;
  libellés accessibles et actions conservés. SW `v46.21`.

## 2026-10-28 — Simplification de Combinaisons

- Retrait du Calculateur Abjad et du tableau des 99 noms de la page.
- Recherche, résultats et détails de combinaison conservés. SW `v46.20`.

## 2026-10-28 — Thème de Planète

- Planète suit le thème de l’application : fond, cartes, fenêtres, boutons
  et états favorables/défavorables adaptés au clair et au sombre. SW `v46.19`.

## 2026-10-28 — Retrait de modules

- Retrait des écrans Thalsams, Abajad et Formation/visioconférence.
- Anciens liens redirigés vers les catégories du menu ; retrait du catalogue
  et des mentions de visioconférence dans le compte.
- Accès aux sessions désactivé, sans débit des crédits historiques. SW `v46.18`.

## 2026-10-28 — Catalogue Hatims compact

- Grille responsive de deux colonnes, cartes régulières, taille et nombre
  de cases lisibles ; en-tête allégé, aide visible et interactions discrètes.
- Les miniatures sont calculées selon chaque taille. SW `v46.17`.

## 2026-10-28 — Revue des 35 vues et solidité des parcours

- Isolation des styles du marché, de la bibliothèque et de la boutique ;
  retours mobiles visibles, titres et commandes tactiles harmonisés.
- Bibliothèque : titres et auteurs visibles, ouverture au clavier, commentaires
  conservés après échec. Formations, boutique et secrets : reprise après panne.
- Boutique : confirmation accessible de suppression, protection pendant les
  envois et erreurs persistantes. Secrets : réponses obsolètes ignorées.
- Grands carrés Wafq : chiffres lisibles et défilement du tableau au clavier ;
  filtres compacts et polices Al-Qalam locales. SW `v46.16`.
- Matrice de contrôle de chaque vue : [QUALITE_VUES.md](QUALITE_VUES.md).

## 2026-10-27 — Cohérence des vues personnelles et confort mobile

- Rappel d’échéance compact, menu personnel structuré et version de repli
  cohérente avec le build ; en-têtes et états partagés des vues personnelles.
- Notifications : reprise après erreur, marquage confirmé et filtre local
  des non-lues. Contrastes adaptés aux deux thèmes et retour mobile visible.
- Zikr : safe areas Capacitor, espace de clavier, saisie multilignes et
  retours audio lisibles. Zoom utilisateur rétabli. SW `v46.15`.
- Audit et périmètre : [QUALITE_VUES.md](QUALITE_VUES.md).

## 2026-10-27 — Chargement ESM dans les fonctions Vercel

- Activation explicite de `--experimental-require-module` sur Node 24 pour
  le SDK Admin 14 et `jwks-rsa`/`jose`. Le runtime hébergé désactivait ce
  chargement, provoquant `ERR_REQUIRE_ESM` avant les handlers Firebase.
- Test du vrai bundle API avec la contrainte du runtime puis les options
  Vercel ; mêmes options pour les tests HTTP. SDK Admin verrouillé à 14.5.0.
- Diagnostic de la disponibilité effective de `require(ESM)`. SW `v46.14`.

## 2026-10-27 — Alignement du runtime Firebase

- Node 24.x pour Vercel, les postes de développement et les deux suites CI.
  Les dépendances client Firebase du verrou exigent Node 24.12 minimum ;
  la seule exigence Node 22 du SDK Admin ne couvrait pas tout le projet.
- Installation stricte des exigences Node pour bloquer une compilation avec
  des dépendances non prises en charge. SW `v46.13`.

## 2026-10-27 — Diagnostic et protection des vocaux Zikr

- Vérification du canal audio avant la demande de micro, erreur persistante
  et récupération du vocal non envoyé par téléchargement. SW `v46.12`.
- Activation Cloudinary/Vercel décrite dans [AUDIO_ZIKR.md](AUDIO_ZIKR.md) ;
  le preset signé audio reste obligatoire.

## 2026-10-27 — Commandes, compte et migration Firebase

- Demandes WhatsApp à prix et vendeur vérifiés côté serveur, références de reprise,
  étapes confirmation/paiement manuel/livraison et historique réservé aux participants.
- Compte avec échéance, préférences, export borné et demandes de données suivies
  par l’administration ; la suppression reste un traitement manuel explicite.
- Dialogues natifs : navigation clavier, Échap et restitution du focus.
- Firebase 13.1 / Admin 14.5 et Node 22 ; audit de production sans vulnérabilité,
  sept avis modérés restants dans les outils de développement. SW `v46.11`.
- Guides : [COMMANDES_ET_COMPTE.md](COMMANDES_ET_COMPTE.md) et
  [MIGRATION_FIREBASE.md](MIGRATION_FIREBASE.md).

## 2026-10-27 — Réduction des lectures et transferts Firebase

- Arrêt des sondages en arrière-plan/hors ligne, badge non lu indexé,
  discussion Zikr incrémentale et fenêtre indexée des rappels de session.
- Cache local de 30 secondes sur les seules métadonnées du catalogue,
  borné et invalidé par les publications et éditions de l'instance.
- Mesures sur fixtures et limites documentées dans
  [COUTS_FIREBASE.md](COUTS_FIREBASE.md). SW `v46.10`.

## 2026-10-27 — Tests authentifiés et notifications persistantes

- Fiabilisation complémentaire : reprises indépendantes par appareil,
  absence de blocage Android par Web Push/VAPID, déduplication des rappels
  concurrents, annulation des rappels obsolètes et activations atomiques.
  Les relances conservent les accusés et l'état lu. SW `v46.9`.
- Suite Playwright isolée sur les émulateurs Auth/RTDB : rôles, contenus
  protégés, règles Firebase, session navigateur et livraison de notifications.
- File persistante pour les publications et messages : diffusion par pages,
  baux concurrents, reprises par appareil et relance des échecs réservée aux
  administrateurs. Publication et création de tâche atomiques.
- Correction des itérations Firebase qui tronquaient notifications,
  commandes, listes administrateur et destinataires des rappels après le
  premier élément. Le simulateur de tests reproduit désormais ce comportement.
- Workflow de reprise de la file, contrôles CI authentifiés et guide
  d'exploitation [NOTIFICATIONS.md](NOTIFICATIONS.md). SW `v46.8`.

## Session 7 — Liens partageables (deep links) & Parrainage

Deux ajouts, documentés en détail dans **`PARTAGE_ET_PARRAINAGE.md`**.

### 1) Chaque élément a une URL partageable
- Nouveau lien court **`/s?k=<type>&c=<cat>&i=<clé>&r=<code>`** (réécriture `vercel.json`
  → `api/share.js`). Types : `secret`, `book`, `product`.
- `api/share.js` sert une page d'**aperçu Open Graph** (titre + image) pour
  WhatsApp / Messenger / Facebook / TikTok / Telegram, puis **redirige** vers la page
  du hub avec `?item=&cat=`.
- `js/share.js` (nouveau) : construction des liens, **Web Share API** + repli copie,
  lecture du lien profond, capture du code de parrainage.
- Boutons **📤 Partager** : détail + lecteur des Secrets, cartes de la Bibliothèque,
  modale produit du Marché.
- **Connexion différée** : `loginUrl()` ajoute `?next=<destination>` ; `index.html`
  renvoie l'utilisateur sur l'élément partagé après le Google Sign-In.
- **Paywall inchangé** : l'aperçu ne lit que titre/image (jamais `sirr`, `pdf`,
  description vendeur) ; l'ouverture passe toujours par `get-content`.

### 2) Parrainage — gagner un abonnement en partageant
- Nouvelle page **`/parrainage/parrainage.html`** (lien personnel, code, points,
  progression, statistiques, activation) + entrée 🎁 dans l'accueil et CTA dans la
  passerelle « Abonnement requis ».
- Nouvelle fonction **`api/referral.js`** : `me` / `claim` / `redeem`.
  **10 points par filleul inscrit**, **1000 points → 3 mois d'abonnement**
  (prolonge l'échéance en cours, restitution des points si l'activation échoue).
- **Anti-triche** : les points ne sont PAS crédités au clic (répétable à l'infini)
  mais à l'**inscription d'un nouveau compte** venu du lien — 1 crédit par filleul
  (transaction `referred/{uid}`), auto-parrainage refusé, compte de plus de 7 jours
  non crédité. Les clics restent comptés à titre statistique.
- Règles RTDB : `referrals`, `referral_codes`, `referred` (lecture propriétaire,
  écriture serveur uniquement) — à fusionner depuis `rules/purchases.rules.json`.
- `SW_VERSION` → **`v26.0`** (le lien `/s` n'est jamais mis en cache).

## Session 6 — Suppression de PayDunya → activation manuelle via WhatsApp

Motivation : impossible de récupérer les fonds envoyés depuis l'étranger (ex. Burkina Faso)
depuis le Sénégal sans représentant. Le paiement en ligne est donc retiré ; l'utilisateur
qui veut un accès (ou passer une commande / ouvrir une boutique) est redirigé vers **WhatsApp**
avec un **message pré-rempli** (e-mail du compte + formule/panier + rubrique). L'administration
active ensuite l'accès **manuellement, par e-mail**.

### Mises à jour (6.1)
- **Offre « Premium à vie » (100 000 FCFA) retirée** des portails (hub, Benefits, Rouwhania)
  et du catalogue de messages. Restent : 3 Mois, 6 Mois, 1 An.
- **Numéro WhatsApp déplacé côté serveur** : nouvelle fonction `api/wa.js` qui lit la
  variable d'environnement Vercel **`WHATSAPP_NUMBER`** et redirige vers WhatsApp.
  `js/whatsapp.js` ne contient plus aucun numéro. Marche à suivre : `DEPLOIEMENT_WHATSAPP.md`.
  `SW_VERSION` → `v3`.


### Nouveau
- `js/whatsapp.js` — **source unique** du numéro WhatsApp + générateurs de messages
  (`openAccess`, `openOrder`). ⚠️ Un seul endroit à éditer : la constante `number`.
- `api/admin.js` — actions **`grant-access {email, days?}`**, **`revoke-access {email}`**,
  **`list-access`** : l'admin accorde/retire l'accès par e-mail (écrit `allowedUsers/{clé}`).
  `days` absent = accès **à vie** ; sinon N jours.

### Portails convertis (PayDunya → WhatsApp)
- Hub (`js/firebase-config.js` : `showSubscriptionGate` / `startSubscription`),
  Benefits (`Benefits/access.js`), Rouwhania (`rouwhania/access.js`),
  Al-Qalam (`alqalam/*`), Boutique (`boutique/*`), Marché (`marche/marche.js` :
  « Commander via WhatsApp »). Le contrôle d'accès (`purchased_user` / `allowedUsers` /
  `admins` / `vip_users`) est **inchangé** : les abonnés existants gardent leur accès.

### Supprimé
- Endpoints : `api/create-invoice.js`, `api/confirm-invoice.js`, `api/create-order.js`,
  `api/paydunya-ipn.js`. Libs : `api/_lib/paydunya.js`, `api/_lib/orders.js`,
  `api/_lib/plans.js`. Clients : `js/paydunya-client.js`, `alqalam/paydunya-client.js`.
- `api/_lib/grant.js` réduit à `app()` ; `api/_lib/sellers.js` réduit à
  `getSeller` / `isActiveSeller`. Variables d'env PayDunya (`PAYDUNYA_*`) inutiles.
- `sw.js` : `SW_VERSION` → `v2` (purge du cache), ajout de `/js/whatsapp.js`.

---

## Session 5 — Noms d'Allah + Rouwhanes : menus, paywall, session persistante

### 1. Menus ajoutés au grand menu ASRAR PRO (`accueil/accueil.html`)
- **Noms d'Allah** → `../Benefits/index.html`
- **Rouwhanes** → `../rouwhania/index.html`

### 2. Intégration du paiement (abonnement au contenu)
- **Benefits (Noms d'Allah)** : nouvelle app partagée `firebase-init.js` (Auth + RTDB,
  SDK modulaire, une seule init) et `access.js` qui rejoue la logique d'accès du hub
  (`purchased_user` / `allowedUsers` / `admins` / `vip_users`). **Sans abonnement :**
  chaque carte n'affiche que le **nom** (verrou visuel) et la **modale est verrouillée**
  (nom seul + bouton « S'abonner »). Le paiement passe par `/api/create-invoice`
  (montant fixé serveur) et **revient sur la page** (`?token=` → `confirmReturn()`).
  Accès mis en cache 6 h pour les abonnés hors-ligne.
- **Rouwhania (Rouwhanes)** : SDK compat + `access.js` qui **intercepte le bouton
  « Calculer »** en phase de capture. Sans abonnement → portail de paiement au lieu
  du calcul. Retour de paiement géré (`confirmReturn`).
- **`api/create-invoice.js`** : accepte un `returnPath` optionnel (liste blanche interne :
  accueil, Benefits, rouwhania) pour ramener l'abonné sur sa page d'origine. Le montant
  reste 100 % serveur.

### 3. Session hub persistante (`index.html`) — plus de reconnexion à chaque visite
- Persistance **LOCAL** explicite + `select_account`.
- **Repli redirection** (`signInWithRedirect` + `getRedirectResult`) quand la popup est
  bloquée (webviews / apps intégrées).
- Indicateur « Reconnexion automatique… » et drapeau local `asrar_seen` : l'utilisateur
  déjà passé une fois entre directement si la session est restaurée.
- Benefits/Rouwhania partagent la même origine et le même projet → **la session Google
  du hub est reconnue automatiquement** (pas de nouvelle connexion).

### Faiblesses corrigées
- **`Benefits/sw.js`** : bug majeur — les chemins **absolus** (`/index.html`, `/style.css`…)
  visaient la racine alors que l'app est sous `/Benefits/` → `cache.addAll()` échouait en
  bloc, **rien n'était mis en cache**. Passage en chemins **relatifs**, précache **tolérant**
  (`allSettled`), ajout des nouveaux modules, cache `asma-v8 → v9`. `manifest.json` :
  `start_url`/`scope` en `./`.
- **`Benefits/index.html`** : suppression de l'`alert()` bloquant à **chaque** erreur JS
  (remplacé par un log console). Versions d'assets `?v=7 → v8`.
- **`rouwhania/script.js`** : normalisation des Noms d'Allah en **tableau** (RTDB peut
  renvoyer un objet → `.filter` plantait).

---


## Session 4 — Administration dissociée (projet autonome + Google Sign-In)

Le back-office est désormais un **projet séparé** (livré dans un zip à part) :
- Retiré de l'application : `admin/` et `api/admin.js`. L'app conserve `api/track.js`
  (journalisation des visites/activité/géomancie, lue par l'admin).
- Le projet admin a sa **propre connexion Google Sign-In** (`firebase-config.js`
  dédié, popup + repli redirect), son **propre `/api/admin`** et ses copies des libs
  serveur nécessaires (`access`, `grant`, `plans`, `sources`, `http`).
- Même base Firebase (mêmes `FIREBASE_SERVICE_ACCOUNT` / `FIREBASE_DB_URL`) → l'admin
  lit les stats produites par l'app et écrit le contenu via l'Admin SDK.
- Appels `/api/admin` en **même origine** (le projet admin héberge son API) : pas de CORS.
- À faire : ajouter le **domaine du projet admin** dans Firebase → Authentication →
  Authorized domains, et y définir les variables d'environnement.

---


## Session 3 — Panneau d'administration

Nouveau back-office `admin/admin.html` (réservé aux admins, rôle vérifié serveur).

### Nouveaux endpoints
- `api/admin.js` (admin only) : `stats`, CRUD secrets (`db_sirr_*`), documents
  (`almaqtab`), produits (`det_produits`), gestion vendeurs (`sellers` : +30 j /
  suspendre / activer), `list-orders`, `list-activity`, `list-geomancie`.
- `api/track.js` (auth) : journalise visites (`analytics/visits/{date}/{uid}`),
  fil d'activité (`activity_feed`) et usage géomancie + localisation (`geomancie_logs`).
- `api/_lib/access.js` : ajout de `isAdmin(user)` (super-admin OU `admins/{clé}`).

### Collecte (légère)
- `js/firebase-config.js` : envoie une « visite » à `/api/track` une fois par page.
- `geomancie/tourab.html` : après un calcul, log best-effort de la position GPS.

### Interface admin (`admin/admin.html` + `admin.js` + `admin.css`)
Onglets : Tableau de bord (visites jour/semaine/mois + graphe 14 j + totaux),
Secrets, Documents, Marché, Boutiques, Commandes, Activité, Géomancie (avec
localisation et lien Google Maps).

### Règles RTDB
Ajout de `analytics`, `activity_feed` (+`.indexOn:["at"]`), `geomancie_logs`
(+`.indexOn:["at"]`) en **serveur uniquement**, et `admins/{cléEmail}` lisible par
son propriétaire (pour que le gate client reconnaisse aussi les admins non super-admin).

### Confidentialité
La géomancie capture la position **au mieux** (consentement GPS). Informez vos
utilisateurs et prévoyez une purge périodique des logs.

---


## Session 2 — Boutique vendeur, gating affiné, lecteur asrar

### Géomancie — paywall au CLIC sur « Calculer l'Écu »
`geomancie/tourab.html` ne demande plus l'abonnement à l'ouverture : aucune
donnée premium n'est chargée au démarrage. Le portail PayDunya n'apparaît qu'au
**clic sur « Calculer l'Écu »** (via `ensureAccess`), et les données (`get-theme`)
ne sont récupérées qu'à ce moment-là.

### Marché — achat SANS abonnement (prix du produit)
La fiche produit et l'achat ne dépendent plus de l'abonnement au contenu :
- `api/_lib/sources.js` : le type `product` est `authOnly` (auth seule).
- `api/get-content.js` : ne vérifie `hasActiveAccess` que si la source n'est pas `authOnly`.
- `marche/marche.js` : le clic produit ouvre directement la fiche (plus de `ensureAccess`).
- L'achat reste géré par `/api/create-order` (prix vendeur + commission admin 5 %).

### Boutique vendeur (NOUVEAU sous-système)
Demande de boutique payante puis gestion de la boutique et des produits.
- **Abonnements boutique** (`api/_lib/plans.js`) : `boutique_1m` (10 000 / 30 j),
  `boutique_3m` (25 000 / 90 j), type `shop`. Un compte Google = un vendeur unique (clé = uid).
- `api/create-invoice.js` : pour un plan `shop`, tague `custom_data.kind='shop'` et
  renvoie sur `boutique/boutique.html`.
- **Nouveau** `api/_lib/sellers.js` : `grantSeller` (active/prolonge `sellers/{uid}`),
  `isActiveSeller`, `getSeller`.
- **Nouveau** `api/shop.js` (endpoint multiplexé) : `me`, `save-shop`, `save-product`,
  `delete-product`. Écritures réservées au serveur ; un vendeur ne gère QUE ses produits
  (uid imposé côté serveur). Les produits vont dans `det_produits` (nœud du Marché).
- `api/confirm-invoice.js` & `api/paydunya-ipn.js` : 3e branche `kind==='shop'` → `grantSeller`.
- **Nouveau** `boutique/boutique.html` + `boutique.js` + `boutique.css` : paiement,
  édition de la fiche boutique, CRUD produits (nom, prix, devise, image, description,
  WhatsApp, catégorie). Lien « 🏪 Ma boutique » ajouté dans `marche/marche.html`.
- `rules/purchases.rules.json` : nœud `sellers/{uid}` (lecture propriétaire) +
  `.indexOn:["uid"]` sur `det_produits` (requête des produits du vendeur).

### Secrets (asrar) — lecteur plein écran, redimensionnable, zoom
Le secret et les images n'étaient plus à l'étroit dans la carte :
- `asrar/asrar.html` : lecteur plein écran (`#secretReader`) + bouton « ⛶ Plein écran ».
- `asrar/asrar.css` : le lecteur prend **tout l'espace du device** ; sur grand écran,
  fenêtre **redimensionnable** (poignée `resize`) ; le rail des catégories se masque en
  mode détail (carte pleine largeur).
- `asrar/asrar.js` : ouverture auto du lecteur à l'ouverture d'un secret, boutons
  **A− / A+** (taille du texte mémorisée), image cliquable pour zoom plein écran.

### Planète — clarté du jour planétaire
`planete/planete.html` implémentait déjà la **géolocalisation GPS** (pas réseau), la
règle « on ne change pas de jour tant que l'heure locale n'a pas dépassé le lever du
soleil », et la **nature des heures** (Soleil/Lune favorable, Vénus/Jupiter très
favorable, Mars/Saturne défavorable, Mercure 30 min favorable / 30 min défavorable).
Ajout : le jour planétaire affiche « (nuit, avant le lever) » tant qu'on est avant le
lever, pour lever toute ambiguïté avec le jour du calendrier.

---

## Session 1 — Intégration paiement & corrections initiales

Récapitulatif des modifications apportées au hub. Tous les fichiers JS livrés
passent `node --check` ; `rules/purchases.rules.json` est un JSON valide.

---

## 1. Al-Qalam (`alqalam/`) — intégration cassée → réparée

**Symptômes :** la sous-app ne démarrait pas et le paywall ne fonctionnait pas.

- `main.js`
  - **2 erreurs de syntaxe corrigées** : `if (actionFn) actionFn actionFn();` et
    un bloc « Mode Rasm » dupliqué/tronqué (`if (e.target Rasm — protégé`) qui
    empêchait tout le module de se charger.
  - **Pont vers le système global réécrit.** L'ancien code attendait
    `window.currentUser` / `window.checkSubscription` / `window.showPaywall` /
    `window.createCheckout` (jamais exposés) et interrogeait Firebase en SDK
    **modulaire** alors que le hub tourne en **compat** → l'utilisateur connecté
    était invisible et le gate se fermait pour tout le monde. Désormais : accès =
    abonnement ASRAR PRO actif via `checkAccess()` global (repli sur lecture de
    `purchased_user`), et le paywall ouvre le **portail global** (`showSubscriptionGate`,
    offres réelles).
  - **`productId` fantôme supprimé** : on vendait `alqalam_premium`, absent de
    `plans.js` (→ HTTP 400). Remplacé par les vrais plans (défaut `sub_1y`).
- `firebase_db.js` : utilise l'**app Firebase compat globale** (`firebase.database()`)
  au lieu de créer une app modulaire « alqalam-app » séparée → fin des conflits
  d'initialisation nommée, une seule session d'auth.
- `index.html` : charge le **SDK compat + `firebase-config.js` + `api-content.js`**
  (scripts classiques) comme les pages du hub ; ordre des scripts corrigé ; style
  inline malformé (`color: var-size: …`) corrigé.

*(Inchangés : `config.js`, `store.js`, `ui_tools.js`, `pdf.js`, `formatter.js`, `style.css`.)*

## 2. `js/paydunya-client.js` — contrat serveur respecté

`createInvoice` / `createCheckout` envoyaient `{ buyerId, productId, email }`
**sans `idToken`** → 401. Désormais ils récupèrent l'`idToken` Firebase et
envoient `{ idToken, productId }`, conformément à `/api/create-invoice`.
`confirmFromReturn()` inchangé.

## 3. Géomancie (`geomancie/`) — réservée aux abonnés

- `api/get-theme.js` : la vérification `hasActiveAccess` est désormais **active**
  (était commentée) → `403 Abonnement requis` pour les non-abonnés.
- `geomancie/tourab.html` : sur un `403`, la page ouvre le **portail PayDunya**
  (`showSubscriptionGate`) au lieu d'un simple toast d'erreur ; sur `401`, retour
  à la connexion.

## 4. Marché (`marche/`) — paiement réel + commission 5 %

**Avant :** `payWithPayDunya()` n'était qu'un `alert()` (paiement non branché).

- **Nouveau** `api/create-order.js` : reçoit `{ idToken, items:[{key,quantity}] }`,
  relit les prix dans `det_produits` (le client ne fixe jamais le montant), crée la
  facture PayDunya, enregistre la commande.
- **Nouveau** `api/_lib/orders.js` : calcule total + **commission admin 5 %** +
  **reversement vendeur 95 %** (ventilés par vendeur) ; `markOrderPaid()` idempotent
  + journal `vendor_sales`.
- `marche/marche.js` : `payWithPayDunya()` appelle `create-order` et redirige ;
  confirmation au retour (`?token=`) qui vide le panier ; livraison **fictive
  (1000 FCFA) mise à 0** pour que l'affichage = le montant débité.
- `api/confirm-invoice.js` **et** `api/paydunya-ipn.js` : **aiguillage** selon
  `custom_data.kind` — `"order"` → `markOrderPaid`, sinon → `grantAccess`
  (abonnement, comportement inchangé).
- `rules/purchases.rules.json` : ajout de `orders/{uid}` (lecture propriétaire) et
  `vendor_sales` (serveur uniquement).

---

## Décisions / limites assumées

- **Pas de split automatique PayDunya** : 100 % arrive sur le compte plateforme ;
  les 95 % vendeurs sont **journalisés** pour règlement (voir README §7).
- **Navigation Marché inchangée** : voir le **détail** d'un produit (description +
  contact vendeur, via `get-content`) reste réservé aux abonnés. Seul l'**achat**
  n'exige pas d'abonnement. À ajuster si vous voulez la fiche produit en accès libre.
- **Retour d'abonnement** : `return_url` de `create-invoice` pointe (côté serveur)
  vers `accueil/accueil.html`. Après un paiement d'abonnement lancé depuis une
  sous-page, l'utilisateur revient à l'accueil (l'IPN débloque quand même l'accès).
  Le retour du **Marché**, lui, pointe bien vers `marche/marche.html`.
