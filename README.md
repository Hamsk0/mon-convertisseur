# Mon Convertisseur

Convertisseur de devises et de cryptomonnaies, **sans publicité**, conçu d'abord pour la **lisibilité** (personnes malvoyantes) et utilisable **hors connexion**.

C'est une application web installable (PWA) : on l'ouvre dans Chrome, puis on l'ajoute à l'écran d'accueil du téléphone. Elle s'utilise ensuite comme une vraie appli.

**Adresse du site :** https://hamsk0.github.io/mon-convertisseur/

## Devises

| Code | Nom |
|------|-----|
| EUR | Euro |
| XOF | Franc CFA (BCEAO) |
| USD | Dollar des États-Unis |
| INR | Roupie indienne |
| XMR | Monero |
| CNY | Yuan renminbi chinois |
| CHF | Franc suisse |
| ETH | Ethereum |
| GBP | Livre sterling |
| BTC | Bitcoin |

## Utilisation

1. Touchez une ligne (une devise).
2. Tapez un montant : toutes les autres lignes se recalculent aussitôt.
3. La virgule et le point sont acceptés comme séparateur décimal.
4. L'appli se souvient de la dernière devise et du dernier montant saisis.
5. Les taux s'actualisent au lancement puis toutes les 5 minutes. Le gros bouton **« Actualiser »** en bas force une actualisation.

### Choisir ses devises

L'onglet **« Mes devises »** permet de n'afficher que les devises utiles (2 au minimum) :

- **Retirer** / **Ajouter** une devise (une devise ajoutée se place à la fin) ;
- **Monter** / **Descendre** pour choisir l'ordre ;
- **Tout ajouter** pour retrouver les 10 devises.

Le choix est mémorisé sur l'appareil : le téléphone et l'ordinateur ont chacun leur liste.

## Accessibilité

- Thème sombre à fort contraste (texte blanc sur fond noir).
- Gros chiffres ; tailles en `rem` : l'appli suit la taille de police réglée sur le téléphone.
- Grandes zones tactiles (56 px minimum).
- La ligne en cours de saisie a une bordure jaune épaisse **et** l'étiquette « ✎ En saisie ».
- Compatible TalkBack : chaque champ est nommé (« Montant en euros »…), les mises à jour des taux et les problèmes de connexion sont annoncés.
- Le zoom reste toujours possible.

## Sources des taux (gratuites, sans clé)

- **Monnaies et cryptomonnaies** : [CoinGecko](https://www.coingecko.com/) (`/simple/price`), taux du marché.
- **Secours des monnaies** : taux officiel de la BCE via [Frankfurter](https://frankfurter.dev/) (un taux par jour ouvré), puis [open.er-api.com](https://open.er-api.com/).
- **Secours des cryptomonnaies** : [CoinPaprika](https://coinpaprika.com/).
- **Franc CFA** : parité fixe officielle **1 EUR = 655,957 XOF**, écrite directement dans le code.

Tout est converti en passant par l'euro. Si une source ne répond pas, l'appli garde les derniers taux connus et affiche par exemple « ⚠ Taux hors ligne du 19/12 à 14:05 ».

La date affichée est celle **des taux eux-mêmes**, pas celle du téléchargement. Les taux sont indicatifs : une banque ou un service de transfert applique son propre taux et ses frais.

## Hors connexion

- Les derniers taux sont enregistrés dans le téléphone (`localStorage`).
- Un *service worker* (`sw.js`) garde une copie des fichiers de l'appli : elle s'ouvre et convertit même sans réseau.

## Installer l'appli sur le téléphone (Android, Chrome)

1. Ouvrez **Chrome** et allez à l'adresse du site (voir plus haut).
2. Attendez que la page soit chargée (les montants s'affichent).
3. Touchez le menu **⋮** (trois points, en haut à droite).
4. Touchez **« Ajouter à l'écran d'accueil »**, puis **« Installer »**.
5. L'icône **« Convertisseur »** (deux flèches jaune et blanche sur fond noir) apparaît sur l'écran d'accueil.

## Fichiers du projet

| Fichier | Rôle |
|---------|------|
| `index.html` | Structure de la page |
| `style.css` | Apparence (thème sombre, gros texte) |
| `app.js` | Conversion, format français, récupération des taux, mémoire |
| `sw.js` | Service worker (fonctionnement hors connexion) |
| `manifest.json` | Description de l'appli installable (nom, icônes, couleurs) |
| `icons/` | Icônes 192 et 512 px (normales et « maskable ») |
| `outils/generer-icones.py` | Script qui redessine les icônes (Python, sans bibliothèque) |

Il n'y a ni framework ni étape de compilation : les fichiers du dépôt **sont** le site. Tous les chemins sont relatifs, car GitHub Pages sert le site sous `/mon-convertisseur/`.

## Tester sur l'ordinateur

Dans le dossier du projet :

```powershell
python -m http.server 8000
```

Puis ouvrez http://localhost:8000 dans Chrome.

## Mettre à jour l'appli

1. Modifiez les fichiers.
2. Dans `sw.js`, augmentez la version : `const VERSION = 'v1';` devient `'v2'` (puis `'v3'`, etc.).
3. Envoyez les modifications sur GitHub :

```powershell
git add .
git commit -m "Description de la modification"
git push
```

4. GitHub Pages republie le site en une à deux minutes.
5. Sur le téléphone : ouvrez l'appli **deux fois** (la première ouverture télécharge la nouvelle version en arrière-plan, la seconde l'affiche).

## Licence

Projet personnel, libre d'utilisation.
