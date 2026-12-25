# Lamb Ji : paiement Wave dans le jeu et gestion

**Utilisation de tous les jours : voir [GUIDE.md](GUIDE.md).**

Node.js 22 + MySQL. Séparé de BTP Cloud. L'achat est ajouté quand InTouch envoie son retour (callback) avec le statut `SUCCESSFUL`.

| Adresse | Pour |
|---|---|
| `/` | le retour dans le jeu après Wave |
| `/admin` | ventes, prix, boutons du jeu, clés InTouch, sauvegarde |
| `/docs` | l'API (Swagger) |
| `/sante` | le serveur marche-t-il ? |

`/admin` et `/docs` demandent la connexion Google d'une adresse de `ADMIN_EMAILS`.

## 1. Firebase (projet games-b02fa), seulement pour la connexion Google
1. **Paramètres du projet > Général > Ajouter une application > Web** : copie `apiKey` dans `FIREBASE_WEB_API_KEY`.
2. **Authentication > Paramètres > Domaines autorisés** : ajoute `api.lamb.innov.sn`.

Firestore et la clé du compte de service ne servent plus.

## 2. Dokploy
1. Mets ce dossier dans un dépôt Git **privé** (`.env` est exclu). Create Application > ce dépôt, Build Type : **Dockerfile**.
2. **Environment** : colle le contenu du fichier `.env` après avoir rempli `FIREBASE_WEB_API_KEY` et `ADMIN_EMAILS`.
   `DB_HOST` : si MySQL est dans Dokploy, mets son **Internal Host**.
3. **Domains** : `api.lamb.innov.sn`, port **3000**, HTTPS. Le DNS doit pointer vers le serveur.
4. Une seule instance. Deploy, puis ouvre `/sante` : `{"ok":true}`.

Les tables se créent toutes seules. Les clés InTouch des variables sont enregistrées chiffrées au premier démarrage ;
tu peux ensuite retirer les lignes `INTOUCH_...` de Dokploy. **Garde `CLE_SECRETE`** dans un endroit sûr.

## 3. Avant de vendre
- `/admin` > InTouch > **InTouch répond-il ?** Si non : faire autoriser l'adresse IP du serveur.
- Confirmer avec InTouch que le compte marchand peut servir pour Lamb Ji.
- Sauvegarde automatique de MySQL dans Dokploy (Backups), vers un stockage hors du serveur.
- Un mot de passe MySQL fort, et le port 3306 fermé sur Internet.

## 4. Essais
Avec un MySQL d'essai **vide** (les tables sont vidées) : `ESSAI_DB_PORT=3306 ESSAI_DB_USER=root npm test`
