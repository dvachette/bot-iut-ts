# Discord Schedule Bot

Bot Discord permettant la gestion et l'envoi automatisé d'emplois du temps dans des channels dédiés, pour les emplois du temps de l'université Claude Bernard Lyon 1.


## Utilisation

Le bot peut être installé [ici](https://discord.com/oauth2/authorize?client_id=1305656077005623336).
Pour le configurer, il faut être proprietaire du serveur Discord, ou bien avoir les permissions d'administrateur.
La configuration se fait via une interface web, accessible avec la commande `/config gui`.

### Commandes
#### `/ping`
`/ping`

Permet de vérifier que le bot est bien en ligne et répond aux commandes.

#### `/repo`
`/repo`

Permet d'obtenir le lien vers le dépôt GitHub du bot.

#### `/send_edt_day`
`/send_edt_day <date>`

Envoie l'emploi du temps du jour spécifié dans le channel où la commande est exécutée. La date doit être au format `YYYY-MM-DD`. Si la date n'est pas spécifiée, l'emploi du temps du lendemain sera envoyé.

#### `/send_edt_week`
`/send_edt_week <date>`

Envoie l'emploi du temps de la semaine spécifiée dans le channel où la commande est exécutée. La date doit être au format `YYYY-MM-DD`. Si la date n'est pas spécifiée, l'emploi du temps de la semaine suivante sera envoyé.

#### `/broadcast`
Sous-commandes (le nom du groupe est autocomplété, réponses visibles uniquement par vous) :
- `/broadcast send <groupe> <message>` : envoie un message dans tous les salons du groupe et indique les salons en échec.
- `/broadcast create <groupe>` : crée un groupe vide.
- `/broadcast delete <groupe>` : supprime le groupe.
- `/broadcast list [groupe]` : liste les groupes, ou les salons d'un groupe.
- `/broadcast add <groupe> <salon>` : ajoute un salon textuel ou d'annonce au groupe.
- `/broadcast remove <groupe> <salon>` : retire un salon du groupe.

#### `/config gui`
`/config gui`

Génère un lien vers l'interface web de configuration du bot. Cette interface permet de configurer les channels pour chaque groupe, ainsi que d'autres paramètres du bot. Le lien généré est valable 1 heure et ne peut être ouvert que par une seule personne à la fois : le premier navigateur qui l'ouvre le verrouille, jusqu'à ce qu'il soit libéré avec le bouton « Libérer le lien » ou qu'il expire.

#### `/edt_config upload`
`/edt_config upload <file>`

Permet d'uploader un fichier d'emploi du temps pour un groupe spécifique. Le fichier doit être au format YAML et respecter la structure attendue par le bot.

#### `/permission`
Choisit quels rôles peuvent utiliser chaque commande. La commande est autocomplétée (avec sa description), et les réponses ne sont visibles que par vous.

- `/permission accorder <commande> <role>` : autorise un rôle à utiliser une commande. `@everyone` l'ouvre à tous les membres ; un avertissement s'affiche si la commande modifie la configuration du bot.
- `/permission retirer <commande> <role>` : retire ce droit.
- `/permission voir [commande] [role]` : sans option, affiche toutes les commandes et les rôles autorisés. Avec `commande`, détaille une commande ; avec `role`, liste les commandes accessibles à ce rôle.
- `/permission reinitialiser <commande>` : retire tous les rôles, la commande redevient réservée aux admins.

Le propriétaire du serveur, les administrateurs et le rôle admin défini dans les Paramètres peuvent toujours tout utiliser. Les permissions se gèrent aussi dans l'onglet **Permissions** de `/config gui`.

#### `/role`
`/role <subcommand> <...args>`

- `/role add <role> <selector>` : Ajoute un rôle aux utilisateurs correspondant au sélecteur spécifié.

- `/role remove <role> <selector>` : Supprime un rôle aux utilisateurs correspondant au sélecteur spécifié.

#### `/select_group`
`/select_group`

Envoie un message avec un menu déroulant permettant aux utilisateurs de sélectionner leur groupe. Le bot attribuera automatiquement le rôle correspondant au groupe sélectionné.

Convention de nommage des demi-groupes : un groupe dont le nom finit par `b` n'apparaît pas dans le menu, et un groupe dont le nom finit par `a` y est affiché sans ce suffixe (`g1a` → `g1`). Avec `g1a` et `g1b` configurés, le menu propose donc une seule entrée `g1`, qui attribue le rôle de `g1a`. Au-delà de 25 groupes, les options sont réparties sur plusieurs menus (125 groupes au maximum).

#### `/salle`
`/salle <subcommand> <...args>`

- `/salle edt <nom> [date] [semaine]` : Affiche l'emploi du temps d'une salle pour le jour donné (par défaut aujourd'hui), ou pour toute la semaine contenant ce jour si `semaine` est activé. Le nom de la salle est proposé en autocomplétion.
- `/salle libres [heure] [date]` : Liste les salles libres à l'heure donnée (par défaut maintenant), avec l'heure jusqu'à laquelle elles restent libres, ainsi que les salles occupées.

Les réponses ne sont visibles que par l'utilisateur qui lance la commande. Les salles se configurent dans l'onglet **Salles** de l'interface web : on y colle l'URL ICalendar générée par ADE pour la salle, les dates étant remplacées automatiquement par `START` et `END`.

Comme toute commande, `/salle` n'est utilisable par défaut que par les administrateurs : pour l'ouvrir à tous les membres, accordez-la au rôle `@everyone` dans l'onglet **Permissions**.

#### `/abonnement`
Reçoit l'emploi du temps de son groupe en message privé.

- `/abonnement activer [groupe] [quotidien] [hebdomadaire] [changements]` : s'abonne au groupe indiqué ou, à défaut, aux groupes correspondant à ses rôles. Par défaut, on reçoit les trois envois : l'emploi du temps du lendemain (18h, du dimanche au jeudi), celui de la semaine suivante (dimanche 17h50) et les alertes de changement. Un message privé de confirmation est envoyé ; si les messages privés sont fermés, l'abonnement est refusé.
- `/abonnement desactiver [groupe]` : se désabonne d'un groupe, ou de tous.
- Depuis les messages privés : chaque MP du bot porte les boutons **« Ne plus suivre <groupe> »** et **« Se désabonner de tout »**. Ils fonctionnent sans passer par le serveur.
- En quittant le serveur, on est désabonné automatiquement.
- `/abonnement statut` : affiche son abonnement.

Seuls les envois automatiques partent en message privé : `/send_edt_day` et `/send_edt_week` ne postent que dans les salons. Les alertes de changement nécessitent la détection activée (voir ci-dessous). Pour ouvrir la commande à tous les membres, accordez `/abonnement` au rôle `@everyone` dans l'onglet **Permissions**.

#### `/detection`
- `/detection lancer` : vérifie immédiatement les emplois du temps de tous les groupes, même si la détection automatique est désactivée, et détaille le résultat de chaque groupe.
- `/detection statut` : affiche les réglages et la dernière vérification de chaque groupe.

### Détection des changements d'emploi du temps
Le bot peut prévenir chaque groupe quand son emploi du temps change (cours ajouté, annulé, déplacé, changement de salle ou d'enseignant). Cette option s'active dans l'onglet **Paramètres** de l'interface web (`/config gui`), où l'on règle aussi la période surveillée (7 jours par défaut) et la mention du rôle du groupe.

Les emplois du temps sont vérifiés toutes les 30 minutes entre 7h et 21h30 (heure de Paris). Les changements sont postés dans le salon du groupe. La fréquence peut être modifiée avec la variable d'environnement optionnelle `WATCH_CRON` (expression cron).

### Bac à sable (instance de test)
Pour tester le bot sans dépendre d'ADE, une instance peut utiliser des emplois du temps virtuels, modifiables à volonté. Cette option ne doit être activée que sur une instance de test, avec `SANDBOX_ENABLED=true` dans le `.env`.

Un onglet **Bac à sable** apparaît alors dans l'interface web. On y crée des calendriers et on y ajoute, modifie ou supprime des cours (le bouton « Semaine type » remplit la semaine en cours). Pour qu'un groupe ou une salle utilise un calendrier virtuel, mettez `sandbox://<nom>` comme URL dans l'onglet **Emplois du temps** ou **Salles**. Toutes les commandes et tâches du bot l'utilisent alors à la place d'ADE.

Pour réutiliser un calendrier les semaines suivantes, les flèches avancent ou reculent tous ses cours d'une semaine, et « Amener à cette semaine » décale le calendrier pour que sa première semaine devienne la semaine en cours (la suivante le week-end). Les jours et horaires sont conservés, ainsi que les identifiants des cours : si la détection tourne, le décalage apparaît comme des cours déplacés. Lancez donc la détection juste après pour repartir d'une nouvelle référence.

Pour tester la détection des changements : activez-la dans **Paramètres**, cliquez sur « Lancer la détection maintenant » une première fois pour enregistrer la référence, modifiez les cours, enregistrez, puis relancez la détection : les changements sont postés dans le salon du groupe.

Les calendriers virtuels sont stockés dans `data/sandbox.json` et sont communs à tous les serveurs de l'instance.

### Selecteurs de groupe
Le bot utilise des sélecteurs pour déterminer quels utilisateurs doivent recevoir un rôle spécifique. Les sélecteurs doivent être au format suivant : 
```
| Opérateur | Signification                    |
|-----------|----------------------------------|
|   `&&`    | ET (les deux rôles requis)       |
|   `||`    | OU (l'un ou l'autre)             |
|   `!`     | NON (n'a pas ce rôle)            |
|   `( )`   | groupement, pour forcer un ordre |
```
**Exemples :**
- `@Grp1 && @Grp2` → membres ayant Grp1 **et** Grp2
- `@Grp1 || @Grp3` → membres ayant Grp1 **ou** Grp3
- `!@Grp4` → membres n'ayant **pas** Grp4
- `(@Grp1 && @Grp2) || !@Grp4` → (Grp1 et Grp2) ou pas Grp4

Pour insérer un rôle dans le champ `target`, tapez `@` suivi du nom et sélectionnez la suggestion proposée par Discord — ne pas taper le nom du rôle en texte libre, il ne sera pas reconnu.
### Format de configuration des emplois du temps
Le bot attend un fichier YAML pour la configuration des emplois du temps. Le format attendu est le suivant :

```yaml
groups:
  group_name:
    channel: "channel_id"
    role: "role_id"
    edturl: "url_to_edt_file"
  another_group:
    channel: "channel_id"
    role: "role_id"
    edturl: "url_to_edt_file"
```

L'url de l'emploi du temps doit etre un lien direct pour un calendrier au format ICS de l'université Claude Bernard Lyon 1. 
Pour obtenir ce lien, il faut se rendre sur le site de l'université (https://edt.univ-lyon1.fr/direct), se placer sur le calendrier de son groupe, puis cliquer sur l'icône "Exporter" (en bas à gauche), selectionner "ICalendar (Outlook/Mozilla/Google Calendar/ICal)", et enfin, cliquer sur Générer URL. Une fois le lien généré, il faut le copier et le coller dans le champ `edturl` du fichier YAML, en remplaçant dans l'url la premiere date par `START`, et la dernière date par `END`. Par exemple, si l'url générée est :
```
https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=6163&projectId=1&calType=ical&firstDate=2026-08-18&lastDate=2027-08-01
```
Il faut la modifier pour obtenir :
```
https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=6163&projectId=1&calType=ical&firstDate=START&lastDate=END
```

## Développement
Les fichiers sont répartis dans les dossiers suivants :
```
.
├── bot --> Contient le code source du bot
├── docker-compose.yml --> Contient la configuration pour lancer le bot et l'interface web avec Docker
├── LICENSE --> Contient la licence du projet
├── NOTICE --> Contient les informations légales du projet
├── README.md --> Contient la documentation du projet
├── shared --> Contient le code partagé entre le bot et l'interface web
└── web --> Contient le code source de l'interface web
```

L'interface web est développée en TypeScript et utilise le framework [Vue.js](https://vuejs.org/). Elle est construite avec [Vite](https://vitejs.dev/) et utilise [PrimeVue](https://www.primefaces.org/primevue/) pour les composants UI.

Le bot est développé en TypeScript et utilise la librairie [discord.js](https://discord.js.org/#/).

Pour lancer le bot et l'interface web en local, il est nécessaire d'avoir [Node.js](https://nodejs.org/) et [Docker](https://www.docker.com/) installés sur votre machine. Ensuite, vous pouvez exécuter la commande suivante dans le terminal à la racine du projet :
```
docker-compose up
```

Avant de pousser, lancez la CI en local : `scripts/ci-local.sh` rejoue la pipeline GitHub (`npm ci`, typecheck, tests, build des trois projets) sur le dernier commit, sous Node 24 en conteneur et avec un cache npm vide. Les modifications non committées ne sont pas prises en compte.

Les pulls request doivent faites sur des branches `feat/<nom_de_la_fonctionnalité>` et les issues doivent etre créées sur le dépôt GitHub du projet.

## License
Ce projet est sous licence Apache 2.0. Pour plus d'informations, veuillez consulter le fichier [LICENSE](LICENSE) et [NOTICE](NOTICE).