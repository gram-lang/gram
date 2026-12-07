---
title: "Why Gram doesn't have a \"Cooking for Engineers\" view (yet)"
date: 2026-12-07
locale: "en"
topic: "Devlog"
description: "It was one of my very first ideas for Gram and the suggestion that comes up most often on Reddit. Yet automatically generating a Cooking for Engineers table for any arbitrary recipe turned out to be far trickier than expected."
---

When I first started working on Gram, offering a *Cooking for Engineers*-style view was one of my very first goals. And clearly I am not the only one who thought of it: whenever I share the project, the suggestion comes up almost every single time in the comments.

On paper, the match looks so obvious it feels like Gram was made for it: ingredients live right inside the steps, intermediate preparations link together, durations and temperatures are typed. All that's left is to "project" the recipe into a table.

I believed it too. I even built several prototypes, until I ran into a series of very real walls. For now, I have put the idea on hold. Here is why such a brilliant format resists reliable automatic generation, at least with Gram.

## What makes Cooking for Engineers so effective

If you haven't come across [Cooking for Engineers](https://www.cookingforengineers.com/), it is a cooking site created by Michael Chu in 2004 that popularized a rather distinctive tabular recipe card. The idea works along two axes:

- **On the left**, each row lists an ingredient with its quantity.
- **Moving right**, cells merge vertically and horizontally to show which actions combine which ingredients, and how those mixtures come together into the finished dish.

Here is one of its iconic cards, Michael Chu's *Carrot Pulp Cake with Crushed Pineapples*, faithful to its original layout:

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
    <div class="cfe-card" role="region" aria-label="Cooking for Engineers card: Carrot Pulp Cake">
      <div class="cfe-header">Preheat oven to 350°F and prepare 9×13 in. (23 × 33 cm) pan</div>
      <div class="cfe-grid" style="grid-template-columns: 235px 56px 76px 56px 78px 54px 58px; grid-template-rows: repeat(14, 24px);">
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
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">4 large eggs</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;">1½ cup (300 g) granulated sugar</div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;">½ cup (100 g) light brown sugar</div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">1½ cup (350 ml) canola oil</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">1 lb (450 g) carrot pulp</div>
        <div class="cfe-label cfe-ing" style="grid-row:6/7;grid-column:1/2;">8 oz (225 g) crushed pineapple</div>
        <div class="cfe-label cfe-ing" style="grid-row:7/8;grid-column:1/2;">2½ cup (310 g) all-purpose flour</div>
        <div class="cfe-label cfe-ing" style="grid-row:8/9;grid-column:1/2;">1¼ tsp (5.75 g) baking powder</div>
        <div class="cfe-label cfe-ing" style="grid-row:9/10;grid-column:1/2;">1 tsp (4.6 g) baking soda</div>
        <div class="cfe-label cfe-ing" style="grid-row:10/11;grid-column:1/2;">1¼ tsp (3 g) ground cinnamon</div>
        <div class="cfe-label cfe-ing" style="grid-row:11/12;grid-column:1/2;">½ tsp (1.1 g) nutmeg</div>
        <div class="cfe-label cfe-ing" style="grid-row:12/13;grid-column:1/2;">⅛ tsp (0.25 g) ground cloves</div>
        <div class="cfe-label cfe-ing" style="grid-row:13/14;grid-column:1/2;">¼ tsp (1.5 g) salt</div>
        <div class="cfe-label cfe-ing" style="grid-row:14/15;grid-column:1/2;">cream cheese frosting</div>
        <div class="cfe-label cfe-act" style="grid-row:1/4;grid-column:2/3;">blend</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:3/4;">drizzle while mixing</div>
        <div class="cfe-label cfe-act" style="grid-row:6/7;grid-column:2/3;">drain</div>
        <div class="cfe-label cfe-act" style="grid-row:7/14;grid-column:2/4;">sift</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:4/5;">mix</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:5/6;">bake 350°F<br>40 min.</div>
        <div class="cfe-label cfe-act" style="grid-row:1/14;grid-column:6/7;">cool</div>
        <div class="cfe-label cfe-act" style="grid-row:1/15;grid-column:7/8;">frost</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">Adaptation of Michael Chu's <em>Carrot Pulp Cake</em> card from Cooking for Engineers. Notice the L-shaped blocks (<em>drizzle while mixing</em> wraps around both the oil and the previous mix) and the open conduits (carrot pulp and frosting travel across columns without internal borders until they are folded in).</figcaption>
</figure>

It is easy to see why people love this layout. At a single glance, you can tell what happens in parallel, what merges together, and in what order. No wall of prose, no bouncing back and forth between an ingredient list at the top and paragraphs at the bottom.

Look closely, though, at why this card is so clean: **a human designed it by hand for this one recipe**. Which makes total sense for a website from 2004...

