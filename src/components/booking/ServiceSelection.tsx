'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { isBookableCategory } from '@/lib/config/booking';
import type { Service, ServiceCategory, ServiceVariation } from '@/lib/services/squareBookingService';

type Category = ServiceCategory & { services?: Service[] };

export type ServiceChoiceResult =
  | { type: 'service'; service: Service }
  | { type: 'variation'; service: Service; variation: ServiceVariation };

export type ServiceSelectionResult =
  | { type: 'category'; category: Category }
  | ServiceChoiceResult;

interface Props {
  mode: 'category' | 'service' | 'variation';
  categoryId?: string;
  service?: Service;
  onSelect: (selection: ServiceSelectionResult) => void;
  /** Category step only: a service picked from search, with the category it belongs to */
  onSelectService?: (selection: ServiceChoiceResult, categoryId: string) => void;
  onBack?: () => void;
}

interface SearchResult {
  service: Service;
  categoryId: string;
  categoryName: string;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Request failed');
  return response.json() as Promise<T>;
}

async function fetchServicesFor(categoryId: string): Promise<Service[]> {
  const data = await fetchJson<{ services?: Service[] }[]>(
    `/api/booking/services?categoryId=${encodeURIComponent(categoryId)}`
  );
  return data[0]?.services ?? [];
}

/** Multi-variation services go to the variation step; others are picked with their only variation. */
function selectionFor(service: Service): ServiceChoiceResult {
  if (service.variations.length > 1) return { type: 'service', service };
  const variation = service.variations[0] ?? {
    id: service.variationId,
    name: 'Standard',
    price: service.price,
    duration: service.duration,
    isActive: true,
    version: 0,
  };
  return { type: 'variation', service, variation };
}

const formatDuration = (durationMs: number) => {
  const minutes = durationMs >= 1000 ? durationMs / 60000 : durationMs;
  return `${Math.round(minutes)} min`;
};

const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function SelectCard({ onActivate, children }: { onActivate: () => void; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onActivate}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onActivate();
        }
      }}
      className="bg-white rounded-lg shadow-md overflow-hidden cursor-pointer transform transition-transform duration-200 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {children}
    </div>
  );
}

function PriceAndDuration({ price, duration, plus = false }: { price: number; duration: number; plus?: boolean }) {
  return (
    <div className="flex justify-between items-center text-sm">
      <span className="text-accent font-bold">{formatPrice(price)}{plus && '+'}</span>
      <span className="text-gray-500">{formatDuration(duration)}</span>
    </div>
  );
}

function SearchResults({
  results,
  loading,
  query,
  clearQuery,
  onSelectService,
}: {
  results: SearchResult[];
  loading: boolean;
  query: string;
  clearQuery: () => void;
  onSelectService?: (selection: ServiceChoiceResult, categoryId: string) => void;
}) {
  if (loading) return <p className="text-center text-gray-600 py-8">Searching services...</p>;
  if (results.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-600 mb-3">No services match &ldquo;{query}&rdquo;.</p>
        <button onClick={clearQuery} className="text-accent underline">Browse all categories</button>
      </div>
    );
  }
  return (
    <>
      {results.map(({ service, categoryId, categoryName }) => (
        <SelectCard
          key={`${categoryId}-${service.id}`}
          onActivate={() => onSelectService?.(selectionFor(service), categoryId)}
        >
          <div className="p-4">
            <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">{categoryName}</p>
            <h3 className="text-xl font-semibold mb-2">{service.name}</h3>
            <PriceAndDuration price={service.price} duration={service.duration} plus={service.variations.length > 1} />
          </div>
        </SelectCard>
      ))}
    </>
  );
}

function CategoryList({ categories, onSelect }: { categories: Category[]; onSelect: (selection: ServiceSelectionResult) => void }) {
  return (
    <>
      {categories.map((category) => (
        <SelectCard key={category.id} onActivate={() => onSelect({ type: 'category', category })}>
          <div className="p-4">
            <h3 className="text-xl font-semibold mb-2">{category.name}</h3>
            {category.description && <p className="text-gray-600">{category.description}</p>}
          </div>
        </SelectCard>
      ))}
    </>
  );
}

function ServiceList({ services, onSelect }: { services: Service[]; onSelect: (selection: ServiceSelectionResult) => void }) {
  return (
    <>
      {services.map((service) => (
        <SelectCard key={service.id} onActivate={() => onSelect(selectionFor(service))}>
          <div className="p-4">
            <h3 className="text-xl font-semibold mb-2">{service.name}</h3>
            {service.description && <p className="text-gray-600 mb-2">{service.description}</p>}
            {service.variations.length > 1 && (
              <p className="text-sm text-accent font-medium">{service.variations.length} variations available</p>
            )}
          </div>
          <div className="p-4">
            <PriceAndDuration price={service.price} duration={service.duration} plus={service.variations.length > 1} />
          </div>
        </SelectCard>
      ))}
    </>
  );
}

