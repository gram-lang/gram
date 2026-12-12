import type { Macros } from "@gram-lang/analyzer";
import type { RunSheetScheduleRow } from "@gram-lang/renderer";

/**
 * The previews beside the JSON of the "Gram in practice" panels: pictures of
 * what the renderer shows for the recipes of `homepage-copy.ts`, drawn by
 * `Homepage.astro`. Every figure and every line here is checked against the
 * real output by `homepage-playground.test.ts`: change a recipe, and the test
 * says which line of its preview to rewrite.
 */

/**
 * A piece of a step, as the recipe view writes it. Plain text, an ingredient
 * with its quantity, a reference to a preparation, a duration or a
 * temperature (`value`), or the preparation a step yields.
 */
export type PreviewSegment =
	| string
	| {
			ingredient: string;
			qty?: string;
			prep?: string;
			/**
			 * The quantity written in the module, for an ingredient of a scaled
			 * module: shown beside the quantity it was scaled to.
			 */
			from?: string;
	  }
	| { ref: string; qty?: string }
	| { value: string }
	| { yields: string };

export interface PreviewStep {
	action: string;
	text: PreviewSegment[];
}

export interface PreviewSection {
	title: string;
	/** The module file the section comes from, for an imported base. */
	file?: string;
	/** The scale factor of the module, when it is not 1. */
	scale?: number;
	/**
	 * Shown folded, as its header and step count: an imported base the page
	 * already shows, that the composition takes as is.
	 */
	collapsed?: boolean;
	steps: PreviewStep[];
}

export interface PreviewScaleRow {
	/** The ingredient name, as the database spells it (case aside). */
	name: string;
	/** The quantity and its unit, as a cook reads them ("2 sprigs"). */
	qty: string;
	/** The ratio written in the source, when there is one. */
	ratio?: string;
	bakersPercentage: number;
	/** The mass behind the percentage is an estimate (a unit weight). */
	estimate?: boolean;
	/** The base mass (`@*`) the percentages are taken from. */
	reference?: boolean;
}

export interface PreviewNutritionIngredient {
	/** The ingredient name, as the database spells it (case aside). */
	name: string;
	/** The quantity as written in the source. */
	written: string;
	/** The standardized mass in grams, rounded to one decimal. */
	mass: number;
}

export interface HomepagePreviews {
	modules: {
		label: string;
		/** The step count of a folded section, by plural category. */
		stepCount: { one: string; other: string };
		sections: PreviewSection[];
	};
	schedule: {
		title: string;
		subtitle: string;
		summary: string;
		/**
		 * The schedule at the top of the run sheet, row for row. The renderer
		 * keeps a number and its unit together with a no-break space (`\u00a0`).
		 */
		rows: RunSheetScheduleRow[];
	};
	scale: {
		caption: string;
		columns: [string, string];
		rows: PreviewScaleRow[];
	};
	nutrition: {
		ingredients: PreviewNutritionIngredient[];
		per100g: Macros;
		perPortion: Macros;
	};
}

