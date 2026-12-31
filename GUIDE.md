# Guide : utiliser le back-end de Lamb Ji

Ce guide est pour l'utilisation de tous les jours. L'installation est dans `LISEZMOI.md`.

## Les pages

| Page | Pour qui | À quoi elle sert |
|---|---|---|
| https://api.lamb.innov.sn/admin | toi | ventes, prix, boutons du jeu, InTouch |
| https://api.lamb.innov.sn/ | retour après Wave | ramène le joueur dans le jeu |
| https://api.lamb.innov.sn/confidentialite | tout le monde, Apple | politique de confidentialité |
| https://api.lamb.innov.sn/docs | toi, un développeur | la liste de l'API (Swagger) |
| https://api.lamb.innov.sn/sante | toi | vérifier que le serveur marche : `{"ok":true}` |

**Où sont les ventes iPhone ?** Les ventes Apple sont dans App Store Connect. Ici, il y a toutes les ventes Wave, celles des iPhone du Sénégal comprises.

## Entrer dans /admin

1. Ouvre `/admin`, puis **Se connecter avec Google**.
2. Choisis une adresse écrite dans `ADMIN_EMAILS` (Dokploy > Environment).
3. « Ce compte n'est pas administrateur » : clique sur **Changer de compte**, ou ajoute l'adresse dans `ADMIN_EMAILS`, puis redéploie. Plusieurs adresses : sépare-les par des virgules.

## À faire une seule fois, avant de vendre

- [ ] Onglet **Prix** : décoche **Boutique Android ouverte** tant qu'InTouch ne répond pas et que l'Android 76 n'est pas publié. Sinon, un joueur paie et ne reçoit rien dans le jeu.
- [ ] Onglet **InTouch** : clique sur **InTouch répond-il ?** Si la réponse est non, demande à InTouch d'autoriser l'adresse IP du serveur.
- [ ] Demande à InTouch si le compte marchand peut servir pour Lamb Ji.
- [ ] Dokploy : active la sauvegarde automatique de MySQL.
- [ ] Copie `CLE_SECRETE` dans un endroit sûr.
- [ ] Quand l'Android 76 est installé et qu'InTouch répond : rouvre la boutique et fais **un vrai petit achat** pour vérifier toute la chaîne.

## Onglet Ventes

- Choisis une période : aujourd'hui, 7 jours, 30 jours, ce mois, cette année, ou deux dates.
- **Chiffre d'affaires** : ce que les joueurs ont payé. **Net après InTouch** : ce qu'il te reste, commission enlevée.
- **Type d'achat** : filtre toute la page (chiffres, graphiques, liste, Excel) sur un seul article : monde RP, sans publicité, Magal, sacs.
- **Durée** et **Actif jusqu'au** : combien de temps dure chaque achat, et sa date de fin.
- **Accès RP en cours** et **Sans pub en cours** : combien de joueurs en profitent maintenant.
- **Télécharger pour Excel** : toutes les lignes de la période.

| État | Ce que ça veut dire |
|---|---|
| ✔ Payé | InTouch a confirmé, l'achat est sur le compte du joueur |
| … En attente | le joueur n'a pas fini, ou InTouch n'a pas encore confirmé |
| ✕ Non abouti | le paiement n'a pas été fait |

