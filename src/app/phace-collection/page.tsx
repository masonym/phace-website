import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import {
  PHACE_BRAND_CATEGORY_ID,
  closing,
  collectionIntro,
  fromOurFounder,
  madeInBC,
  phaceProducts,
  phaceReviews,
  simpleByDesign,
  thoughtfullyPriced,
  whereItBegan,
  type PhaceStorySection,
} from "@/data/phaceCollection"
import { ProductService } from "@/lib/services/productService"
import { formatMoney } from "@/lib/utils/format"
import { productPath } from "@/lib/utils/productUrl"

// Prices come from Square; refresh them hourly
export const revalidate = 3600

export const metadata: Metadata = {
  title: "The Phace Collection",
  description:
    "Evidence-informed skincare, thoughtfully priced. Five essentials developed by Phace founder Dawn Reynolds and made in Vancouver, BC.",
}

const SHOP_COLLECTION_HREF = `/store?brand=${PHACE_BRAND_CATEGORY_ID}`

async function loadSquareSummaries() {
  try {
    return await ProductService.getItemSummaries(phaceProducts.map((p) => p.squareItemId))
  } catch (error) {
    // Square unavailable: show the page without prices, and send shoppers to the store
    console.error("Phace collection: could not load prices", error)
    return new Map<string, { name: string; priceCents: number | null }>()
  }
}

function productAnchor(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
}

function StoryText({ section, className = "" }: { section: PhaceStorySection; className?: string }) {
  return (
    <div className={className}>
      <h2 className="text-3xl md:text-4xl font-light text-heading mb-6">{section.title}</h2>
      {section.paragraphs.map((paragraph) => (
        <p key={paragraph.slice(0, 40)} className="text-lg leading-relaxed mb-5 last:mb-0">
          {paragraph}
        </p>
      ))}
    </div>
  )
}

