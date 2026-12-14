import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Dealer, Product, Route } from '../types';
import { formatCurrencyExact, resolveProductOrderRate } from '../utils/visitLogic';

interface MapProductDealersModalProps {
  product: Product | null;
  dealers: Dealer[];
  routes: Route[];
  saving: boolean;
  onClose: () => void;
  onSave: (product: Product, selectedDealerIds: string[]) => Promise<void> | void;
}

export function MapProductDealersModal({
  product,
  dealers,
  routes,
  saving,
  onClose,
  onSave,
}: MapProductDealersModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [routeFilter, setRouteFilter] = useState('All');

  useEffect(() => {
    if (!product) return;
    const initial = new Set(
      dealers
        .filter((d) => (d.productIds ?? []).includes(product.id))
        .map((d) => d.id)
    );
    setSelectedIds(initial);
    setSearch('');
    setRouteFilter('All');
  }, [product?.id]);

  const filteredDealers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...dealers]
      .filter((dealer) => {
        if (routeFilter !== 'All' && dealer.routeId !== routeFilter) return false;
        if (!query) return true;
        const haystack = [
          dealer.name,
          dealer.code,
          dealer.city,
          dealer.routeName,
          dealer.hqName,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [dealers, search, routeFilter]);

  if (!product) return null;

  const toggleDealer = (dealerId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(dealerId)) {
        next.delete(dealerId);
      } else {
        next.add(dealerId);
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    await onSave(product, Array.from(selectedIds));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-product-dealers-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={saving ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2
              id="map-product-dealers-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Map Dealers — {product.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              <span className="font-mono">{product.code}</span>
              <span aria-hidden="true"> · </span>
              <span>{product.category}</span>
              {product.packSize && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{product.packSize}</span>
                </>
              )}
              {product.mrp > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    MRP {formatCurrencyExact(product.mrp)}
                  </span>
                </>
              )}
              {((product.tradePriceWithTax ?? 0) > 0 || (product.tradePrice ?? 0) > 0) && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    Trade w/ Tax {formatCurrencyExact(resolveProductOrderRate(product))}
                    {(product.gstPercent ?? 0) > 0 ? ` (${product.gstPercent}% GST)` : ''}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close map dealers dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col min-h-0 flex-1"
        >
          <div className="px-6 py-3 border-b border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-slate-50/50">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search dealers to map"
                placeholder="Search dealer name, code, city..."
                className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
              />
            </div>

            {routes.length > 0 && (
              <select
                aria-label="Filter dealers by route"
                value={routeFilter}
                onChange={(e) => setRouteFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
              >
                <option value="All">All Routes</option>
                {routes.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.code} — {rt.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="overflow-y-auto px-6 py-3 flex-1">
            {dealers.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No dealers available to map yet. Add a dealer first.
              </p>
            ) : filteredDealers.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No dealers match your search.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredDealers.map((dealer) => {
                  const checked = selectedIds.has(dealer.id);
                  return (
                    <li key={dealer.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => toggleDealer(dealer.id)}
                        className="w-full py-2.5 px-2 -mx-2 rounded-lg text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {dealer.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            <span className="font-mono">{dealer.code}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{dealer.routeName || 'Unassigned Route'}</span>
                            {dealer.city && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{dealer.city}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                            checked
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3 rounded-b-xl">
            <span className="text-xs text-slate-600 tabular-nums">
              {selectedIds.size}{' '}
              {selectedIds.size === 1 ? 'dealer selected' : 'dealers selected'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || dealers.length === 0}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                {saving ? 'Saving...' : 'Save Mapping'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