**Un joueur dit « j'ai payé mais je n'ai rien reçu » :**
1. Cherche son **numéro Wave** ou son adresse dans la liste des paiements (les paiements d'avant le 25-12-2026 n'ont pas de numéro).
2. Pas « Payé » : clique sur **Retour InTouch** pour lire le message reçu d'InTouch. S'il n'y en a pas, InTouch n'a pas prévenu le serveur. Si l'argent est bien arrivé dans ton espace InTouch, clique sur **Valider** : un achat n'est jamais ajouté deux fois. (**Revérifier** ne marche que si `partner_id` est rempli dans l'onglet InTouch.)
3. « Payé » : l'achat est bien sur son compte. Le joueur doit ouvrir le jeu avec internet et **le même compte Google**.
4. InTouch ne confirme pas : cherche la même référence (`lambji_…`) dans ton espace InTouch.

## Onglet Joueurs

- **Chercher** : numéro Wave, e-mail, n° de commande ou **code joueur** (les 8 premiers signes de l'UID Firebase, affichés dans les réglages du jeu à partir d'iOS 1.55 et Android 80). Un morceau suffit : 3 caractères, 6 pour le code. Tu peux aussi cliquer sur un compte dans l'onglet Ventes.
- La fiche montre ses numéros, ses accès en cours, ses Magal et **tous ses paiements**.
- **Déplacer vers un autre compte** : le joueur a un nouvel ID (compte supprimé dans Firebase, ou il a changé de compte). Ouvre la fiche de l'**ancien** compte (numéro Wave), clique, écris le code du **nouveau**. Accès, Magal, argent et historique passent au nouveau. Vérifie d'abord que c'est bien la même personne. Le nouveau compte doit avoir ouvert le jeu au moins une fois.
- **Résilier** (Monde RP ou Sans publicité) : l'accès s'arrête tout de suite sur le serveur ; le jeu le voit à sa prochaine demande (5 minutes environ s'il est ouvert avec internet). Les paiements et le chiffre d'affaires ne changent pas : la ligne dit « Résilié le… ». **L'argent n'est pas rendu** : un remboursement se fait à la main, dans Wave ou InTouch.
- **Rétablir** : annule une résiliation faite par erreur. Le joueur retrouve le temps qui lui restait.
- Les abonnements pris avec Apple ne sont pas ici : seul le joueur peut les arrêter, dans les réglages de son iPhone.
- **L'e-mail d'un joueur iPhone peut être vide ou caché** : Apple ne le donne qu'à la première autorisation, et le joueur peut refuser. Le code joueur marche toujours. Chaque joueur est enregistré quand il se connecte au serveur, même sans achat.

## Lire les logs du jeu (Dokploy > Logs)

Chaque appel du jeu écrit une ligne `[jeu]` : appareil, appel, réponse, durée, compte (UID Firebase), détail. Cherche `[jeu] iPhone` ou `[jeu] Android`.

| Ce que tu vois | Ce que ça veut dire |
|---|---|
| seulement `/api/reglages`, jamais `/api/moi` | le jeu n'a pas de preuve de compte : il ne demande donc rien sur le joueur |
| `/api/moi -> 200 ... accès RP jusqu'au ...` | le compte est reconnu et a payé le RP |
| `/api/moi -> 200 ... accès RP non, RP à payer oui` | ce compte n'a pas payé : le joueur a peut-être payé avec un **autre compte** (Google / Apple) |
| `sans pub jusqu'au ...` | ce compte a l'achat « Sans publicité » : pas de pub, Thioumikay compris |
| `-> 401 ... preuve de compte refusée` | la connexion a expiré ou n'est pas valable |

À partir de **iOS 1.55**, la ligne `/api/reglages` dit aussi où en est la connexion : `état v1.55 connecte=1 fichier=1 preuve=1 session=1 firebase=200`. `connecte=1 fichier=0` : le fichier de réglages avait perdu le compte. `session=0` : Firebase n'a pas gardé la connexion. `firebase=400 ...` : la raison donnée par Firebase.

Les logs ne contiennent jamais le numéro Wave, l'e-mail ni la preuve de compte. Pour les couper : variable `LOGS_JEU=non`.

## Onglet Prix

Tu écris le prix **de l'iPhone en euros**. Le serveur calcule le prix Wave pour qu'il te reste la même somme après InTouch :

    prix payé = euros × 655,957 ÷ (1 − commission), arrondi au-dessus

Exemple : 0,99 € avec 2 % donne **665 FCFA**, et il te reste 652 FCFA.

- **0 €** : l'article n'est plus en vente.
- **Commission InTouch** : change-la ici si InTouch change son pourcentage.
- **Durée de « Sans publicité »** : de 1 à 366 jours (30 au départ). Elle compte pour les achats suivants ; ceux déjà payés gardent leur durée. Pense à changer le prix avec la durée. Sur iPhone hors du Sénégal, l'abonnement est celui d'Apple : sa durée ne se règle pas ici.
- **Boutique Android ouverte**, décochée : plus aucun article en vente. Les paiements déjà commencés sont quand même suivis.
- Les prix changent tout de suite, sans redéployer. Les prix iPhone, eux, se changent dans App Store Connect.

## Onglet Monde RP

Lu à partir de **Android 78** et **iOS 1.54**. L'arène reste gratuite. **Au Sénégal**, le joueur paie par Wave pour entrer dans le monde RP. Ailleurs, l'entrée est libre.

| Réglage | Effet |
|---|---|
| Monde RP payant au Sénégal | décoché : entrée libre pour tous |
| Ce que tu veux recevoir | 100 FCFA par défaut. La commission InTouch s'ajoute : le joueur paie **105 FCFA**, il te reste 103 FCFA |
| Durée de l'accès | 7 jours par défaut. Une valeur déjà enregistrée ici reste la bonne : vérifie qu'il est bien écrit 7 |
| Magal offerts | 1 par défaut, donné **une seule fois** à chaque joueur du Sénégal, même s'il réinstalle le jeu. 0 = aucun |

- L'accès ne se renouvelle pas tout seul : à la fin, le jeu redemande de payer. La carrière du joueur est gardée.
- Un nouveau prix ou une nouvelle durée ne change pas les accès déjà payés.
- Si la **Boutique Android** est fermée (onglet Prix) ou si **Tout gratuit** est coché, le monde RP est ouvert à tous : le jeu ne bloque jamais un joueur qui ne peut pas payer.

## Onglet Boutons du jeu

> Lus à partir de **iOS 1.53** et **Android 76**, à chaque lancement, au retour dans le jeu et toutes les 30 minutes. Les versions plus anciennes ne les lisent pas.

| Bouton | Effet |
|---|---|
| **Tout gratuit** | Magal gratuits et aucune pub, pour tous les joueurs. Le Thioumikay part sans pub. Les sacs d'argent restent payants |
| Boutique visible dans le jeu | montre ou cache la boutique (iPhone). Le Magal reste payant : cachée, plus personne ne peut en acheter |
| Magal payant | décoché : le Magal devient gratuit |
| Nouveaux abonnements sans pub | autorise ou arrête les nouveaux abonnements |
| Pubs qui interrompent | décoché : plus de pubs entre les combats ni de bannière. La pub du Thioumikay reste |
| Combats entre deux pubs | 2 = une pub tous les 2 combats |

**Au Sénégal, le premier Magal est offert** (onglet Monde RP), les suivants sont payants. Ailleurs, il est payant dès la première fois. Sur Android, garde donc la **Boutique Android** ouverte quand l'Android 77 est publié : sinon personne ne peut acheter de Magal.

Les abonnés restent toujours sans pub.

## Onglet InTouch

- Si InTouch change tes clés, écris les nouvelles ici et enregistre. **Pas besoin de redéployer.**
- Une case vide garde l'ancienne clé. Les clés sont chiffrées et ne sont jamais réaffichées.
- **InTouch répond-il ?** : à cliquer après chaque changement.
- **Télécharger une sauvegarde** : à garder dans un endroit privé, elle contient les adresses des joueurs.

### Mode test : simuler un achat

1. Coche **Mode test** (en haut de l'onglet InTouch), puis **Enregistrer les clés**.
2. Ouvre le jeu Android connecté avec **ton compte administrateur**, va dans la boutique, choisis un article et écris un numéro : il est accepté tout de suite, sans argent.

Ça marche même si la boutique web est fermée. Les autres joueurs ne sont pas concernés. Ces achats sont notés **✔ Test**, à 0 FCFA, et ne comptent pas dans le chiffre d'affaires. Décoche la case quand tu as fini.

### Comptes de test : vrai Wave à 1 FCFA

Onglet **InTouch** > **Comptes de test à petit prix** : écris une adresse Gmail, puis **Ajouter**. **Supprimer** remet le prix normal, tout de suite. Ce compte paie avec le vrai Wave, mais chaque article coûte le prix de test (1 FCFA, modifiable jusqu'à 500 si Wave refuse 1 FCFA). Ces paiements sont de vrais paiements : ils comptent dans les ventes. Pour ton compte administrateur, **Mode test** doit être décoché, sinon rien n'est payé.

## Comment marche un achat Wave

1. Dans le jeu Android, le joueur ouvre la boutique, choisit un article et tape son numéro Wave. Il n'a pas d'autre connexion à faire.
2. L'application Wave s'ouvre, il paie, puis il revient dans le jeu.
3. InTouch prévient le serveur (le « callback »). **C'est ce message seul qui décide** : `SUCCESSFUL` et montant suffisant, l'achat est ajouté, même si le téléphone du joueur est éteint. Le message complet est dans les journaux : `[retour InTouch]`.
4. Si le message d'InTouch se perd, la vente reste « En attente » : utilise **Valider** après avoir vérifié dans ton espace InTouch. (La vérification automatique ne tourne que si `partner_id` est rempli.)
5. Sur un téléphone Android, la page ramène le joueur dans le jeu (Android 76 et plus), ou montre le bouton **Retourner dans le jeu**.
6. Le jeu Android récupère l'achat à son ouverture, ou au retour dans le jeu (Android 76 et plus).

**Risque Google Play :** Google demande en général son propre paiement pour ces achats. Si Google le demande, décoche **Boutique Android ouverte** : la boutique disparaît du jeu Android.

## Joueurs iPhone

- **Hors du Sénégal** : le joueur paie avec **Apple**, dans le jeu.
- **Au Sénégal** : le joueur paie avec **Wave**, dans le jeu, comme sur Android (iOS 1.53 et plus). Le jeu regarde le fuseau horaire du téléphone (Africa/Dakar).
- Si **Boutique Android ouverte** est décochée, l'iPhone au Sénégal repasse à Apple.

**Risque Apple :** la règle 3.1.1 demande le paiement Apple pour ces achats. Apple peut refuser l'application ou la retirer. **Écris dans la note de vérification** que Wave est proposé au Sénégal : le cacher est plus grave et peut faire fermer le compte développeur.

## Mettre à jour le serveur

1. Envoie les fichiers changés dans le dépôt Git, ou à Dokploy comme la première fois.
2. Dokploy > ton app > **Redeploy**. Les ventes et les réglages restent dans MySQL.
3. Ouvre `/sante`.

Après un changement dans **Environment**, il faut aussi redéployer.

| Variable | À quoi elle sert |
|---|---|
| `ADMIN_EMAILS` | qui peut entrer dans `/admin` |
| `CONTACT_EMAIL` | l'adresse visible sur la page de confidentialité |
| `FIREBASE_WEB_API_KEY` | connexion Google (pas secrète) |
| `CLE_SECRETE` | chiffre les clés InTouch. Si elle change, il faut ressaisir ces clés |
| `DB_...` | accès à MySQL |

**Ne mets jamais le fichier `.env` dans Git et ne l'envoie à personne.**

## En cas de problème

| Ce que tu vois | Quoi faire |
|---|---|
| « 404 page not found » | Dokploy > Domains : hôte `api.lamb.innov.sn`, port `3000` |
| Le serveur ne démarre pas | Dokploy > Logs. Souvent MySQL : vérifie `DB_HOST`, `DB_USER`, `DB_PASSWORD` |
| La connexion Google est refusée | Firebase > Authentication > Paramètres > Domaines autorisés : `api.lamb.innov.sn` |
| « Wave ne répond pas » | `/admin` > InTouch > **InTouch répond-il ?** |
| « Trop d'essais » | un joueur a demandé 8 paiements en une heure : il attend une heure |
| La page de confidentialité est fausse | change `public/confidentialite.html`, puis redéploie |