To pull it off, the author quietly made dozens of editorial decisions:
- they ordered the ingredients in the exact sequence that prevents lines from crossing;
- they condensed every step down to two or three words (*drizzle while mixing*, *sift*, *frost*);
- they collapsed an entire frosting recipe into a single row (`cream cheese frosting`);
- they pulled preheating and pan prep out into a banner above the grid.

In my early prototypes, I first solved the geometry: how to draw those L-shaped cells and open conduits in CSS Grid without stray inner borders. On the *Carrot Cake*, the result looked pretty impressive. Then I pointed the prototype at real `.gram` recipes, starting with the four examples in the [playground](/play/). That is where it started to hurt :D

## Where real recipes break the layout

At the time of writing, the Gram playground ships with just four sample recipes: cannelés, empanadas, a lemon tart, and Neapolitan pizza. Four completely ordinary recipes. Yet every single one exposes a different crack in the format.

### Recipes are not always neat trees

A *Cooking for Engineers* card relies on a strict geometric assumption: whenever ingredients or mixtures merge, they have to sit **next to each other** on adjacent rows. In graph terms, the recipe needs to stay a clean tree, or at least a graph that flattens without any two flows ever crossing.

Real cooking doesn't always cooperate. Take the playground's empanadas: the recipe has two separate branches (`## Shortcrust pastry` and `## Filling`) that meet at assembly, yet `@salt` is used in the dough **and** again in the filling (`@&salt{1/2 tsp}`). For salt, duplicating the row is easy enough.

The real wall appears as soon as an already-prepared **intermediate** (an infused butter, a syrup, a `&base`) feeds two different branches. Even if you place that intermediate right between the two branches, their downstream columns collide:

<figure class="cfe-article-figure">
  <div class="cfe-article-scroll">
    <div class="cfe-card" role="region" aria-label="Example of a collision on an intermediate preparation reused in two branches">
      <div class="cfe-header">An intermediate (&amp;vanilla butter) reused in both the batter and the glaze</div>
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
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">200 g flour + eggs</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;"><strong>150 g butter</strong></div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;"><strong>1 vanilla pod</strong></div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">150 g icing sugar</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">30 ml milk</div>
        <div class="cfe-label cfe-act" style="grid-row:2/4;grid-column:2/3;">infuse<br><span class="cfe-muted">(&amp;butter)</span></div>
        <div class="cfe-label cfe-act" style="grid-row:4/6;grid-column:2/3;">whisk</div>
        <div class="cfe-label cfe-act" style="grid-row:1/2;grid-column:3/4;">batter</div>
        <div class="cfe-label cfe-act" style="grid-row:2/4;grid-column:3/4;color:var(--cfe-err);font-weight:700;">collision:<br>batter + glaze</div>
        <div class="cfe-label cfe-act" style="grid-row:4/6;grid-column:3/4;">glaze</div>
        <div class="cfe-label cfe-act" style="grid-row:1/6;grid-column:4/5;">bake &amp;<br>glaze</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">Even with the best possible row order (the <code>&amp;butter</code> intermediate placed right between the two branches), <em>batter</em> and <em>glaze</em> fight over the same rows in column 3. Duplicating the whole <em>infuse</em> subtree would make it look like you need to infuse the butter twice.</figcaption>
</figure>

Duplicating a raw ingredient works fine. Duplicating an entire intermediate preparation that already went through multiple steps quickly becomes misleading, and automatically reordering rows to avoid crossings gets messy the moment a recipe stops being a strict tree.

### Sections, back-and-forth flows, and `@use` imports

Second snag: how do you slice a multi-component recipe?

In an entremet, a quiche, or empanadas, the recipe is split into sections (`## Dough`, `## Filling`, `## Assembly`). Sometimes each section is practically a mini-recipe that deserves its own table. Other times you jump between sections and circle back: bake a sponge, start a mousse while it bakes, come back to soak the sponge. **How does an algorithm decide whether to draw one giant table or several separate ones?**

Imports via `@use` double the dilemma. In the playground's lemon tart:

```gram
@use "./bases/shortcrust-base.gram" as &shortcrust pastry{}
```

In the *Carrot Cake* above, Michael Chu made a human judgment call: he wrote `cream cheese frosting` on a single line and left the frosting steps out. In Gram, when someone imports a pastry base, what should the renderer do?
- **Unfold everything into the main grid?** The table doubles in height and tangles two recipes together.
- **Collapse it to a single row?** You hide the pastry steps if the cook actually plans to make it from scratch right now.
- **Generate one table per module?** What if the imported file is just a two-line simple syrup?

A human decides case by case based on context. A generic renderer has to pick a rule that works for every recipe.

### Long recipes and the "corridor effect"

The third wall felt oddly familiar: it is almost the exact same flaw that pushed me to [retire the Gantt chart in favor of the run sheet](/blog/2026-11-19-cooking-in-visits-run-sheet/).

