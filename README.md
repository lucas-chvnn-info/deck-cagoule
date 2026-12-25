# Deck Cagoule

<img src="ui/logo.png" width="96" align="right" alt="">

Ton téléphone devient un deuxième écran de jeu : le tracker de Rainbow Six en direct, et des gros boutons pour le PC. Windows, gratuit, sans App Store.

<p><img src="docs/tracker.png" width="230" alt="Tracker"> <img src="docs/manche.png" width="230" alt="Dernière manche"> <img src="docs/bans.png" width="230" alt="Bans conseillés"> <img src="docs/deck.png" width="230" alt="Boutons"> <img src="docs/musique.png" width="230" alt="Musique"></p>

<sub>Captures faites avec des joueurs et un PC inventés.</sub>

- **Jeu** : les 10 joueurs de ta partie de Rainbow Six (rang, KD, victoires, groupes, saisons, agents préférés), avec [R6 Cagoule](https://github.com/lucas-chvnn-info/r6-cagoule/releases/latest) 1.89.0 ou plus récent ouvert sur le PC, avec son tracker et ses clips activés. Hors partie : l'heure et l'état du PC.
- **Manche** : entre deux manches, qui t'a tué, avec quelle arme, et les dégâts échangés avec chaque adversaire. À la fin de la partie, ton bilan s'affiche.
- **Ta session** : les parties de la soirée, victoires, défaites, KD et points de rang gagnés ou perdus (complet avec R6 Cagoule 1.95 ou plus récent).
- **Site de la manche à venir** : en attaque, le site où ils défendront sans doute et ceux qu'ils n'auront plus ; en défense, tes meilleurs sites (R6 Cagoule 1.117 ou plus récent).
- **Tes bans** : au début d'une partie, les maps que tu perds et les agents qui te battent, d'après ton historique (R6 Cagoule 1.103 ou plus récent).
- **Deck** : clip, micro, Discord muet, volumes réglés d'avance, casque ou enceintes, lumières Home Assistant, programmes, sites, compte à rebours, verrouillage, veille, et des suites qui en enchaînent plusieurs. Glisser le doigt sur Son, Discord ou une lampe règle son niveau, même sous le tracker. Une suite, un volume, une sortie de son, un programme ou un site peuvent aussi partir tout seuls quand un jeu s'ouvre ou se ferme. Un bouton peut n'apparaître qu'en jeu, ou seulement hors jeu. Tu les ranges sur le PC.
- **Ping** et état du PC : processeur, carte graphique, températures (avec HWiNFO ou Core Temp pour le processeur), et leur courbe sur 10 minutes. Le téléphone prévient si le PC chauffe trop.
- **Son** : une barre de volume par application.
- **Musique** : pochette, titre et commandes, avec tout ce que Windows sait piloter (Spotify, YouTube…).

## Installer

1. Sur le PC : télécharge `Deck.Cagoule_x.y.z_x64-setup.exe` dans la [dernière version](https://github.com/lucas-chvnn-info/deck-cagoule/releases/latest). Windows SmartScreen prévient que l'éditeur est inconnu (l'app n'est pas signée) : « Informations complémentaires » → « Exécuter quand même ».
2. Accepte l'accès au réseau quand Windows le demande, pour les **réseaux privés**. Si c'est refusé, l'app le voit et propose de l'autoriser, seulement pour elle et pour les appareils de ta maison.
3. Sur le téléphone, relié au même Wi-Fi : vise le QR code affiché par l'app, puis Partager → « Sur l'écran d'accueil » (sur iOS 26, Partager est derrière le bouton « ··· » de Safari).

Les mises à jour s'installent ensuite toutes seules.

## Sécurité

- Aucun serveur entre les deux : le téléphone parle directement au PC, sur le réseau de la maison. L'app refuse toute adresse extérieure. N'ouvre pas son port sur ta box.
- Un téléphone s'associe avec un code valable 5 minutes, 5 essais, une seule fois. Il reçoit alors sa propre clé, que tu peux retirer depuis le PC.
- Le téléphone ne peut demander que des actions d'une liste fixe. Les programmes et les adresses de tes boutons restent sur le PC.
- Aucune touche n'est envoyée au jeu, aucun pilote n'est installé.
- La liaison est en HTTP simple, donc pas chiffrée : quelqu'un déjà connecté à ton Wi-Fi et bien équipé pourrait la lire. À utiliser chez toi, pas sur un Wi-Fi public.

Internet ne sert qu'aux mises à jour (GitHub) et à mesurer le ping (demandes d'écho vers 1.1.1.1, seulement quand un téléphone regarde). Aucune télémétrie.

## Développement

Écrit avec [Tauri](https://tauri.app) (Rust). `src-tauri/noyau` contient le serveur du téléphone, sans rien de Windows.

- `npm test` : tests de l'interface.
- `cargo test --workspace --manifest-path src-tauri/Cargo.toml` : tests Rust (sous Windows ; `-p noyau` partout).
- `cargo run -p noyau --example banc -- ../ui pont.json`, depuis `src-tauri` : la page du téléphone avec un faux PC.

Icônes des opérateurs : [r6operators](https://github.com/marcopixel/r6operators) (MIT). Logos des rangs : Ubisoft, via dragon6-assets (CC BY 4.0). Deck Cagoule n'est ni fait, ni approuvé par Ubisoft.