function VariationList({
  service,
  variations,
  onSelect,
}: {
  service: Service;
  variations: ServiceVariation[];
  onSelect: (selection: ServiceSelectionResult) => void;
}) {
  return (
    <>
      {variations.map((variation) => (
        <SelectCard key={variation.id} onActivate={() => onSelect({ type: 'variation', service, variation })}>
          <div className="p-4">
            <h3 className="text-xl font-semibold mb-2">{variation.name}</h3>
            <p className="text-gray-600 mb-2">{service.description ?? ''}</p>
          </div>
          <div className="p-4 border-t border-gray-100">
            <PriceAndDuration price={variation.price} duration={variation.duration} />
          </div>
        </SelectCard>
      ))}
    </>
  );
}

function emptyMessage(mode: Props['mode']): string {
  switch (mode) {
    case 'category': return 'No service categories found. Please check back later.';
    case 'service': return 'No services found in this category. Please select a different category.';
    case 'variation': return 'No variations found for this service. Please select a different service.';
  }
}

export default function ServiceSelection({ mode, categoryId, service, onSelect, onSelectService, onBack }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(mode !== 'variation');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [allServices, setAllServices] = useState<SearchResult[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const trimmedQuery = query.trim();

  useEffect(() => {
    if (mode === 'variation') return;

    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const allCategories = await fetchJson<Category[]>('/api/booking/services');
        const bookableCategories = allCategories.filter(isBookableCategory);
        if (!active) return;
        setCategories(bookableCategories);

        if (mode === 'service' && categoryId) {
          const categoryServices = await fetchServicesFor(categoryId);
          setServices(categoryServices);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load services');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [mode, categoryId, reloadKey]);

  // Lazily load every bookable service the first time someone searches.
  useEffect(() => {
    if (mode !== 'category' || trimmedQuery.length < 2 || allServices || categories.length === 0) return;

    let active = true;
    const load = async () => {
      setSearchLoading(true);
      const lists = await Promise.all(categories.map(async (category) => {
        try {
          const categoryServices = await fetchServicesFor(category.id);
          return categoryServices
            .filter(item => item.isActive)
            .map(item => ({ service: item, categoryId: category.id, categoryName: category.name }));
        } catch {
          return [];
        }
      }));
      if (active) {
        setAllServices(lists.flat());
        setSearchLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [mode, trimmedQuery.length, allServices, categories]);

  const variations = useMemo(() => {
    if (!service) return [];
    if (service.variations.length > 0) return service.variations;
    return [{
      id: service.variationId,
      name: 'Standard',
      price: service.price,
      duration: service.duration,
      isActive: true,
      version: 0,
    }];
  }, [service]);

  const normalizedQuery = trimmedQuery.toLowerCase();
  const searchResults = normalizedQuery.length >= 2 && allServices
    ? allServices.filter(({ service: item }) =>
        item.name.toLowerCase().includes(normalizedQuery) ||
        (item.description ?? '').toLowerCase().includes(normalizedQuery))
    : [];

  const selectedCategoryName = categories.find(category => category.id === categoryId)?.name ?? '';
  let title = `Select a ${service?.name ?? ''} Variation`;
  if (mode === 'category') title = 'Select a Service Category';
  if (mode === 'service') title = `Select a Service from ${selectedCategoryName}`;

  const retry = () => setReloadKey(key => key + 1);

  const content = () => {
    if (loading) {
      return (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary" />
        </div>
      );
    }

    if (error) {
      return (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-4">
          <strong className="font-bold">Error:</strong>
          <span className="block sm:inline"> {error}</span>
          <button
            className="mt-2 bg-red-500 hover:bg-red-700 text-white font-bold py-2 px-4 rounded"
            onClick={retry}
          >
            Try Again
          </button>
        </div>
      );
    }

    if (mode === 'category' && normalizedQuery.length >= 2) {
      return (
        <SearchResults
          results={searchResults}
          loading={searchLoading || !allServices}
          query={trimmedQuery}
          clearQuery={() => setQuery('')}
          onSelectService={onSelectService}
        />
      );
    }

    if (mode === 'category' && categories.length > 0) {
      return <CategoryList categories={categories} onSelect={onSelect} />;
    }

    if (mode === 'service' && services.length > 0) {
      return <ServiceList services={services} onSelect={onSelect} />;
    }

    if (mode === 'variation' && service && variations.length > 0) {
      return <VariationList service={service} variations={variations} onSelect={onSelect} />;
    }

    return (
      <div className="col-span-3 text-center py-10">
        <p className="text-xl text-gray-600">{emptyMessage(mode)}</p>
      </div>
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-6">
      <div className="mb-6">
        {(mode === 'service' || mode === 'variation') && onBack && (
          <button
            onClick={onBack}
            className="mb-8 text-accent hover:text-accent/80 transition-colors flex items-center"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to {mode === 'service' ? 'Categories' : 'Services'}
          </button>
        )}
        <h2 className="text-2xl font-bold mt-2">{title}</h2>
        {mode === 'category' && onSelectService && (
          <div className="mt-4">
            <label htmlFor="service-search" className="sr-only">Search all services</label>
            <input
              id="service-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search all services (e.g. facial, lash lift, laser)"
              className="w-full px-4 py-3 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6">{content()}</div>
    </div>
  );
}
