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

**Où sont les ventes iPhone ?** Dans App Store Connect. Ici, il n'y a que les ventes Wave.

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
- **Télécharger pour Excel** : toutes les lignes de la période.

| État | Ce que ça veut dire |
|---|---|
| ✔ Payé | InTouch a confirmé, l'achat est sur le compte du joueur |
| … En attente | le joueur n'a pas fini, ou InTouch n'a pas encore confirmé |
| ✕ Non abouti | le paiement n'a pas été fait |

**Un joueur dit « j'ai payé mais je n'ai rien reçu » :**
1. Cherche son **numéro Wave** ou son adresse dans la liste des paiements (les paiements d'avant le 25-12-2026 n'ont pas de numéro).
2. Pas « Payé » : clique sur **Revérifier**. Le serveur redemande à InTouch et ajoute l'achat s'il est confirmé. Tu peux cliquer plusieurs fois : un achat n'est jamais ajouté deux fois.
3. « Payé » : l'achat est bien sur son compte. Le joueur doit ouvrir le jeu avec internet et **le même compte Google**.
4. InTouch ne confirme pas : cherche la même référence (`lambji_…`) dans ton espace InTouch.

## Onglet Prix

Tu écris le prix **de l'iPhone en euros**. Le serveur calcule le prix Wave pour qu'il te reste la même somme après InTouch :

    prix payé = euros × 655,957 ÷ (1 − commission), arrondi au-dessus

Exemple : 0,99 € avec 2 % donne **665 FCFA**, et il te reste 652 FCFA.

- **0 €** : l'article n'est plus en vente.
- **Commission InTouch** : change-la ici si InTouch change son pourcentage.
- **Boutique Android ouverte**, décochée : plus aucun article en vente. Les paiements déjà commencés sont quand même suivis.
- Les prix changent tout de suite, sans redéployer. Les prix iPhone, eux, se changent dans App Store Connect.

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

**Le Magal est payant dès la première fois**, sur iPhone et sur Android. Sur Android, garde donc la **Boutique Android** ouverte quand l'Android 76 est publié : sinon personne ne peut acheter de Magal.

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
3. InTouch prévient le serveur. Le serveur **redemande toujours la confirmation à InTouch** avant d'ajouter l'achat.
4. Si le message d'InTouch se perd, le serveur vérifie tout seul pendant 2 jours.
5. Sur un téléphone Android, la page ramène le joueur dans le jeu (Android 76 et plus), ou montre le bouton **Retourner dans le jeu**.
6. Le jeu Android récupère l'achat à son ouverture, ou au retour dans le jeu (Android 76 et plus).

**Risque Google Play :** Google demande en général son propre paiement pour ces achats. Si Google le demande, décoche **Boutique Android ouverte** : la boutique disparaît du jeu Android.

## Joueurs iPhone

Dans l'application, l'iPhone paie toujours avec **Apple** (règle d'Apple). Un joueur peut aussi venir **de lui-même** sur le site, se connecter avec **Apple** et payer avec Wave : l'iPhone reçoit l'achat à l'ouverture du jeu (iOS 1.53 et plus). Ne parle jamais du site dans l'application ni sur sa page App Store.

Pour ouvrir le bouton **Se connecter avec Apple** du site, une seule fois :
1. Apple Developer > Identifiers > **+** > **Services IDs**. Description : `Lamb Ji`. Identifiant : `com.wakana.lambji.web`.
2. Ouvre-le, coche **Sign in with Apple** > **Configure**. Primary App ID : `com.wakana.lambji`. Domaine : `games-b02fa.firebaseapp.com`. Return URL : `https://games-b02fa.firebaseapp.com/__/auth/handler`.
3. Apple Developer > Keys > **+** > coche **Sign in with Apple**, choisis `com.wakana.lambji`, télécharge le fichier `.p8` et garde-le en lieu sûr.
4. Firebase > Authentication > Méthode de connexion > **Apple** : ID de service `com.wakana.lambji.web`, ton Team ID, l'ID de la clé et le contenu du `.p8`. **Enregistre.**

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
