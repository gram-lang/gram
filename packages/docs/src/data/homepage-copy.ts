export interface HomepageCopy {
	heroTitle: string;
	heroSubtitle: string;
	heroDescription: string;
	metaDescription: string;
	heroGetStarted: string;
	heroPlayground: string;

	recipeFileName: string;
	recipeTitle: string;
	recipeCode: string;

	whyGram: string;
	whyGramDesc: string;
	learnMore: string;
	philosophy: Array<{
		title: string;
		icon: string;
		details: string;
		link: string;
	}>;
	cooklangNote: {
		prompt: string;
		linkLabel: string;
		href: string;
	};

	discoverGram: string;
	discoverDesc: string;

	tabNutritionTitle: string;
	tabNutritionDesc: string;
	tabNutritionLink: string;
	tabScheduleTitle: string;
	tabScheduleDesc: string;
	tabScheduleLink: string;
	tabScaleTitle: string;
	tabScaleDesc: string;
	tabScaleLink: string;
	tabModulesTitle: string;
	tabModulesDesc: string;
	tabModulesLink: string;
	tryPlaygroundBtn: string;
	openInPlayground: string;

	tabInput: string;
	tabOutput: string;

	nutritionFileName: string;
	nutritionTitle: string;
	nutritionInput: string;
	nutritionOutput: string;
	nutritionDb: string;
	scheduleFileName: string;
	scheduleInput: string;
	scheduleOutput: string;
	scaleFileName: string;
	scaleTitle: string;
	scaleInput: string;
	scaleOutput: string;
	scaleDb: string;
	modulesFileName: string;
	modulesTitle: string;
	modulesBaseFileName: string;
	modulesBaseCode: string;
	modulesCurdFileName: string;
	modulesInput: string;
	modulesOutput: string;

	getInvolved: string;
	readBookTitle: string;
	readBookDesc: string;
	readBookLink: string;

	contributeTitle: string;
	contributeDesc: string;
	contributeLink: string;
	communityNote: {
		prompt: string;
		discordLabel: string;
		discordHref: string;
		conjunction: string;
		redditLabel: string;
		redditHref: string;
		suffix: string;
	};

	tryTitle: string;
	tryDesc: string;
}

