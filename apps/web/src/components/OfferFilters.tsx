import type { GameDto, OfferCategory } from '@dropvault/shared';

export interface OfferFiltersState {
  search: string;
  gameId: string;
  category: OfferCategory | '';
  opensFrom: string;
  opensTo: string;
  liveOnly: boolean;
}

interface OfferFiltersProps {
  value: OfferFiltersState;
  onChange: (next: OfferFiltersState) => void;
  games: GameDto[];
}

const CATEGORIES: OfferCategory[] = ['CURRENCY_PACK', 'SKIN', 'BUNDLE'];

export function OfferFilters({ value, onChange, games }: OfferFiltersProps) {
  return (
    <div className="offer-filters">
      <div className="filter-field">
        <label htmlFor="offer-search">Search</label>
        <input
          id="offer-search"
          type="search"
          placeholder="Search offers"
          value={value.search}
          onChange={(event) =>
            onChange({ ...value, search: event.target.value })
          }
        />
      </div>

      <div className="filter-field">
        <label htmlFor="offer-game">Game</label>
        <select
          id="offer-game"
          value={value.gameId}
          onChange={(event) =>
            onChange({ ...value, gameId: event.target.value })
          }
        >
          <option value="">All games</option>
          {games.map((game) => (
            <option key={game.id} value={game.id}>
              {game.name}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="offer-category">Category</label>
        <select
          id="offer-category"
          value={value.category}
          onChange={(event) =>
            onChange({
              ...value,
              category: event.target.value as OfferCategory | '',
            })
          }
        >
          <option value="">All categories</option>
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="offer-opens-from">Opens from</label>
        <input
          id="offer-opens-from"
          type="datetime-local"
          value={value.opensFrom}
          onChange={(event) =>
            onChange({ ...value, opensFrom: event.target.value })
          }
        />
      </div>

      <div className="filter-field">
        <label htmlFor="offer-opens-to">Opens to</label>
        <input
          id="offer-opens-to"
          type="datetime-local"
          value={value.opensTo}
          onChange={(event) =>
            onChange({ ...value, opensTo: event.target.value })
          }
        />
      </div>

      <label className="filter-checkbox" htmlFor="offer-live-only">
        <input
          id="offer-live-only"
          type="checkbox"
          checked={value.liveOnly}
          onChange={(event) =>
            onChange({ ...value, liveOnly: event.target.checked })
          }
        />
        Live only
      </label>
    </div>
  );
}