A *Cooking for Engineers* card shines when most columns introduce or merge ingredients. Now look at the playground's Neapolitan pizza: you combine four ingredients in step one (`00 flour`, `water`, `salt`, `fresh yeast`), and then **five steps in a row run without adding a single new ingredient**, stretched across two days:

<figure class="cfe-article-figure">
  <div class="cfe-article-scroll">
    <div class="cfe-card" role="region" aria-label="Corridor effect on Neapolitan pizza">
      <div class="cfe-header">Neapolitan pizza: 4 ingredients upfront, then a long corridor of actions and waits</div>
      <div class="cfe-grid" style="grid-template-columns: 118px 62px 66px 68px 82px 66px 72px 60px 66px; grid-template-rows: repeat(6, 26px);">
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
        <div class="cfe-label cfe-ing" style="grid-row:1/2;grid-column:1/2;">170 g 00 flour</div>
        <div class="cfe-label cfe-ing" style="grid-row:2/3;grid-column:1/2;">62% water</div>
        <div class="cfe-label cfe-ing" style="grid-row:3/4;grid-column:1/2;">2.8% salt</div>
        <div class="cfe-label cfe-ing" style="grid-row:4/5;grid-column:1/2;">0.6% yeast</div>
        <div class="cfe-label cfe-ing" style="grid-row:5/6;grid-column:1/2;">80 g tomatoes</div>
        <div class="cfe-label cfe-ing" style="grid-row:6/7;grid-column:1/2;">85 g mozzarella…</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:2/3;">mix</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:3/4;">knead<br>10 min</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:4/5;">proof<br>1 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:5/6;">ball<br>fridge 24 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:6/7;">relax<br>2 h</div>
        <div class="cfe-label cfe-act" style="grid-row:1/5;grid-column:7/8;">oven<br>450°C</div>
        <div class="cfe-label cfe-act" style="grid-row:1/7;grid-column:8/9;">top</div>
        <div class="cfe-label cfe-act" style="grid-row:1/7;grid-column:9/10;">bake<br>60–90 s</div>
      </div>
    </div>
  </div>
  <figcaption class="cfe-article-caption">On a multi-day recipe like Neapolitan pizza, five consecutive columns (in amber) stretch out into a corridor with no new ingredients, while the toppings sit waiting across the entire width of the bottom rows.</figcaption>
</figure>

You end up with a wide, repetitive strip that is awkward on a phone and wasteful on paper. Notice another blind spot along the way: preheating the oven to 450°C happens the next day, right in the middle of the recipe, with no ingredient to attach to (unlike the *Carrot Cake*, you cannot simply hoist it into a banner at the top). The cannelés hit the exact same wall once you reach the 24-hour rest, preheating, greasing the molds, and two-stage baking.

### Free prose and optional `[Action]` tags

Finally, the playground's cannelés highlight a deceptively simple constraint: **a narrow cell only fits two or three words**.

In Gram, the `[Action]` tag at the start of a step is intentionally optional. A completely valid recipe can be written in natural prose, like mixing the cannelé batter:

```gram
Pour the &hot milk{} over the &dry ingredients{} and whisk vigorously until smooth.
```

If there is no `[Mix]` prefix on that line, what goes inside the cell? Truncating after 15 characters produces gibberish. Printing the full sentence blows up the column width. Conversely, even when a `[Bake]` tag *is* present (as at the end of the cannelés), showing only the word "Bake" drops the crucial cue (*"lower oven to 180°C until deeply caramelized"*). On a hand-made card, the author rewrites the step to fit the box; a compiler cannot reliably summarize free prose without risking hiding an essential detail.

## A design choice, not a technical limit

Stepping back from those prototypes, I realized the core issue isn't even algorithmic.

One of Gram's central promises is that **a single `.gram` recipe compiles and renders predictably in every view** (HTML recipe, Markdown, print, run sheet) without surprises, and without forcing the author into mental gymnastics while writing.

If I shipped a *Cooking for Engineers* view today that:
- looks great on a linear cake,
- falls apart as soon as an ingredient is reused or a recipe spans two days,
- or forces people to structure their `.gram` files in a quirky way "so the table comes out right",

I would be breaking that guarantee. A rendering view should never dictate how you write a recipe.

## On hold, with the door wide open

I have to admit, it frustrates me a little: as I said at the start, this view was one of my earliest wishes for Gram, and I completely understand why it keeps coming up. Sometimes, though, you have to face the facts: a layout that is brilliant by hand is not necessarily clean to automate, at least not without compromises I am not ready to force on authors today.

I am keeping my prototypes around. If this is a problem you find fascinating, if you have thought through clever visual compromises (automatic section splitting, crossing-free references, hybrid layouts…), or if you just want to compare notes, feel free to jump in on the [Forgejo repository](https://git.gram-lang.org/gram-lang/gram/issues): no promises on shipping it, just genuine curiosity.
