/**
 * Copy for the /phace-collection page, written by the clinic owner.
 * Prices and shop links come from Square at request time using squareItemId.
 */

/** Square category that holds every Phace-brand product; used for "Shop the collection" links */
export const PHACE_BRAND_CATEGORY_ID = "ZZ7IDWJWPJSKJSZGSS4B57NU";

export interface PhaceProduct {
  /** Square ITEM id; the price and product page link come from this item */
  squareItemId: string;
  name: string;
  skinType: string;
  image: string;
  description: string;
  keyIngredients: string;
  howToUse: string;
}

export interface PhaceStorySection {
  title: string;
  paragraphs: string[];
}

export interface PhaceReview {
  quote: string;
  name: string;
  /** Product the review is about, if any */
  product?: string;
}

export const collectionIntro: PhaceStorySection = {
  title: "Skincare doesn’t have to be complicated.",
  paragraphs: [
    "Today’s skincare market is crowded with new launches, trending ingredients and ever-longer routines, which can make it hard to know what your skin actually needs. Too often, the result is confusion, wasted money and a collection of products that never deliver what they promised.",
    "The Phace collection was created to offer a clearer path: a focused range of evidence-informed essentials, developed with purpose and designed to work together.",
  ],
};

export const whereItBegan: PhaceStorySection = {
  title: "Where it all began",
  paragraphs: [
    "It started in our treatment room, with one ingredient we’ve trusted for years: mandelic acid. When we couldn’t find a mandelic serum that lived up to our standards, we decided to create our own. That serum became the very first Phace product, and the beginning of something we’re incredibly proud of.",
  ],
};

export const fromOurFounder: PhaceStorySection = {
  title: "From our founder",
  paragraphs: [
    "The Phace collection was developed by Dawn Reynolds, founder of Phace Medical Aesthetics & Skincare. With more than two decades in health and wellness, a background in nursing, and years of hands-on experience caring for real skin in the clinic, Dawn knows what skin truly needs, and what it doesn’t.",
    "As an award-winning med spa owner and a self-proclaimed skincare myth-buster, Dawn has spent her career separating science from hype. She brought that same mindset to every formula in this collection, working closely alongside a chemist and a lab to create products she’s proud to put her name behind and recommend to her own clients.",
  ],
};

export const madeInBC: PhaceStorySection = {
  title: "Made in BC, with care",
  paragraphs: [
    "Each formula is developed by Dawn under the guidance of a chemist and made by a lab in Vancouver, BC, and every product meets Health Canada’s cosmetic regulations. It’s skincare made close to home, held to a high standard, and shaped by everything we’ve learned from years of caring for real skin.",
  ],
};

export const simpleByDesign: PhaceStorySection = {
  title: "Simple, by design",
  paragraphs: [
    "There are five essentials in the collection, each with a clear purpose, and they’re designed to work beautifully together. No guesswork, no overwhelm, and no paying for things your skin doesn’t need. Just a routine that’s easy to follow and easy to love.",
  ],
};

export const thoughtfullyPriced: PhaceStorySection = {
  title: "Thoughtfully priced",
  paragraphs: [
    "Great skincare shouldn’t feel out of reach. We’ve priced the collection so you can build a complete, effective routine without spending a fortune, because taking care of your skin should feel good in every way.",
  ],
};

export const closing: PhaceStorySection = {
  title: "Because healthy skin is the goal",
  paragraphs: [
    "Not perfect skin, not filtered skin, just healthy, comfortable skin that looks and feels like the best version of you. That’s what every Phace product is made for.",
  ],
};

