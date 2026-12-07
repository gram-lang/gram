---
title: "Pourquoi Gram n'a pas (encore) de vue « Cooking for Engineers »"
date: 2026-12-07
locale: "fr"
topic: "Devlog"
description: "C'était l'une de mes premières idées pour Gram et la suggestion qui revient le plus souvent sur Reddit. Pourtant, générer automatiquement un tableau Cooking for Engineers pour n'importe quelle recette s'est révélé bien plus retors que prévu."
---

Quand j'ai commencé à travailler sur Gram, proposer une vue inspirée de *Cooking for Engineers* faisait partie de mes tout premiers objectifs. Et visiblement, je ne suis pas le seul à y avoir pensé : dès que je partage le projet, la suggestion revient presque systématiquement dans les commentaires.

Sur le papier, l'association paraît tellement évidente qu'on dirait que Gram a été conçu pour ça : les ingrédients sont déclarés au cœur des étapes, les préparations intermédiaires sont reliées entre elles, les durées et les températures sont typées. Il ne resterait qu'à « projeter » tout ça dans un tableau.

J'y ai cru, j'ai même bricolé plusieurs prototypes… avant de buter sur une série de murs très concrets. À ce jour, j'ai mis l'idée en pause. Voici pourquoi un format aussi brillant soit-il résiste autant à une génération automatique fiable, du moins avec Gram.

## Ce qui rend le format Cooking for Engineers si efficace