export const homepageCopy: Record<"en" | "fr", HomepageCopy> = {
	en: {
		heroTitle: "Gram",
		heroSubtitle: "Code your recipes.",
		heroDescription:
			"An open-source recipe DSL (GPL-3.0) for developers who cook and anyone building culinary tools. Keep your recipes in plain text with no proprietary app. Gram compiles your .gram files into structured, deterministic JSON.",
		metaDescription:
			"Code your recipes. An open-source plain-text recipe DSL that compiles .gram files into structured, deterministic JSON.",
		heroGetStarted: "Get started",
		heroPlayground: "Try in browser",

		recipeFileName: "lemon-curd.gram",
		recipeTitle: "Lemon Curd",
		recipeCode: `## Lemon Curd

[Mix] Whisk the @lemon juice{1/2 cup}<@lemons{3}, @eggs{3}, and @sugar{120% @&lemon juice} in a #saucepan{}. ->&base

[Cook] Heat the &base to ^{180°F} over medium-low heat for ~{5min}, until ={thickened}.

[Emulsify] Remove from heat and blend in the @butter{120 g}(cold, cubed). Chill for ~_fridge{2h}.`,

		whyGram: "Design philosophy",
		whyGramDesc:
			"A plain-text recipe book you own, structured enough to adapt, schedule, and power real kitchen tools.",
		learnMore: "Learn more",
		philosophy: [
			{
				title: "Plain text & Git",
				icon: "document",
				details:
					"No cloud, no account, and no proprietary database. Recipes stay readable text files you own, version with Git, and edit anywhere.",
				link: "/docs/explanation/philosophy",
			},
			{
				title: "Deterministic calculations",
				icon: "setting",
				details:
					"Baker's percentages, unit ratios, intermediate references, and unit conversions are resolved at compile time, offline and without guesswork.",
				link: "/docs/explanation/scaling",
			},
			{
				title: "Modular recipes",
				icon: "code-branch",
				details:
					"Keep base recipes (doughs, stocks, sauces) in their own files and import them with @use. Gram resolves dependencies, scales yields, and merges shopping lists.",
				link: "/docs/how-to/organize-modular-recipes",
			},
			{
				title: "Backward scheduling (ALAP)",
				icon: "clock",
				details:
					"Separate active work from passive time (resting, fermenting, slow baking). Working backward from your serving time, Gram groups steps into kitchen visits and produces a day-by-day run sheet.",
				link: "/docs/explanation/alap-scheduling",
			},
			{
				title: "Editor & LSP support",
				icon: "laptop",
				details:
					"A standalone Language Server (LSP) for diagnostics, autocomplete, and hover info, with extensions for VS Code / Open VSX (with live preview) and Zed, plus tree-sitter support for Neovim and Helix.",
				link: "/docs/reference/tooling/editors",
			},
			{
				title: "Command-line interface",
				icon: "rocket",
				details:
					"Check, format, compile, scale, diff, plan, and cook from the terminal. Works offline on Node.js and Bun, with optional BYOK commands for importing web recipes.",
				link: "/docs/reference/tooling/cli",
			},
		],
		cooklangNote: {
			prompt: "Coming from Cooklang?",
			linkLabel: "See how Gram differs",
			href: "/docs/explanation/design-decisions/#how-gram-differs-from-cooklang",
		},

		discoverGram: "Gram in practice",
		discoverDesc:
			"What a .gram file gives you in practice, as a readable view or as compiled JSON.",

		tabNutritionTitle: "Database & nutrition",
		tabNutritionDesc:
			"Standardize measurements and calculate nutrition using a local database generated automatically from your workspace.",
		tabNutritionLink: "/docs/how-to/manage-database/",
		tabScheduleTitle: "Your plan, computed (ALAP)",
		tabScheduleDesc:
			"Gram computes your schedule from the durations you write: working backward from the service, as late as possible, it works out the days, the visits to the kitchen and what to take out.",
		tabScheduleLink: "/docs/explanation/alap-scheduling",
		tabScaleTitle: "Relative quantities & baker's math",
		tabScaleDesc:
			"Express ingredients as percentages or ratios of another ingredient, and mark a base mass (@*) for baker's percentages. Change one weight and the compiler recalculates the rest.",
		tabScaleLink: "/docs/how-to/scale-recipes/",
		tabModulesTitle: "Modular recipes",
		tabModulesDesc:
			"Import shared base preparations with @use. Gram resolves dependencies, inlines preparation steps into the recipe, and scales quantities automatically.",
		tabModulesLink: "/docs/how-to/organize-modular-recipes",
		tryPlaygroundBtn: "Try it in the Playground",
		openInPlayground: "Open in Playground",

		tabInput: "Gram source",
		tabOutput: "Compiled JSON",

		nutritionFileName: "chantilly.gram",
		nutritionTitle: "Chantilly Cream",
		nutritionInput: `---\nportions: 4\n---\n\n## Chantilly Cream\n\n[Whisk] The @heavy cream{1 cup} and @powdered sugar{2 tbsp} until ={soft peaks} form.\n\n[Fold] Gently incorporate the @vanilla extract{1 tsp}.`,
		nutritionDb: `heavy-cream:
  name: Heavy Cream
  aliases: [heavy cream]
  physical:
    density: 1.0
  nutrition:
    calories: 340
    fat: 36
    sat_fat: 23
    carbs: 2.8
    sugar: 2.8
    fiber: 0
    protein: 2.1
    sodium: 27

powdered-sugar:
  name: Powdered Sugar
  aliases: [powdered sugar]
  physical:
    density: 0.51
  nutrition:
    calories: 389
    fat: 0
    sat_fat: 0
    carbs: 99.8
    sugar: 97.8
    fiber: 0
    protein: 0
    sodium: 2

vanilla-extract:
  name: Vanilla Extract
  aliases: [vanilla extract]
  physical:
    density: 0.81
  nutrition:
    calories: 288
    fat: 0.1
    sat_fat: 0
    carbs: 12.6
    sugar: 12.6
    fiber: 0
    protein: 0.1
    sodium: 9`,
		nutritionOutput: `{
  "shopping_list": [
    {
      "id": "heavy-cream",
      "name": "Heavy Cream",
      "qty": 1,
      "unit": "cup",
      "normalizedMass": 236.59,
      "conversionMethod": "estimate"
    },
    {
      "id": "powdered-sugar",
      "name": "Powdered Sugar",
      "qty": 2,
      "unit": "tbsp",
      "normalizedMass": 15.08,
      "conversionMethod": "estimate"
    },
    {
      "id": "vanilla-extract",
      "name": "Vanilla Extract",
      "qty": 1,
      "unit": "tsp",
      "normalizedMass": 3.99,
      "conversionMethod": "estimate"
    }
  ],
  "metrics": {
    "nutrition": {
      "portions": 4,
      "coverage": 1,
      "perPortion": { "calories": 219, "fat": 21.3, "carbs": 5.5, "protein": 1.2 }
    }
  }
}`,

		scheduleFileName: "gravlax.gram",
		scheduleInput: `---\ntitle: Gravlax\n---\n\n## Cure ->&gravlax ~{-1d}\n\n[Cure] Rub the @salmon fillet{500g} with @salt{40g}, @sugar{40g} and @dill{20g} for ~{5min}, then wrap it tightly.\n\n[Rest] Refrigerate for ~_fridge{24-48h}.\n\n## Slice\n\n[Slice] Rinse the &gravlax, pat it dry and slice it thinly (~{5min}).\n\n[Rest] Let it rest for ~_{10min} before serving.`,
		scheduleOutput: `{
  "serveAt": "2026-11-21T20:00",
  "timeZone": "Europe/Paris",
  "recipes": [
    {
      "title": "Gravlax",
      "days": [
        {
          "date": "2026-11-20",
          "visits": [
            {
              "startLocal": "2026-11-20T19:36",
              "endLocal": "2026-11-20T19:45",
              "sections": [0]
            }
          ],
          "threads": [
            {
              "visit": 0,
              "track": "fridge",
              "fromLocal": "2026-11-20T19:45",
              "toLocal": "2026-11-21T19:45",
              "range": { "min": 1440, "max": 2880 }
            }
          ]
        },
        {
          "date": "2026-11-21",
          "visits": [
            {
              "startLocal": "2026-11-21T19:44",
              "endLocal": "2026-11-21T19:50",
              "sections": [1]
            }
          ],
          "threads": [
            {
              "visit": 0,
              "fromLocal": "2026-11-21T19:50",
              "toLocal": "2026-11-21T20:00"
            }
          ]
        }
      ],
      "totalWork": 15
    }
  ]
}`,

		scaleFileName: "country-loaf.gram",
		scaleTitle: "Country Loaf",
		scaleInput: `## Country Loaf\n\n[Mix] The @*bread flour{500g}, @water{70% @&bread flour}, @levain{20% @&bread flour}, @salt{2% @&bread flour}, and @rosemary{1 sprig / 250g @&bread flour}.`,
		scaleDb: `bread-flour:
  name: Bread Flour
  aliases: [bread flour]
  physical:
    density: 0.6
  nutrition:
    calories: 361
    carbs: 72.5
    protein: 12.7
    fat: 1.5
    sugar: 0.3
    sat_fat: 0.2
    fiber: 2.4
    sodium: 2

water:
  name: Water
  physical:
    density: 1.0
  nutrition:
    calories: 0
    carbs: 0
    protein: 0
    fat: 0
    sodium: 4

salt:
  name: Salt
  physical:
    density: 1.2
  nutrition:
    calories: 0
    carbs: 0
    protein: 0
    fat: 0
    sodium: 38758

levain:
  name: Levain
  physical:
    density: 0.85
  nutrition:
    calories: 180
    carbs: 36
    protein: 6.5
    fat: 0.8
    fiber: 1.4
    sodium: 2

rosemary:
  name: Rosemary
  physical:
    unit_weight: 2
  nutrition:
    calories: 131
    carbs: 20.7
    protein: 3.3
    fat: 5.9
    fiber: 14.1
    sodium: 26`,
		scaleOutput: `{
  "shopping_list": [
    {
      "id": "bread-flour",
      "modifiers": ["bakers_percentage"],
      "qty": 500,
      "unit": "g",
      "normalizedMass": 500,
      "isEstimate": false,
      "bakersPercentage": 100
    },
    {
      "id": "water",
      "qty": 350,
      "unit": "g",
      "normalizedMass": 350,
      "isEstimate": false,
      "bakersPercentage": 70
    },
    {
      "id": "levain",
      "qty": 100,
      "unit": "g",
      "normalizedMass": 100,
      "isEstimate": false,
      "bakersPercentage": 20
    },
    {
      "id": "salt",
      "qty": 10,
      "unit": "g",
      "normalizedMass": 10,
      "isEstimate": false,
      "bakersPercentage": 2
    },
    {
      "id": "rosemary",
      "qty": 2,
      "unit": "sprig",
      "normalizedMass": 4,
      "isEstimate": true,
      "bakersPercentage": 0.8
    }
  ]
}`,

		modulesFileName: "lemon-tart.gram",
		modulesTitle: "Lemon Tart",
		modulesBaseFileName: "bases/shortcrust.gram",
		modulesBaseCode: `---\ntitle: Shortcrust\n---\n\n## Shortcrust\n\n[Mix] Rub the @flour{250g}, @butter{125g}, @powdered sugar{90g}, and @water{35g} until smooth.`,
		modulesCurdFileName: "bases/lemon-curd.gram",
		modulesInput: `@use "./bases/shortcrust.gram" as &crust\n@use "./bases/lemon-curd.gram" as &curd\n\n## Lemon Tart\n\n[Line] The #tart ring{} with the &crust{250g}.\n\n[Bake] Blind bake for ~_oven{18min} at ^{350°F}.\n\n[Fill] Pour in the &curd.`,
		modulesOutput: `{
  "modules": [
    {
      "binding": "crust",
      "uri": "/bases/shortcrust.gram",
      "scaleFactor": 0.5,
      "mode": "inline"
    },
    {
      "binding": "curd",
      "uri": "/bases/lemon-curd.gram",
      "scaleFactor": 1,
      "mode": "inline"
    }
  ],
  "sections": [
    {
      "title": "Shortcrust",
      "intermediate_preparation": "crust",
      "module": { "binding": "crust", "uri": "/bases/shortcrust.gram" },
      "ingredients": [
        { "id": "flour", "qty": 125, "unit": "g" },
        { "id": "butter", "qty": 62.5, "unit": "g" },
        { "id": "powdered-sugar", "qty": 45, "unit": "g" },
        { "id": "water", "qty": 17.5, "unit": "g" }
      ]
    },
    {
      "title": "Lemon Curd",
      "intermediate_preparation": "curd",
      "module": { "binding": "curd", "uri": "/bases/lemon-curd.gram" },
      "ingredients": [ ... ]
    },
    {
      "title": "Lemon Tart",
      "ingredients": [
        { "type": "reference", "id": "crust", "qty": 250, "unit": "g" },
        { "type": "reference", "id": "curd" }
      ]
    }
  ]
}`,

		getInvolved: "Get involved",
		readBookTitle: "Documentation",
		readBookDesc:
			"Syntax reference, compiler internals, CLI commands, and editor setup, from your first .gram file to modular workspaces.",
		readBookLink: "Read the docs",

		contributeTitle: "Contribute",
		contributeDesc:
			"Independent open-source software (GPL-3.0), self-hosted on Forgejo. Browse the source, report bugs, or open a pull request.",
		contributeLink: "View on Forgejo",
		communityNote: {
			prompt:
				"Questions, feedback, or a recipe to share? Join the conversation on",
			discordLabel: "Discord",
			discordHref: "https://discord.gg/nsCBkhjuAR",
			conjunction: "or",
			redditLabel: "r/gramlang",
			redditHref: "https://www.reddit.com/r/gramlang/",
			suffix: ".",
		},

		tryTitle: "Start a local workspace",
		tryDesc:
			"Initialize a local recipe workspace with the CLI: config file and ingredient database ready for your .gram files.",
	},
	fr: {
		heroTitle: "Gram",
		heroSubtitle: "Codez vos recettes.",
		heroDescription:
			"Un langage de recettes open-source (GPL-3.0) pour les développeurs qui cuisinent et celles et ceux qui bâtissent des outils culinaires. Gardez vos recettes en texte brut, sans app propriétaire. Gram compile vos fichiers .gram en JSON structuré et déterministe.",
		metaDescription:
			"Codez vos recettes. Un langage de recettes open-source en texte brut qui compile vos fichiers .gram en JSON structuré et déterministe.",
		heroGetStarted: "Démarrer",
		heroPlayground: "Essayer en ligne",

		recipeFileName: "cremeux-citron.gram",
		recipeTitle: "Crémeux Citron",
		recipeCode: `## Crémeux Citron

[Mélanger] Fouetter le @jus de citron{100 g}<@citrons{3}, les @œufs{3}, et le @sucre{120% @&jus de citron} dans une #casserole{}. ->&base

[Cuire] Chauffer la &base à ^{82°C} sur feu doux à moyen pendant ~{5 min}, jusqu'à ={épaississement}.

[Émulsionner] Retirer du feu et incorporer le @beurre{120 g}(froid, en dés). Réserver au frais pendant ~_frigo{2h}.`,

		whyGram: "Philosophie",
		whyGramDesc:
			"Un carnet de recettes en texte brut qui vous appartient, assez structuré pour s'adapter, se planifier et alimenter de vrais outils en cuisine.",
		learnMore: "En savoir plus",
		philosophy: [
			{
				title: "Fichiers texte & Git",
				icon: "document",
				details:
					"Ni cloud, ni compte, ni base propriétaire. Vos recettes restent des fichiers texte lisibles qui vous appartiennent, versionnés dans Git et éditables partout.",
				link: "/fr/docs/explanation/philosophy",
			},
			{
				title: "Calculs déterministes",
				icon: "setting",
				details:
					"Pourcentages du boulanger, ratios d'unités, préparations intermédiaires et conversions sont résolus à la compilation, hors-ligne et sans approximation.",
				link: "/fr/docs/explanation/scaling",
			},
			{
				title: "Recettes modulaires",
				icon: "code-branch",
				details:
					"Gardez vos préparations de base (pâtes, fonds, sauces) dans des fichiers dédiés et importez-les avec @use. Gram résout les dépendances, adapte les quantités et unifie la liste de courses.",
				link: "/fr/docs/how-to/organize-modular-recipes",
			},
			{
				title: "Rétroplanning (ALAP)",
				icon: "clock",
				details:
					"Distinguez le travail actif des temps passifs (repos, fermentation, cuisson longue). En partant de l'heure du service, Gram regroupe les étapes par passages en cuisine dans un plan de marche.",
				link: "/fr/docs/explanation/alap-scheduling",
			},
			{
				title: "Éditeurs & LSP",
				icon: "laptop",
				details:
					"Un serveur de langage (LSP) indépendant pour les diagnostics et l'autocomplétion, avec des extensions pour VS Code / Open VSX (avec aperçu en direct) et Zed, plus le support tree-sitter pour Neovim et Helix.",
				link: "/fr/docs/reference/tooling/editors",
			},
			{
				title: "Interface en ligne de commande",
				icon: "rocket",
				details:
					"Vérifiez, formatez, compilez, ajustez, comparez et planifiez depuis le terminal. Fonctionne hors-ligne sous Node.js et Bun, avec des commandes d'import optionnelles (BYOK).",
				link: "/fr/docs/reference/tooling/cli",
			},
		],
		cooklangNote: {
			prompt: "Vous connaissez déjà Cooklang ?",
			linkLabel: "Découvrez en quoi Gram diffère",
			href: "/fr/docs/explanation/design-decisions/#en-quoi-gram-diffère-de-cooklang",
		},

		discoverGram: "Gram en pratique",
		discoverDesc:
			"Ce qu'un fichier .gram permet d'obtenir en pratique, en vue lisible comme en JSON.",
		tabNutritionTitle: "Base de données & nutrition",
		tabNutritionDesc:
			"Standardisez les unités en grammes et estimez les valeurs nutritionnelles à partir d'une base locale générée depuis vos fichiers.",
		tabNutritionLink: "/fr/docs/how-to/manage-database/",
		tabScheduleTitle: "Votre planning, calculé (ALAP)",
		tabScheduleDesc:
			"Gram calcule votre planning à partir des durées que vous écrivez : à rebours depuis le service, au plus tard, il en déduit les jours, les passages en cuisine et ce qu'il faut sortir.",
		tabScheduleLink: "/fr/docs/explanation/alap-scheduling",
		tabScaleTitle: "Quantités relatives & pourcentages",
		tabScaleDesc:
			"Exprimez un ingrédient en pourcentage ou en ratio d'un autre, et marquez une base (@*) pour le pourcentage du boulanger. Modifiez un poids et le compilateur recalcule le reste.",
		tabScaleLink: "/fr/docs/how-to/scale-recipes/",
		tabModulesTitle: "Recettes modulaires",
		tabModulesDesc:
			"Importez vos préparations de base avec @use. Gram résout les dépendances, imbrique les étapes dans la recette et adapte automatiquement les quantités au besoin.",
		tabModulesLink: "/fr/docs/how-to/organize-modular-recipes",
		tryPlaygroundBtn: "Tester dans le Playground",
		openInPlayground: "Ouvrir dans le Playground",

		tabInput: "Source Gram",
		tabOutput: "JSON compilé",

		nutritionFileName: "chantilly.gram",
		nutritionTitle: "Crème Chantilly",
		nutritionInput: `---\nportions: 4\n---\n\n## Crème Chantilly\n\n[Fouetter] La @crème liquide{25 cl} et le @sucre glace{2 c.à.s} jusqu'à obtenir un ={bec d'oiseau}.\n\n[Incorporer] Ajouter délicatement l'@extrait de vanille{1 c.à.c}.`,
		nutritionDb: `creme-liquide:
  name: Crème liquide
  aliases: [crème liquide, creme liquide]
  physical:
    density: 1.0
  nutrition:
    calories: 340
    fat: 36
    sat_fat: 23
    carbs: 2.8
    sugar: 2.8
    fiber: 0
    protein: 2.1
    sodium: 27

sucre-glace:
  name: Sucre glace
  aliases: [sucre glace]
  physical:
    density: 0.51
  nutrition:
    calories: 389
    fat: 0
    sat_fat: 0
    carbs: 99.8
    sugar: 97.8
    fiber: 0
    protein: 0
    sodium: 2

extrait-de-vanille:
  name: Extrait de vanille
  aliases: [extrait de vanille]
  physical:
    density: 0.81
  nutrition:
    calories: 288
    fat: 0.1
    sat_fat: 0
    carbs: 12.6
    sugar: 12.6
    fiber: 0
    protein: 0.1
    sodium: 9`,
		nutritionOutput: `{
  "shopping_list": [
    {
      "id": "creme-liquide",
      "name": "Crème liquide",
      "qty": 25,
      "unit": "cl",
      "normalizedMass": 250,
      "conversionMethod": "estimate"
    },
    {
      "id": "sucre-glace",
      "name": "Sucre glace",
      "qty": 2,
      "unit": "c.à.s",
      "normalizedMass": 15.08,
      "conversionMethod": "estimate"
    },
    {
      "id": "extrait-de-vanille",
      "name": "Extrait de vanille",
      "qty": 1,
      "unit": "c.à.c",
      "normalizedMass": 3.99,
      "conversionMethod": "estimate"
    }
  ],
  "metrics": {
    "nutrition": {
      "portions": 4,
      "coverage": 1,
      "perPortion": { "calories": 230, "fat": 22.5, "carbs": 5.6, "protein": 1.3 }
    }
  }
}`,

		scheduleFileName: "gravlax.gram",
		scheduleInput: `---\ntitle: Gravlax\n---\n\n## Salage ->&gravlax ~{-1d}\n\n[Saler] Frotter le @filet de saumon{500g} avec le @sel{40g}, le @sucre{40g} et l'@aneth{20g} pendant ~{5min}, puis bien l'emballer.\n\n[Reposer] Réfrigérer pendant ~_frigo{24-48h}.\n\n## Découpe\n\n[Trancher] Rincer le &gravlax, l'éponger et le trancher finement (~{5min}).\n\n[Reposer] Laisser reposer ~_{10min} avant de déguster.`,
		scheduleOutput: `{
  "serveAt": "2026-11-21T20:00",
  "timeZone": "Europe/Paris",
  "recipes": [
    {
      "title": "Gravlax",
      "days": [
        {
          "date": "2026-11-20",
          "visits": [
            {
              "startLocal": "2026-11-20T19:36",
              "endLocal": "2026-11-20T19:45",
              "sections": [0]
            }
          ],
          "threads": [
            {
              "visit": 0,
              "track": "frigo",
              "fromLocal": "2026-11-20T19:45",
              "toLocal": "2026-11-21T19:45",
              "range": { "min": 1440, "max": 2880 }
            }
          ]
        },
        {
          "date": "2026-11-21",
          "visits": [
            {
              "startLocal": "2026-11-21T19:44",
              "endLocal": "2026-11-21T19:50",
              "sections": [1]
            }
          ],
          "threads": [
            {
              "visit": 0,
              "fromLocal": "2026-11-21T19:50",
              "toLocal": "2026-11-21T20:00"
            }
          ]
        }
      ],
      "totalWork": 15
    }
  ]
}`,

		scaleFileName: "pain-de-campagne.gram",
		scaleTitle: "Pain de Campagne",
		scaleInput: `## Pain de Campagne\n\n[Mélanger] La @*farine T65{500g}, l'@eau{70% @&farine T65}, le @levain{20% @&farine T65}, le @sel{2% @&farine T65}, et le @romarin{1 branche / 250g @&farine T65}.`,
		scaleDb: `farine-t65:
  name: Farine T65
  aliases: [farine T65, farine t65]
  physical:
    density: 0.6
  nutrition:
    calories: 361
    carbs: 72.5
    protein: 12.7
    fat: 1.5
    sugar: 0.3
    sat_fat: 0.2
    fiber: 2.4
    sodium: 2

eau:
  name: Eau
  physical:
    density: 1.0
  nutrition:
    calories: 0
    carbs: 0
    protein: 0
    fat: 0
    sodium: 4

sel:
  name: Sel
  physical:
    density: 1.2
  nutrition:
    calories: 0
    carbs: 0
    protein: 0
    fat: 0
    sodium: 38758

levain:
  name: Levain
  physical:
    density: 0.85
  nutrition:
    calories: 180
    carbs: 36
    protein: 6.5
    fat: 0.8
    fiber: 1.4
    sodium: 2

romarin:
  name: Romarin
  physical:
    unit_weight: 2
  nutrition:
    calories: 131
    carbs: 20.7
    protein: 3.3
    fat: 5.9
    fiber: 14.1
    sodium: 26`,
		scaleOutput: `{
  "shopping_list": [
    {
      "id": "farine-t65",
      "modifiers": ["bakers_percentage"],
      "qty": 500,
      "unit": "g",
      "normalizedMass": 500,
      "isEstimate": false,
      "bakersPercentage": 100
    },
    {
      "id": "eau",
      "qty": 350,
      "unit": "g",
      "normalizedMass": 350,
      "isEstimate": false,
      "bakersPercentage": 70
    },
    {
      "id": "levain",
      "qty": 100,
      "unit": "g",
      "normalizedMass": 100,
      "isEstimate": false,
      "bakersPercentage": 20
    },
    {
      "id": "sel",
      "qty": 10,
      "unit": "g",
      "normalizedMass": 10,
      "isEstimate": false,
      "bakersPercentage": 2
    },
    {
      "id": "romarin",
      "qty": 2,
      "unit": "branche",
      "normalizedMass": 4,
      "isEstimate": true,
      "bakersPercentage": 0.8
    }
  ]
}`,

		modulesFileName: "tarte-citron.gram",
		modulesTitle: "Tarte Citron",
		modulesBaseFileName: "bases/pate-sablee.gram",
		modulesBaseCode: `---\ntitle: Pâte Sablée\n---\n\n## Pâte Sablée\n\n[Sabler] La @farine{250g}, le @beurre{125g}, le @sucre glace{90g} et l'@eau{35g}.`,
		modulesCurdFileName: "bases/cremeux-citron.gram",
		modulesInput: `@use "./bases/pate-sablee.gram" as &pâte\n@use "./bases/cremeux-citron.gram" as &crémeux\n\n## Tarte Citron\n\n[Foncer] Le #cercle à tarte{} avec la &pâte{250g}.\n\n[Cuire à blanc] Cuire au four pendant ~_four{18min} à ^{175°C}.\n\n[Garnir] Verser le &crémeux.`,
		modulesOutput: `{
  "modules": [
    {
      "binding": "pâte",
      "uri": "/bases/pate-sablee.gram",
      "scaleFactor": 0.5,
      "mode": "inline"
    },
    {
      "binding": "crémeux",
      "uri": "/bases/cremeux-citron.gram",
      "scaleFactor": 1,
      "mode": "inline"
    }
  ],
  "sections": [
    {
      "title": "Pâte Sablée",
      "intermediate_preparation": "pâte",
      "module": { "binding": "pâte", "uri": "/bases/pate-sablee.gram" },
      "ingredients": [
        { "id": "farine", "qty": 125, "unit": "g" },
        { "id": "beurre", "qty": 62.5, "unit": "g" },
        { "id": "sucre-glace", "qty": 45, "unit": "g" },
        { "id": "eau", "qty": 17.5, "unit": "g" }
      ]
    },
    {
      "title": "Crémeux Citron",
      "intermediate_preparation": "crémeux",
      "module": { "binding": "crémeux", "uri": "/bases/cremeux-citron.gram" },
      "ingredients": [ ... ]
    },
    {
      "title": "Tarte Citron",
      "ingredients": [
        { "type": "reference", "id": "pate", "qty": 250, "unit": "g" },
        { "type": "reference", "id": "cremeux" }
      ]
    }
  ]
}`,

		getInvolved: "Aller plus loin",
		readBookTitle: "Documentation",
		readBookDesc:
			"Référence syntaxique, fonctionnement du compilateur, commandes CLI et configuration des éditeurs, de la première recette aux projets modulaires.",
		readBookLink: "Lire la documentation",

		contributeTitle: "Contribuer",
		contributeDesc:
			"Logiciel libre indépendant (GPL-3.0), auto-hébergé sur Forgejo. Le code source, les tickets et les pull requests y sont ouverts.",
		contributeLink: "Voir sur Forgejo",
		communityNote: {
			prompt:
				"Une question, un retour ou une recette à partager ? Rejoignez la discussion sur",
			discordLabel: "Discord",
			discordHref: "https://discord.gg/nsCBkhjuAR",
			conjunction: "ou",
			redditLabel: "r/gramlang",
			redditHref: "https://www.reddit.com/r/gramlang/",
			suffix: ".",
		},

		tryTitle: "Démarrer en local",
		tryDesc:
			"Initialisez un espace de travail local avec la CLI : fichier de configuration et base d'ingrédients prêts pour vos fichiers .gram.",
	},
};
