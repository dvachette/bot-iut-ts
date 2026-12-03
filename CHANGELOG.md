# Changelog

Toutes les évolutions notables du bot sont listées ici.

## [Non publié]

### Nouveautés

**Alertes de changement d'emploi du temps**
Le bot surveille maintenant les emplois du temps et prévient chaque groupe dans son salon quand un cours est **ajouté**, **annulé**, **déplacé**, ou change de **salle** ou d'**enseignant**. La vérification a lieu toutes les 30 minutes, de 7h à 21h30.
*Admins : c'est désactivé par défaut. Activez-le dans `/config gui` → Paramètres, où vous pouvez aussi choisir la période surveillée et la mention du rôle du groupe.*

**Commande `/detection`**
- `/detection lancer` : vérifie tout de suite les emplois du temps de tous les groupes, même si la détection automatique est désactivée, et détaille le résultat groupe par groupe (référence enregistrée, aucun changement, changements postés, calendrier injoignable, ou changements détectés mais non postés faute de salon ou de permission).
- `/detection statut` : affiche les réglages et la date de dernière vérification de chaque groupe.

**Abonnement en message privé : `/abonnement`**
- `/abonnement activer [groupe] [quotidien] [hebdomadaire] [changements]` : recevez en MP l'emploi du temps du lendemain, celui de la semaine suivante et/ou les alertes de changement. Sans groupe précisé, le bot prend celui de vos rôles.
- `/abonnement desactiver [groupe]` et `/abonnement statut`.
- Désabonnement directement depuis les MP, avec les boutons « Ne plus suivre <groupe> » et « Se désabonner de tout » présents sur chaque message. Quitter le serveur désabonne automatiquement.

Un MP de confirmation est envoyé à l'activation : si vos messages privés sont fermés, le bot vous l'indique.
*Admins : accordez `/abonnement` à `@everyone` dans `/config gui` → Permissions pour l'ouvrir à tous.*

**`/broadcast` en sous-commandes**
`/broadcast send | create | delete | list | add | remove`, avec autocomplétion du nom de groupe et sélection du salon dans une liste. Les réponses ne sont visibles que par vous. L'ancienne option `action` disparaît.

**`/permission` en sous-commandes**
`/permission accorder | retirer | voir | reinitialiser` :
- autocomplétion des commandes, avec leur description ;
- noms de commande vérifiés : une faute de frappe est refusée au lieu d'être enregistrée ;
- vue d'ensemble de qui peut utiliser quoi, ou des commandes accessibles à un rôle ;
- avertissement si une commande d'administration est ouverte à `@everyone` ;
- réponses visibles par vous seul, sans mentionner les rôles.

Les anciennes actions `grant`, `revoke`, `list`, `listall` et `help` disparaissent.

**Emploi du temps des salles**
- `/salle edt <nom> [date] [semaine]` : l'emploi du temps d'une salle, avec autocomplétion du nom.
- `/salle libres [heure] [date]` : les salles libres maintenant ou à l'heure choisie, et jusqu'à quand.

Les réponses ne sont visibles que par vous.
*Admins : ajoutez les salles dans `/config gui` → Salles. Pour ouvrir la commande à tout le monde, accordez `/salle` à `@everyone` dans l'onglet Permissions.*

### Améliorations de l'interface de configuration
- L'URL ADE se colle **telle quelle** : les dates sont remplacées automatiquement.
- Un bouton **« Tester l'URL »** vérifie qu'un emploi du temps est bien récupéré.
- Le nom du serveur et l'heure d'expiration du lien sont affichés, avec un bouton **« Libérer le lien »**.
- Un avertissement s'affiche si vous quittez la page sans enregistrer.
- Les salons et rôles supprimés de Discord sont signalés au lieu de disparaître en silence.
- Les liens de configuration restent valides après une mise à jour du bot.

### Corrections
- Le bot ne s'arrête plus quand une commande rencontre une erreur.
- Les journées très chargées s'affichent correctement : avant, l'emploi du temps pouvait ne pas être envoyé du tout.
- Les messages vers les **salons d'annonce** fonctionnent ; `/broadcast` indique les salons où l'envoi a échoué.
- Lancer `/send_edt_day` pendant l'envoi automatique ne casse plus rien.
- `/select_group` accepte plus de 25 groupes (répartis sur plusieurs menus).

### Changements à noter
- L'emploi du temps du lendemain arrive maintenant à **18h00 pile** (heure de Paris). Avant, il arrivait à 19h ou 20h selon la saison.
- Le titre de l'emploi du temps de la semaine indique désormais la date du **lundi**.

### Pour les instances auto-hébergées
- **Nouvelles variables optionnelles** dans le `.env` :
  - `WATCH_CRON` : fréquence de la détection des changements ;
  - `LOG_LEVEL` : niveau de détail des logs ;
  - `WEB_HOST_PORT` : port public de l'interface web, en repli sur `INTERNAL_PORT` ;
  - `SANDBOX_ENABLED` : **instances de test uniquement**.
- **Bac à sable :** avec `SANDBOX_ENABLED=true`, un onglet « Bac à sable » permet de créer des emplois du temps virtuels (`sandbox://<nom>`), de les modifier à volonté et de lancer la détection immédiatement. Les flèches et le bouton « Amener à cette semaine » font glisser un calendrier dans le temps sans le ressaisir.
- **Docker :** les conteneurs tournent sans root, avec des healthchecks. Le workflow de déploiement rend automatiquement le dossier `data/` au user `node` (uid 1000) ; si vous déployez autrement, faites ce `chown` une fois à la main.
- **Logs :** une ligne par événement au format `date NIVEAU [module] message clé=valeur`, avec le contexte (serveur, groupe, commande, durée) et un résumé à chaque vérification ou envoi. Le bot écrit dans `data/logs/bot.log`, avec rotation. Le site de config journalise chaque requête, token masqué. Aucun contenu de message ni token n'est écrit dans les logs.
- **CI :** une CI (typecheck, tests, build) tourne maintenant à chaque push.