Si vous ne connaissez pas [Cooking for Engineers](https://www.cookingforengineers.com/), il s'agit d'un site de cuisine créé par Michael Chu en 2004 qui a popularisé une carte de recette tabulaire assez particulière. L'idée tient en deux axes :

- **À gauche**, chaque ligne présente un ingrédient avec sa quantité.
- **Vers la droite**, les cellules fusionnent verticalement et horizontalement pour montrer quelles actions combinent quels ingrédients, puis comment ces mélanges s'assemblent entre eux jusqu'au plat final.

Voici à quoi ressemble l'une de ces cartes emblématiques, le *Carrot Pulp Cake with Crushed Pineapples* de Michael Chu, fidèle à sa mise en page d'origine (traduit en français pour la démo) :

<style>
.cfe-article-figure {
  margin: 2rem 0;
}
.cfe-article-scroll {
  overflow-x: auto;
  padding-bottom: 0.5rem;
}
.cfe-article-caption {
  margin-top: 0.65rem;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--sl-color-gray-3);
}
.cfe-card {
  --cfe-border: #2e7d32;
  --cfe-bg: var(--sl-color-bg);
  --cfe-surface: color-mix(in srgb, #2e7d32 8%, var(--sl-color-bg));
  --cfe-warn: #d97706;
  --cfe-warn-bg: color-mix(in srgb, #d97706 14%, var(--sl-color-bg));
  --cfe-err: #dc2626;
  --cfe-err-bg: color-mix(in srgb, #dc2626 12%, var(--sl-color-bg));
  display: inline-block;
  border: 2px solid var(--cfe-border);
  background: var(--cfe-bg);
  color: var(--sl-color-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  line-height: 1.25;
}
:root[data-theme="dark"] .cfe-card {
  --cfe-border: #4caf50;
  --cfe-warn: #f59e0b;
  --cfe-err: #f87171;
}
.cfe-header {
  border-bottom: 1px solid var(--cfe-border);
  padding: 6px 12px;
  font-size: 0.85rem;
  font-weight: 600;
  text-align: center;
  background: var(--cfe-surface);
}
.cfe-grid {
  display: grid;
  position: relative;
}
.cfe-cell {
  box-sizing: border-box;
  pointer-events: none;
}
.cfe-bt { border-top: 1px solid var(--cfe-border); }
.cfe-bb { border-bottom: 1px solid var(--cfe-border); }
.cfe-bl { border-left: 1px solid var(--cfe-border); }
.cfe-br { border-right: 1px solid var(--cfe-border); }
.cfe-label {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  font-size: 0.78rem;
  z-index: 2;
}
.cfe-ing {
  justify-content: flex-start;
  padding: 0 8px;
  white-space: nowrap;
}
.cfe-act {
  justify-content: center;
  text-align: center;
  padding: 3px 6px;
  font-weight: 500;
}
.cfe-muted {
  color: var(--sl-color-gray-3);
  font-style: italic;
}
.cfe-conflict-cell {
  background: var(--cfe-err-bg);
  border: 1px dashed var(--cfe-err);
  color: var(--cfe-err);
  font-weight: 600;
}
.cfe-corridor-cell {
  background: var(--cfe-warn-bg);
}
</style>
<figure class="cfe-article-figure">
  <div class="cfe-article-scroll">
    <div class="cfe-card" role="region" aria-label="Carte Cooking for Engineers : Carrot Pulp Cake">
      <div class="cfe-header">Préchauffer le four à 175 °C (350 °F) et préparer un moule 23 × 33 cm</div>
      <div class="cfe-grid" style="grid-template-columns: 225px 58px 72px 62px 78px 60px 64px; grid-template-rows: repeat(14, 24px);">
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:1;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:5;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:6;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:2;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:3;grid-column:1;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:3;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:4;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:4;grid-column:2;"></div>
        <div class="cfe-cell cfe-bb cfe-br" style="grid-row:4;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:5;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt" style="grid-row:5;grid-column:3;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:5;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:5;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:5;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:5;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:6;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:6;grid-column:2;"></div>
        <div class="cfe-cell cfe-bb cfe-bl" style="grid-row:6;grid-column:3;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:6;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:6;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:6;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:6;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:7;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bl" style="grid-row:7;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-br" style="grid-row:7;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:7;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:7;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:7;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:7;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:8;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl" style="grid-row:8;grid-column:2;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:8;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:8;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:8;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:8;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:8;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:9;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl" style="grid-row:9;grid-column:2;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:9;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:9;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:9;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:9;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:9;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:10;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl" style="grid-row:10;grid-column:2;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:10;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:10;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:10;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:10;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:10;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:11;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl" style="grid-row:11;grid-column:2;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:11;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:11;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:11;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:11;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:11;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:12;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl" style="grid-row:12;grid-column:2;"></div>
        <div class="cfe-cell cfe-br" style="grid-row:12;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:12;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:12;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:12;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:12;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:13;grid-column:1;"></div>
        <div class="cfe-cell cfe-bb cfe-bl" style="grid-row:13;grid-column:2;"></div>
        <div class="cfe-cell cfe-bb cfe-br" style="grid-row:13;grid-column:3;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:13;grid-column:4;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:13;grid-column:5;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:13;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:13;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:14;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:14;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:14;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:14;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:14;grid-column:5;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:14;grid-column:6;"></div>
        <div class="cfe-cell cfe-bb cfe-br" style="grid-row:14;grid-column:7;"></div>
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">4 gros œufs</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;">300 g sucre blanc</div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;">100 g cassonade</div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">350 ml huile de colza</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">450 g pulpe de carotte</div>
        <div class="cfe-label cfe-ing" style="grid-row:6/7;grid-column:1/2;">225 g ananas broyé</div>
        <div class="cfe-label cfe-ing" style="grid-row:7/8;grid-column:1/2;">310 g farine</div>
        <div class="cfe-label cfe-ing" style="grid-row:8/9;grid-column:1/2;">5,75 g levure chimique</div>
        <div class="cfe-label cfe-ing" style="grid-row:9/10;grid-column:1/2;">4,6 g bicarbonate</div>
        <div class="cfe-label cfe-ing" style="grid-row:10/11;grid-column:1/2;">3 g cannelle moulue</div>
        <div class="cfe-label cfe-ing" style="grid-row:11/12;grid-column:1/2;">1,1 g muscade</div>
        <div class="cfe-label cfe-ing" style="grid-row:12/13;grid-column:1/2;">0,25 g clou de girofle</div>
        <div class="cfe-label cfe-ing" style="grid-row:13/14;grid-column:1/2;">1,5 g sel</div>
        <div class="cfe-label cfe-ing" style="grid-row:14/15;grid-column:1/2;">glaçage cream cheese</div>
        <div class="cfe-label cfe-act" style="grid-row:1/4;grid-column:2/3;">mélanger</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:3/4;">verser en filet</div>
        <div class="cfe-label cfe-act" style="grid-row:6/7;grid-column:2/3;">égoutter</div>
        <div class="cfe-label cfe-act" style="grid-row:7/14;grid-column:2/4;">tamiser</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:4/5;">mélanger</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:5/6;">cuire 175 °C<br>40 min</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:6/7;">refroidir</div>
        <div class="cfe-label cfe-act" style="grid-row:1/15;grid-column:7/8;">glacer</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">Adaptation de la carte <em>Carrot Pulp Cake</em> de Cooking for Engineers. Remarquez les formes en « L » (<em>verser en filet</em> englobe l'huile et le mélange précédent) et les conduits ouverts (la pulpe de carotte et le glaçage traversent plusieurs colonnes sans cloison interne jusqu'à leur étape d'incorporation).</figcaption>
</figure>

On comprend tout de suite pourquoi ce format fascine. En un coup d'œil, on voit ce qui se prépare en parallèle, ce qui fusionne ensemble et dans quel ordre. Pas de mur de texte, pas d'allers-retours entre une liste d'ingrédients en haut de page et des paragraphes en bas.

Mais regardez bien ce qui rend cette carte si propre : **un humain l'a dessinée à la main pour cette recette précise**. C'est d'autant plus logique pour un site web datant de 2004...

Pour y arriver, l'auteur a pris des dizaines de micro-décisions invisibles :
- il a rangé les ingrédients dans l'ordre exact qui évite tout croisement ;
- il a condensé chaque étape en deux ou trois mots (*verser en filet*, *tamiser*, *glacer*) ;
- il a résumé toute la préparation du glaçage en une seule ligne (`glaçage cream cheese`) ;
- il a placé le préchauffage et le graissage du moule dans une bannière à part, au-dessus de la grille.

Lors de mes premiers essais, j'ai d'abord résolu la partie géométrique : comment dessiner ces formes en « L » et ces conduits ouverts en CSS Grid sans bordures parasites. Sur le *Carrot Cake*, le résultat était assez bluffant. Puis j'ai branché le prototype sur de vraies recettes `.gram`, celles du [playground](/fr/play/). C'est là que ça a fait mal :D

## Ce qui coince sur des recettes réelles

À l'heure où ce post est partagé, dans le playground de Gram, il n'y a que quatre recettes d'exemple : des cannelés, des empanadas, une tarte au citron et une pizza napolitaine. Quatre recettes tout à fait ordinaires. Et pourtant, chacune met le doigt sur une limite différente.

### Des recettes qui ne sont pas des arbres propres

Une carte *Cooking for Engineers* repose sur une hypothèse géométrique forte : à chaque étape, les éléments qui fusionnent doivent se trouver **côte à côte** (sur des lignes adjacentes). En langage de graphes, la recette doit rester un arbre propre, ou du moins un graphe qu'on peut aplatir sans jamais faire se croiser deux flux.

En cuisine cependant, ça ne se passe pas toujours comme ça. Prenez les empanadas du playground : la recette comporte deux branches indépendantes (`## Pâte brisée` et `## Garniture`) qui se rejoignent au façonnage, mais le `@sel` sert à la fois dans la pâte **et** dans la garniture (`@&sel{1/2 càc}`). Pour du sel, dupliquer la ligne est une astuce facile.

Mais le problème devient vraiment bloquant dès qu'une **préparation intermédiaire** déjà transformée (un beurre infusé, un sirop, une `&base`) alimente deux branches différentes. Même en plaçant cet intermédiaire pile au milieu des deux branches, leurs colonnes entrent en collision :

<figure class="cfe-article-figure">
  <div class="cfe-article-scroll">
    <div class="cfe-card" role="region" aria-label="Exemple de collision sur une préparation intermédiaire réutilisée dans deux branches">
      <div class="cfe-header">Un intermédiaire (&amp;beurre vanillé) réutilisé dans la pâte et dans le glaçage</div>
      <div class="cfe-grid" style="grid-template-columns: 155px 95px 115px 95px; grid-template-rows: repeat(5, 28px);">
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:1;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:1;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-br" style="grid-row:1;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:2;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:2;grid-column:2;"></div>
        <div class="cfe-cell cfe-conflict-cell" style="grid-row:2/4;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:3;grid-column:1;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:3;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:4;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:4;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:1;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:2;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:3;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:4;"></div>
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">200 g farine + œufs</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;"><strong>150 g beurre</strong></div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;"><strong>1 gousse vanille</strong></div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">150 g sucre glace</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">30 ml lait</div>
        <div class="cfe-label cfe-act" style="grid-row:2/4;grid-column:2/3;">infuser<br><span class="cfe-muted">(&amp;beurre)</span></div>
        <div class="cfe-label cfe-act" style="grid-row:4/6;grid-column:2/3;">délayer</div>
        <div class="cfe-label cfe-act" style="grid-row:1/2;grid-column:3/4;">pâte</div>
        <div class="cfe-label cfe-act" style="grid-row:2/4;grid-column:3/4;color:var(--cfe-err);font-weight:700;">collision :<br>pâte + glaçage</div>
        <div class="cfe-label cfe-act" style="grid-row:4/6;grid-column:3/4;">glaçage</div>
        <div class="cfe-label cfe-act" style="grid-row:1/6;grid-column:4/5;">cuire et<br>glacer</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">Même avec le meilleur ordre de lignes possible (l'intermédiaire <code>&amp;beurre</code> placé entre les deux branches), les étapes <em>pâte</em> et <em>glaçage</em> se disputent les mêmes lignes dans la colonne 3. Dupliquer tout le sous-arbre <em>infuser</em> ferait croire qu'il faut préparer le beurre vanillé deux fois.</figcaption>
</figure>

Dupliquer un ingrédient brut fonctionne encore. Dupliquer une préparation intermédiaire déjà transformée en plusieurs étapes devient vite trompeur, et réordonner automatiquement les lignes pour minimiser les croisements reste un casse-tête dès que la recette sort d'un arbre strict.

### Les sections, les allers-retours et les imports `@use`

Deuxième difficulté : comment découper une recette qui comporte plusieurs éléments ?

Dans un entremet, une quiche ou des empanadas, la recette est découpée en sections (`## Pâte`, `## Garniture`, `## Montage`). Parfois, chaque section est une sous-recette quasi autonome qui mériterait son propre petit tableau. Parfois, on passe d'une section à l'autre pour revenir sur la première (on lance un biscuit, on commence une mousse pendant qu'il cuit, on revient au biscuit pour l'imbiber). **Comment un algorithme sait-il s'il doit générer un seul grand tableau ou plusieurs tableaux séparés ?**

Le problème se double avec les imports `@use`. Dans la tarte au citron du playground :

```gram
@use "./bases/pate-sucree.gram" as &pâte sucrée{}
```

Dans le *Carrot Cake* plus haut, Michael Chu a tranché en deux secondes : il a écrit `glaçage cream cheese` sur une seule ligne, sans détailler comment faire le glaçage. Mais dans Gram, quand quelqu'un importe une pâte sucrée, que doit faire la vue ?
- **Tout déplier dans la grille principale ?** Le tableau double de hauteur et mélange deux recettes dans le même espace.
- **Tout replier sur une seule ligne ?** On perd les étapes de la pâte si la personne comptait la préparer dans la foulée.
- **Générer un tableau par module ?** Et si le module importé n'est qu'un sirop de deux lignes ?

Un humain choisit au cas par cas selon le contexte. Un moteur générique, lui, doit trancher pour toutes les recettes sans exception.

### Les recettes longues et « l'effet couloir »

Le troisième mur m'a rappelé un vieux souvenir : c'est presque exactement le même défaut qui m'avait conduit à [abandonner le diagramme de Gantt au profit du plan de marche](/fr/blog/2026-11-19-cooking-in-visits-run-sheet/).

Une carte *Cooking for Engineers* fonctionne merveilleusement quand la majorité des colonnes introduit ou fusionne des ingrédients. Mais regardez la pizza napolitaine du playground : on réunit quatre ingrédients dès la première étape (`farine T00`, `eau`, `sel`, `levure fraîche`), puis **cinq étapes d'affilée se déroulent sans aucun nouvel ingrédient**, étalées sur deux jours :

<figure class="cfe-article-figure">
  <div class="cfe-article-scroll">
    <div class="cfe-card" role="region" aria-label="Effet couloir sur la pizza napolitaine">
      <div class="cfe-header">Pizza napolitaine : 4 ingrédients au départ, puis un long couloir d'actions et d'attentes</div>
      <div class="cfe-grid" style="grid-template-columns: 120px 66px 66px 68px 82px 68px 72px 64px 66px; grid-template-rows: repeat(6, 26px);">
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:1;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br cfe-corridor-cell" style="grid-row:1;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br cfe-corridor-cell" style="grid-row:1;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br cfe-corridor-cell" style="grid-row:1;grid-column:5;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br cfe-corridor-cell" style="grid-row:1;grid-column:6;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br cfe-corridor-cell" style="grid-row:1;grid-column:7;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:8;"></div>
        <div class="cfe-cell cfe-bt cfe-bl cfe-br" style="grid-row:1;grid-column:9;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:2;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:2;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:2;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:2;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:2;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:2;grid-column:7;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:8;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:2;grid-column:9;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:3;grid-column:1;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:2;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:3;grid-column:3;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:3;grid-column:4;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:3;grid-column:5;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:3;grid-column:6;"></div>
        <div class="cfe-cell cfe-bl cfe-br cfe-corridor-cell" style="grid-row:3;grid-column:7;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:8;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:3;grid-column:9;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:4;grid-column:1;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:4;grid-column:2;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br cfe-corridor-cell" style="grid-row:4;grid-column:3;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br cfe-corridor-cell" style="grid-row:4;grid-column:4;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br cfe-corridor-cell" style="grid-row:4;grid-column:5;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br cfe-corridor-cell" style="grid-row:4;grid-column:6;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br cfe-corridor-cell" style="grid-row:4;grid-column:7;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:8;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:4;grid-column:9;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:5;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:5;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:5;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:5;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:5;grid-column:5;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:5;grid-column:6;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:5;grid-column:7;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:5;grid-column:8;"></div>
        <div class="cfe-cell cfe-bl cfe-br" style="grid-row:5;grid-column:9;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl cfe-br" style="grid-row:6;grid-column:1;"></div>
        <div class="cfe-cell cfe-bt cfe-bb cfe-bl" style="grid-row:6;grid-column:2;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:6;grid-column:3;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:6;grid-column:4;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:6;grid-column:5;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:6;grid-column:6;"></div>
        <div class="cfe-cell cfe-bt cfe-bb" style="grid-row:6;grid-column:7;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:6;grid-column:8;"></div>
        <div class="cfe-cell cfe-bb cfe-bl cfe-br" style="grid-row:6;grid-column:9;"></div>
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">170 g farine T00</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;">62 % eau</div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;">2,8 % sel</div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">0,6 % levure</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">80 g tomates</div>
        <div class="cfe-label cfe-ing" style="grid-row:6/7;grid-column:1/2;">85 g mozzarella…</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:2/3;">mélanger</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:3/4;">pétrir<br>10 min</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:4/5;">pointer<br>1 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:5/6;">bouler<br>frigo 24 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:6/7;">détendre<br>2 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:7/8;">four<br>450 °C</div>
        <div class="cfe-label cfe-act" style="grid-row:1/7;grid-column:8/9;">garnir</div>
        <div class="cfe-label cfe-act" style="grid-row:1/7;grid-column:9/10;">cuire<br>60-90 s</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">Sur une recette en plusieurs jours comme la pizza napolitaine, cinq colonnes consécutives (en jaune) s'étirent en couloir sans ajouter d'ingrédient, pendant que les garnitures attendent tout en bas sur toute la largeur du tableau.</figcaption>
</figure>

On retombe sur un format très large, répétitif et peu lisible sur un téléphone ou une feuille imprimée. On voit d'ailleurs au passage un autre angle mort : le préchauffage du four à 450 °C arrive le lendemain, au milieu de la recette, sans aucun ingrédient auquel se raccrocher (impossible de le remonter dans une bannière en haut comme sur le *Carrot Cake*). Sur les cannelés, c'est la même chose dès qu'on passe au repos de 24 h, au préchauffage, au graissage des moules et aux deux paliers de cuisson.

### Le texte libre et l'absence d'action structurée

Enfin, les cannelés du playground illustrent une contrainte toute simple mais redoutable : **dans une cellule étroite, on ne peut mettre que deux ou trois mots**.

Dans Gram, la balise `[Action]` en début d'étape est volontairement optionnelle. Une recette parfaitement valide peut s'écrire avec des phrases naturelles, comme l'assemblage de l'appareil à cannelés :

```gram
Verser le &lait chaud{} sur les &poudres et fouetter vigoureusement jusqu'à obtenir une pâte lisse.
```

S'il n'y a pas de `[Mélanger]` devant cette phrase, qu'affiche-t-on dans la cellule ? Tronquer au bout de 15 caractères donne du charabia. Afficher la phrase complète fait exploser la largeur de la colonne. Et à l'inverse, même avec un `[Cuire]` explicite comme sur la fin des cannelés, n'afficher que le mot « Cuire » fait disparaître l'information cruciale (*« baisser à 180 °C jusqu'à caramélisation complète »*). Dans un tableau fait main, l'auteur réécrit l'étape pour qu'elle tienne dans la case ; un compilateur ne peut pas résumer du texte libre de façon fiable sans risquer de faire disparaître un détail important.

## Un choix de conception, pas une limite technique

En prenant un peu de recul après ces prototypes, j'ai réalisé que le fond du problème n'était même pas algorithmique.

Une promesse essentielle de Gram, c'est qu'**une même recette `.gram` doit pouvoir être compilée et rendue dans n'importe quelle vue de manière prévisible** : vue recette HTML, Markdown, impression, plan de marche… Sans mauvaise surprise, et surtout sans obliger l'auteur à faire de la gymnastique mentale au moment d'écrire sa recette.

Si j'ajoutais aujourd'hui une vue *Cooking for Engineers* qui :
- fonctionne bien sur un gâteau linéaire,
- devient bancale dès qu'un ingrédient est réutilisé ou qu'une recette dure deux jours,
- ou oblige à écrire ses fichiers `.gram` d'une façon très particulière « pour que le tableau sorte proprement »,

je casserais précisément cette garantie. Un format de rendu ne doit jamais dicter comment on écrit une recette.

## En pause, mais la porte reste ouverte

Ça m'embête un peu, je dois l'admettre : comme je le disais au début, cette vue faisait partie de mes premières envies pour Gram, et je comprends parfaitement pourquoi elle revient sans cesse dans les discussions. Mais parfois, il faut savoir reconnaître qu'un format génial à la main n'est pas forcément automatisable proprement, en tout cas pas sans compromis que je ne suis pas prêt à imposer aujourd'hui.

Je garde mes prototypes de côté. Si le sujet vous passionne, que vous avez déjà réfléchi à des compromis visuels malins (découpage automatique par section, gestion propre des renvois sans croisement, affichage hybride…) ou simplement envie d'en discuter, la porte est grande ouverte sur le [dépôt Forgejo](https://git.gram-lang.org/gram-lang/gram/issues) : sans promesse de livraison, mais avec beaucoup de curiosité.
