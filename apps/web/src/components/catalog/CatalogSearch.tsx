import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

type Props = {
  query: string;
  onQueryChange: (q: string) => void;
  topics?: string[];
};

/**
 * Play Store–inspired rounded search bar with generous 48px touch height.
 */
export function CatalogSearch({ query, onQueryChange }: Props) {
  return (
    <div className="relative bg-card border border-input rounded-full overflow-hidden focus-within:ring-2 focus-within:ring-ring focus-within:border-primary transition-colors">
      <Search
        className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none"
        aria-hidden="true"
      />
      <Input
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Search courses, skills, or career paths"
        aria-label="Search courses"
        className="pl-12 pr-12 min-h-12 text-base border-0 shadow-none focus-visible:ring-0 h-auto bg-transparent"
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onQueryChange('')}
          className="forge-press absolute right-1.5 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