export default async function PhaceCollectionPage() {
  const summaries = await loadSquareSummaries()

  return (
    <div className="bg-background">
      {/* Hero */}
      <section className="bg-[#F8E7E1] pt-28 pb-16 lg:pt-32 lg:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div>
            <h1 className="text-5xl md:text-7xl font-light text-heading leading-tight mb-6">
              THE PHACE<br />COLLECTION
            </h1>
            <p className="text-xl md:text-2xl font-light mb-10">
              Evidence-informed skincare, thoughtfully priced.
            </p>
            <div className="flex flex-wrap gap-4">
              <a
                href="#essentials"
                className="bg-accent text-white px-8 py-4 rounded-full text-lg hover:bg-accent/90 transition-colors"
              >
                Meet the Essentials
              </a>
              <Link
                href={SHOP_COLLECTION_HREF}
                className="border border-accent text-accent px-8 py-4 rounded-full text-lg hover:bg-accent hover:text-white transition-colors"
              >
                Shop the Collection
              </Link>
            </div>
          </div>
          <div className="relative aspect-[3/2] w-full rounded-2xl overflow-hidden shadow-xl">
            <Image
              src="/images/phace-collection/flat-lay.webp"
              alt="Phace skincare products laid out with a sun hat, sunglasses and a magazine"
              fill
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
              priority
            />
          </div>
        </div>
      </section>

      {/* Intro */}
      <section className="py-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <StoryText section={collectionIntro} />
        </div>
      </section>

      {/* Where it all began */}
      <section className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
          <StoryText section={whereItBegan} className="order-2 md:order-1" />
          <div className="order-1 md:order-2 relative aspect-square w-full max-w-md mx-auto">
            <Image
              src="/images/phace-collection/mandelic-multi-acid-serum.webp"
              alt="Phace Mandelic Multi Acid Serum"
              fill
              sizes="(min-width: 768px) 28rem, 90vw"
              className="object-contain"
            />
          </div>
        </div>
      </section>

      {/* From our founder */}
      <section className="py-20 bg-[#F8E7E1]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-[2fr_3fr] gap-12 items-center">
          <div className="relative aspect-[2/3] w-full max-w-sm mx-auto rounded-2xl overflow-hidden shadow-lg">
            <Image
              src="/images/team/dawn.webp"
              alt="Dawn Reynolds, founder of Phace Medical Aesthetics & Skincare"
              fill
              sizes="(min-width: 768px) 24rem, 90vw"
              className="object-cover"
            />
          </div>
          <StoryText section={fromOurFounder} />
        </div>
      </section>

      {/* Made in BC */}
      <section className="py-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Image
            src="/images/canada-flag-icon.svg"
            alt=""
            width={48}
            height={48}
            className="mx-auto mb-6"
          />
          <StoryText section={madeInBC} />
        </div>
      </section>

      {/* Simple by design + thoughtfully priced */}
      <section className="py-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
          <div className="relative aspect-[4/5] w-full max-w-md mx-auto rounded-2xl overflow-hidden shadow-lg">
            <Image
              src="/images/phace-collection/shelf.webp"
              alt="All five Phace essentials on a tiled shower shelf"
              fill
              sizes="(min-width: 768px) 28rem, 90vw"
              className="object-cover"
            />
          </div>
          <div className="space-y-12">
            <StoryText section={simpleByDesign} />
            <StoryText section={thoughtfullyPriced} />
          </div>
        </div>
      </section>

      {/* Meet the essentials */}
      <section id="essentials" className="py-20 bg-[#F8E7E1] scroll-mt-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-4xl md:text-6xl font-light text-heading text-center mb-12">
            MEET THE ESSENTIALS
          </h2>

          {/* Jump links */}
          <nav aria-label="The five essentials" className="mb-16">
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {phaceProducts.map((product) => (
                <li key={product.squareItemId}>
                  <a
                    href={`#${productAnchor(product.name)}`}
                    className="group block bg-white rounded-2xl p-3 text-center shadow-sm hover:shadow-md transition-shadow h-full"
                  >
                    <span className="relative block aspect-square w-full">
                      <Image src={product.image} alt="" fill sizes="12rem" className="object-contain" />
                    </span>
                    <span className="block mt-2 text-sm group-hover:text-accent transition-colors">
                      {product.name}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-12">
            {phaceProducts.map((product, index) => {
              const summary = summaries.get(product.squareItemId)
              const shopHref = summary
                ? productPath(product.squareItemId, summary.name || product.name)
                : SHOP_COLLECTION_HREF
              const imageFirst = index % 2 === 0

              return (
                <article
                  key={product.squareItemId}
                  id={productAnchor(product.name)}
                  className="scroll-mt-24 bg-white rounded-3xl shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-2"
                >
                  <div className={`relative aspect-square w-full ${imageFirst ? "" : "md:order-2"}`}>
                    <Image
                      src={product.image}
                      alt={`Phace ${product.name}`}
                      fill
                      sizes="(min-width: 768px) 36rem, 100vw"
                      className="object-contain"
                    />
                  </div>
                  <div className="p-8 md:p-12 flex flex-col justify-center">
                    <p className="text-sm tracking-widest text-heading-strong mb-2">
                      {String(index + 1).padStart(2, "0")}
                    </p>
                    <h3 className="text-3xl font-light text-heading mb-2">{product.name}</h3>
                    <p className="italic mb-6">{product.skinType}</p>
                    <p className="leading-relaxed mb-6">{product.description}</p>
                    <dl className="space-y-3 mb-8">
                      <div>
                        <dt className="inline font-semibold">Key ingredients: </dt>
                        <dd className="inline">{product.keyIngredients}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold">How to use: </dt>
                        <dd className="inline">{product.howToUse}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-6">
                      {summary?.priceCents != null && (
                        <p className="text-2xl">{formatMoney(summary.priceCents)}</p>
                      )}
                      <Link
                        href={shopHref}
                        className="bg-accent text-white px-8 py-3 rounded-full hover:bg-accent/90 transition-colors"
                      >
                        Shop Now<span className="sr-only">: {product.name}</span>
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* Reviews: hidden until real reviews are added in src/data/phaceCollection.ts */}
      {phaceReviews.length > 0 && (
        <section className="py-20 bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-4xl md:text-5xl font-light text-heading text-center mb-12">
              WHAT OUR CLIENTS SAY
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {phaceReviews.map((review) => (
                <figure key={review.quote.slice(0, 40)} className="bg-[#F8E7E1] rounded-3xl p-8">
                  <blockquote className="text-lg leading-relaxed mb-6">“{review.quote}”</blockquote>
                  <figcaption className="text-heading-strong">
                    {review.name}
                    {review.product && <span className="block text-sm">{review.product}</span>}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Closing */}
      <section className="py-24">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl md:text-5xl font-light text-heading mb-8">
            {closing.title.toUpperCase()}
          </h2>
          {closing.paragraphs.map((paragraph) => (
            <p key={paragraph.slice(0, 40)} className="text-xl leading-relaxed mb-10">
              {paragraph}
            </p>
          ))}
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              href={SHOP_COLLECTION_HREF}
              className="bg-accent text-white px-8 py-4 rounded-full text-lg hover:bg-accent/90 transition-colors"
            >
              Shop the Collection
            </Link>
            <Link
              href="/contact"
              className="border border-accent text-accent px-8 py-4 rounded-full text-lg hover:bg-accent hover:text-white transition-colors"
            >
              Questions? Contact Us
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
