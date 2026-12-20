# 🎡 Roue de la chance

Site statique (HTML / CSS / JavaScript, sans dépendance).

## Fonctionnalités

- 9 récompenses et probabilités **fixes** (aucune modification possible depuis la page)
- Animation de rotation fluide, pointeur qui claque, ampoules clignotantes, confettis
- Sons générés par le navigateur (whoosh, tic-tic des secteurs, fanfare), désactivables
- Historique des derniers tirages
- Test intégré : simule 10 000 tirages et compare le résultat aux pourcentages

## Comment les pourcentages fonctionnent

À chaque clic, le gagnant est tiré au sort **avant** l'animation, par un tirage pondéré
(`crypto.getRandomValues`) : la chance d'un lot = son poids ÷ somme des poids.
La roue est ensuite animée pour s'arrêter exactement dans le secteur du gagnant.

## Changer les lots (côté code uniquement)

Les récompenses sont dans le tableau `REWARDS` en haut de `script.js` (le total doit faire 100).
La constante `MODE` choisit des parts proportionnelles aux chances (`'proportional'`) ou égales (`'equal'`).

## Publier sur GitHub Pages

1. Crée un dépôt GitHub et envoie-y `index.html`, `style.css`, `script.js` (et ce README).
2. Dans le dépôt : **Settings → Pages**.
3. Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
4. Après une minute, le site est en ligne sur `https://<ton-pseudo>.github.io/<nom-du-depot>/`.