export const homepagePreviews: Record<"en" | "fr", HomepagePreviews> = {
	en: {
		modules: {
			label: "Composed modular recipe",
			stepCount: { one: "{n} step", other: "{n} steps" },
			sections: [
				{
					title: "Shortcrust",
					file: "bases/shortcrust.gram",
					scale: 0.5,
					steps: [
						{
							action: "Mix",
							text: [
								"Rub the ",
								{ ingredient: "flour", qty: "125 g", from: "250 g" },
								", ",
								{ ingredient: "butter", qty: "62.5 g", from: "125 g" },
								", ",
								{ ingredient: "powdered sugar", qty: "45 g", from: "90 g" },
								", and ",
								{ ingredient: "water", qty: "17.5 g", from: "35 g" },
								" until smooth.",
							],
						},
					],
				},
				{
					title: "Lemon Curd",
					file: "bases/lemon-curd.gram",
					collapsed: true,
					steps: [
						{
							action: "Mix",
							text: [
								"Whisk the ",
								{ ingredient: "lemon juice", qty: "1/2 cup, ≈121.8 g" },
								", ",
								{ ingredient: "eggs", qty: "3, ≈150 g" },
								", and ",
								{ ingredient: "sugar", qty: "146 g" },
								" in a saucepan. ",
								{ yields: "base" },
							],
						},
						{
							action: "Cook",
							text: [
								"Heat the ",
								{ ref: "base" },
								" to ",
								{ value: "180 °F" },
								" over medium-low heat for ",
								{ value: "5 min" },
								", until thickened.",
							],
						},
						{
							action: "Emulsify",
							text: [
								"Remove from heat and blend in the ",
								{ ingredient: "butter", qty: "120 g", prep: "cold, cubed" },
								". Chill for ",
								{ value: "2 h" },
								".",
							],
						},
					],
				},
				{
					title: "Lemon Tart",
					steps: [
						{
							action: "Line",
							text: [
								"The tart ring with the ",
								{ ref: "crust", qty: "250 g" },
								".",
							],
						},
						{
							action: "Bake",
							text: [
								"Blind bake for ",
								{ value: "18 min" },
								" at ",
								{ value: "350 °F" },
								".",
							],
						},
						{
							action: "Fill",
							text: ["Pour in the ", { ref: "curd" }, "."],
						},
					],
				},
			],
		},
		schedule: {
			title: "Gravlax",
			subtitle: "For Saturday, November 21 at 20:00",
			summary: "2 days · 2 visits to the kitchen · 15\u00a0min of work in all",
			rows: [
				{ kind: "visit", day: "FRI 20", time: "19:35 – 19:45", text: "Cure" },
				{ kind: "thread", text: "Cure: Fridge 1–2\u00a0d" },
				{ kind: "visit", day: "SAT 21", time: "19:45 – 19:50", text: "Slice" },
				{ kind: "thread", text: "Slice: Rest 10\u00a0min" },
				{ kind: "serve", time: "20:00", text: "Serve" },
			],
		},
		scale: {
			caption: "Relative quantities and baker's percentages for the recipe",
			columns: ["Ingredient and quantity", "Baker's percentage"],
			rows: [
				{
					name: "Bread flour",
					qty: "500 g",
					bakersPercentage: 100,
					reference: true,
				},
				{ name: "Water", qty: "350 g", bakersPercentage: 70 },
				{ name: "Levain", qty: "100 g", bakersPercentage: 20 },
				{ name: "Salt", qty: "10 g", bakersPercentage: 2 },
				{
					name: "Rosemary",
					qty: "2 sprigs",
					ratio: "1 / 250 g",
					bakersPercentage: 0.8,
					estimate: true,
				},
			],
		},
		nutrition: {
			ingredients: [
				{ name: "heavy cream", written: "1 cup", mass: 236.6 },
				{ name: "powdered sugar", written: "2 tbsp", mass: 15.1 },
				{ name: "vanilla extract", written: "1 tsp", mass: 4 },
			],
			per100g: {
				calories: 342,
				fat: 33.3,
				sat_fat: 21.3,
				carbs: 8.7,
				sugar: 8.6,
				fiber: 0,
				protein: 1.9,
				sodium: 25,
			},
			perPortion: {
				calories: 219,
				fat: 21.3,
				sat_fat: 13.6,
				carbs: 5.5,
				sugar: 5.5,
				fiber: 0,
				protein: 1.2,
				sodium: 16,
			},
		},
	},
	fr: {
		modules: {
			label: "Recette modulaire assemblée",
			stepCount: { one: "{n} étape", other: "{n} étapes" },
			sections: [
				{
					title: "Pâte Sablée",
					file: "bases/pate-sablee.gram",
					scale: 0.5,
					steps: [
						{
							action: "Sabler",
							text: [
								"La ",
								{ ingredient: "farine", qty: "125 g", from: "250 g" },
								", le ",
								{ ingredient: "beurre", qty: "62,5 g", from: "125 g" },
								", le ",
								{ ingredient: "sucre glace", qty: "45 g", from: "90 g" },
								" et l'",
								{ ingredient: "eau", qty: "17,5 g", from: "35 g" },
								".",
							],
						},
					],
				},
				{
					title: "Crémeux Citron",
					file: "bases/cremeux-citron.gram",
					collapsed: true,
					steps: [
						{
							action: "Mélanger",
							text: [
								"Fouetter le ",
								{ ingredient: "jus de citron", qty: "100 g" },
								", les ",
								{ ingredient: "œufs", qty: "3, ≈150 g" },
								", et le ",
								{ ingredient: "sucre", qty: "120 g" },
								" dans une casserole. ",
								{ yields: "base" },
							],
						},
						{
							action: "Cuire",
							text: [
								"Chauffer la ",
								{ ref: "base" },
								" à ",
								{ value: "82 °C" },
								" sur feu doux à moyen pendant ",
								{ value: "5 min" },
								", jusqu'à épaississement.",
							],
						},
						{
							action: "Émulsionner",
							text: [
								"Retirer du feu et incorporer le ",
								{ ingredient: "beurre", qty: "120 g", prep: "froid, en dés" },
								". Réserver au frais pendant ",
								{ value: "2 h" },
								".",
							],
						},
					],
				},
				{
					title: "Tarte Citron",
					steps: [
						{
							action: "Foncer",
							text: [
								"Le cercle à tarte avec la ",
								{ ref: "pâte", qty: "250 g" },
								".",
							],
						},
						{
							action: "Cuire à blanc",
							text: [
								"Cuire au four pendant ",
								{ value: "18 min" },
								" à ",
								{ value: "175 °C" },
								".",
							],
						},
						{
							action: "Garnir",
							text: ["Verser le ", { ref: "crémeux" }, "."],
						},
					],
				},
			],
		},
		schedule: {
			title: "Gravlax",
			subtitle: "Pour le samedi 21 novembre à 20:00",
			summary:
				"2 jours · 2 passages en cuisine · 15\u00a0min de travail en tout",
			rows: [
				{
					kind: "visit",
					day: "VEN. 20",
					time: "19:35 – 19:45",
					text: "Salage",
				},
				{ kind: "thread", text: "Salage : Frigo 1–2\u00a0j" },
				{
					kind: "visit",
					day: "SAM. 21",
					time: "19:45 – 19:50",
					text: "Découpe",
				},
				{ kind: "thread", text: "Découpe : Reposer 10\u00a0min" },
				{ kind: "serve", time: "20:00", text: "Servir" },
			],
		},
		scale: {
			caption:
				"Quantités relatives et pourcentages du boulanger pour la recette",
			columns: ["Ingrédient et quantité", "Pourcentage du boulanger"],
			rows: [
				{
					name: "Farine T65",
					qty: "500 g",
					bakersPercentage: 100,
					reference: true,
				},
				{ name: "Eau", qty: "350 g", bakersPercentage: 70 },
				{ name: "Levain", qty: "100 g", bakersPercentage: 20 },
				{ name: "Sel", qty: "10 g", bakersPercentage: 2 },
				{
					name: "Romarin",
					qty: "2 branches",
					ratio: "1 / 250 g",
					bakersPercentage: 0.8,
					estimate: true,
				},
			],
		},
		nutrition: {
			ingredients: [
				{ name: "crème liquide", written: "25 cl", mass: 250 },
				{ name: "sucre glace", written: "2 c.à.s", mass: 15.1 },
				{ name: "extrait de vanille", written: "1 c.à.c", mass: 4 },
			],
			per100g: {
				calories: 342,
				fat: 33.5,
				sat_fat: 21.4,
				carbs: 8.4,
				sugar: 8.3,
				fiber: 0,
				protein: 2,
				sodium: 25,
			},
			perPortion: {
				calories: 230,
				fat: 22.5,
				sat_fat: 14.4,
				carbs: 5.6,
				sugar: 5.6,
				fiber: 0,
				protein: 1.3,
				sodium: 17,
			},
		},
	},
};