export const phaceProducts: PhaceProduct[] = [
  {
    squareItemId: "Q62KS3SY6IAXRHGD6M7E6LYE",
    name: "Lipid Cleansing Oil",
    skinType: "For all skin types",
    image: "/images/phace-collection/lipid-cleansing-oil.webp",
    description:
      "Every great routine starts with a clean canvas. This lipid-rich cleansing oil melts away makeup, sunscreen and the day, then rinses clean with no greasy film left behind. A lipid-soluble peptide keeps the texture beautifully emollient, while jojoba, olive and rosemary oils leave skin feeling nourished, soft and comfortable, never tight or stripped. It’s the perfect first step in a double cleanse, and the one your skin will thank you for every night.",
    keyIngredients: "C-Pep™ Tricoll CC, jojoba seed oil, olive fruit oil, rosemary leaf oil",
    howToUse: "Massage onto dry skin, rinse well with warm water, then follow with a second cleanse.",
  },
  {
    squareItemId: "XT35L74DRLAPFDEJ6UTSPEZ7",
    name: "Mandelic Multi Acid Serum",
    skinType: "For dry/sensitive and all skin types",
    image: "/images/phace-collection/mandelic-multi-acid-serum.webp",
    description:
      "The serum that started it all, and still the one we reach for most. Mandelic acid is a larger molecule than many other acids, so it works slowly and evenly to refine surface texture while respecting the skin barrier. That makes it a beautiful choice for sensitive and reactive skin. Pyruvic and citric acids help bring out a more uniform, luminous complexion, while L-arginine, ferulic acid and botanicals keep skin feeling calm, hydrated and refreshed.",
    keyIngredients: "mandelic acid, pyruvic acid, citric acid, L-arginine, ferulic acid",
    howToUse: "Apply at night to clean, dry skin. Wear SPF the next morning.",
  },
  {
    squareItemId: "RS32CEQYNZWNOP2UGB72ZBVY",
    name: "Advanced Multi Peptide Serum",
    skinType: "For mature and moisture-depleted skin",
    image: "/images/phace-collection/advanced-multi-peptide-serum.webp",
    description:
      "A silky, lightweight serum made for skin that’s craving moisture. Five lab-made growth factors work alongside multiple peptides, folic acid, kombucha ferment, vitamins C and E and hyaluronic acid to wrap your skin in hydration. It glides on, absorbs comfortably and leaves skin feeling soft, supple and beautifully conditioned. And that gorgeous soft green? It comes from chlorophyllin, made from chlorophyll, the pigment that makes plants green.",
    keyIngredients: "Acetyl Tetrapeptide-2, kombucha ferment, hyaluronic acid, folic acid",
    howToUse: "Apply after cleansing, before your moisturizer.",
  },
  {
    squareItemId: "EENM2ZD6W54OUKAVTIZUBYX6",
    name: "Vitamin A + Peptide Crème",
    skinType: "For mature and all skin types",
    image: "/images/phace-collection/vitamin-a-peptide-creme.webp",
    description:
      "Your night routine’s new favourite step. This ultra-rich yet non-greasy crème pairs two forms of vitamin A, retinol and retinyl palmitate, with Voluform™ peptide and orchid stem cells for comprehensive conditioning. Shea butter, sunflower and soybean oils and vitamin E add deep nourishment and lasting hydration, so skin feels cocooned in comfort with a silky-smooth finish.",
    keyIngredients: "retinol, retinyl palmitate, Voluform™, Orchistem™ GNSN",
    howToUse: "Apply at night after cleansing. New to vitamin A? Start slowly and build up. Always wear SPF in the morning.",
  },
  {
    squareItemId: "JGY4TOY5YV5CKL5NUEG6RQWY",
    name: "Daily Antioxidant Moisturizer",
    skinType: "For all skin types, including oily/combination and dry/sensitive",
    image: "/images/phace-collection/daily-antioxidant-moisturizer.webp",
    description:
      "The everyday essential that ties your whole routine together. Two forms of vitamin C bring antioxidant support, while Acetyl Hexapeptide-8 conditions the skin. Avocado, jojoba and carrot seed oils join seaweed, calendula and chamomile to help maintain moisture and suppleness. A subtle scent of mandarin and vanilla makes it a little moment of joy every single morning.",
    keyIngredients: "Acetyl Hexapeptide-8, magnesium ascorbyl phosphate, ascorbyl palmitate, alfalfa leaf extract",
    howToUse: "Apply every morning after your serum, then finish with SPF.",
  },
];

/**
 * Client reviews shown on the page. The section stays hidden while this list is empty.
 * Only add real reviews the clinic has permission to publish.
 */
export const phaceReviews: PhaceReview[] = [];
