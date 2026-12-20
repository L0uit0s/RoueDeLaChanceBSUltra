# 🎡 Roue de la chance

Site statique (HTML / CSS / JavaScript, sans dépendance) : une roue entièrement personnalisable.

## Fonctionnalités

- Nombre de récompenses illimité (minimum 2), nom et couleur au choix
- Probabilité réglable pour chaque lot (un lot à 0 % ne sort jamais)
- Boutons « Répartir équitablement » et « Ramener à 100 % »
- Animation de rotation fluide, pointeur qui claque, ampoules clignotantes, confettis
- Sons générés par le navigateur (whoosh, tic-tic des secteurs, fanfare), désactivables
- Option : retirer le lot gagné de la roue
- Test intégré : simule 10 000 tirages et compare le résultat aux pourcentages
- Réglages sauvegardés dans le navigateur (localStorage)

## Comment les pourcentages fonctionnent

À chaque clic, le gagnant est tiré au sort **avant** l'animation, par un tirage pondéré
(`crypto.getRandomValues`) : la chance d'un lot = son poids ÷ somme des poids.
La roue est ensuite animée pour s'arrêter exactement dans le secteur du gagnant.
La taille visuelle des parts n'influence donc jamais le résultat.

## Publier sur GitHub Pages

1. Crée un dépôt GitHub et envoie-y `index.html`, `style.css`, `script.js` (et ce README).
2. Dans le dépôt : **Settings → Pages**.
3. Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
4. Après une minute, le site est en ligne sur `https://<ton-pseudo>.github.io/<nom-du-depot>/`.
