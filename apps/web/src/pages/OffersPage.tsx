import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type { OfferCategory, OfferDto } from '@dropvault/shared';
import { api, type OfferFilters as ApiOfferFilters } from '../api/client';
import { OfferCard } from '../components/OfferCard';
import { OfferFilters, type OfferFiltersState } from '../components/OfferFilters';
import { ReserveDialog } from '../components/ReserveDialog';

const CATEGORIES: OfferCategory[] = ['CURRENCY_PACK', 'SKIN', 'BUNDLE'];
const SEARCH_DEBOUNCE_MS = 300;

function toCategory(value: string | null): OfferCategory | '' {
  return value && (CATEGORIES as string[]).includes(value)
    ? (value as OfferCategory)
    : '';
}

function setOrDelete(params: URLSearchParams, key: string, value: string): void {
  if (value) {
    params.set(key, value);
  } else {
    params.delete(key);
  }
}

export function OffersPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo<OfferFiltersState>(
    () => ({
      search: searchParams.get('search') ?? '',
      gameId: searchParams.get('gameId') ?? '',
      category: toCategory(searchParams.get('category')),
      opensFrom: searchParams.get('opensFrom') ?? '',
      opensTo: searchParams.get('opensTo') ?? '',
      liveOnly: searchParams.get('liveOnly') === 'true',
    }),
    [searchParams],
  );

  const [searchInput, setSearchInput] = useState(filters.search);

  const [selectedOffer, setSelectedOffer] = useState<OfferDto | null>(null);

  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    if (searchInput === filters.search) {
      return;
    }

    const handle = window.setTimeout(() => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          setOrDelete(next, 'search', searchInput);
          return next;
        },
        { replace: true },
      );
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(handle);
    };
  }, [searchInput, filters.search, setSearchParams]);

  function applyFilters(next: OfferFiltersState): void {
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        setOrDelete(params, 'gameId', next.gameId);
        setOrDelete(params, 'category', next.category);
        setOrDelete(params, 'opensFrom', next.opensFrom);
        setOrDelete(params, 'opensTo', next.opensTo);
        if (next.liveOnly) {
          params.set('liveOnly', 'true');
        } else {
          params.delete('liveOnly');
        }
        return params;
      },
      { replace: true },
    );

    if (next.search !== searchInput) {
      setSearchInput(next.search);
    }
  }

  const gamesQuery = useQuery({
    queryKey: ['games'],
    queryFn: () => api.games(),
  });

  const apiFilters: ApiOfferFilters = {
    search: filters.search || undefined,
    gameId: filters.gameId || undefined,
    category: filters.category || undefined,
    opensFrom: filters.opensFrom || undefined,
    opensTo: filters.opensTo || undefined,
    liveOnly: filters.liveOnly || undefined,
  };

  const offersQuery = useQuery({
    queryKey: ['offers', filters],
    queryFn: () => api.offers(apiFilters),
  });

  return (
    <main className="page">
      <h1>Offers</h1>
      <div inert={selectedOffer !== null}>
        <OfferFilters
          value={{ ...filters, search: searchInput }}
          onChange={applyFilters}
          games={gamesQuery.data ?? []}
        />

        {offersQuery.isPending ? (
          <p>Loading offers…</p>
        ) : offersQuery.isError ? (
          <p role="alert">Failed to load offers.</p>
        ) : offersQuery.data.length === 0 ? (
          <p>No offers found.</p>
        ) : (
          <div className="offer-grid">
            {offersQuery.data.map((offer) => (
              <OfferCard
                key={offer.id}
                offer={offer}
                onReserve={(selected) => setSelectedOffer(selected)}
              />
            ))}
          </div>
        )}
      </div>

      {selectedOffer ? (
        <ReserveDialog
          offer={selectedOffer}
          onClose={() => setSelectedOffer(null)}
        />
      ) : null}
    </main>
  );
}
