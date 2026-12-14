import { useState } from 'react';
import { Link2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Dealer, Product, ProductCategory, ProductStatus } from '../types';
import {
  PRODUCT_CATEGORIES,
  ProductFilters,
  calculateTradePriceWithTax,
  formatCurrencyExact,
} from '../utils/visitLogic';

interface ProductsViewProps {
  embedded?: boolean;
  products: Product[];
  totalProductCount: number;
  activeProductCount: number;
  dealersByProductId: Map<string, Dealer[]>;
  filters: ProductFilters;
  isAdmin: boolean;
  onChangeFilters: (next: ProductFilters) => void;
  onOpenNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => Promise<void> | void;
  onMapDealers: (product: Product) => void;
}

export function ProductsView({
  embedded = false,
  products,
  totalProductCount,
  activeProductCount,
  dealersByProductId,
  filters,
  isAdmin,
  onChangeFilters,
  onOpenNewProduct,
  onEditProduct,
  onDeleteProduct,
  onMapDealers,
}: ProductsViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleConfirmDelete = async (product: Product) => {
    setDeletingId(product.id);
    try {
      await onDeleteProduct(product);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          {embedded ? (
            <h2 className="text-base font-semibold text-slate-900">
              Product Catalog
            </h2>
          ) : (
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Product Catalog
            </h1>
          )}
          <p className="mt-1 text-xs sm:text-sm text-slate-500 tabular-nums">
            {products.length} of {totalProductCount} products · {activeProductCount} active
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={onOpenNewProduct}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Product</span>
          </button>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            aria-label="Filter products by category"
            value={filters.category}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                category: e.target.value as ProductCategory | 'All',
              })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All Categories</option>
            {PRODUCT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter products by status"
            value={filters.status}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                status: e.target.value as ProductStatus | 'All',
              })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Discontinued">Discontinued</option>
          </select>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
            aria-label="Search products"
            placeholder="Search code, name, pack size..."
            className="w-full sm:w-72 pl-9 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {products.length === 0 ? (
        totalProductCount === 0 ? (
          <div className="py-16 text-center border-b border-slate-200">
            <p className="text-sm font-medium text-slate-900">No products added yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {isAdmin
                ? 'Add pharmaceutical products to your catalog, then map which dealers use each product.'
                : 'No products have been added to the catalog by your Admin yet.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenNewProduct}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add First Product</span>
              </button>
            )}
          </div>
        ) : (
          <div className="py-16 text-center border-b border-slate-200">
            <p className="text-sm font-medium text-slate-900">No products match your filter</p>
            <p className="mt-1 text-xs text-slate-500">
              Clear your search or category filter to view the full product catalog.
            </p>
            <button
              type="button"
              onClick={() =>
                onChangeFilters({ search: '', category: 'All', status: 'All' })
              }
              className="mt-4 px-4 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        )
      ) : (
        <div className="overflow-x-auto relative">
          <table
            className="w-full text-left border-separate border-spacing-0"
            data-testid="products-table"
          >
            <thead>
              <tr className="text-xs font-medium text-slate-500">
                <th className="sticky left-0 z-20 bg-white py-3 pr-4 font-medium border-b border-slate-200 border-r border-r-slate-100 min-w-[164px] max-w-[220px] sm:min-w-[210px] sm:max-w-[280px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.14)]">
                  Product
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Category
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Pack Size
                </th>
                <th className="py-3 px-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  MRP
                </th>
                <th className="py-3 px-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  Trade Price
                </th>
                <th className="py-3 px-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  GST %
                </th>
                <th className="py-3 px-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  Trade Price w/ Tax
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Status
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Dealers Using
                </th>
                <th className="py-3 pl-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {products.map((product) => {
                const mappedDealers = dealersByProductId.get(product.id) ?? [];
                const previewNames = mappedDealers
                  .slice(0, 2)
                  .map((d) => d.name)
                  .join(', ');
                const extraCount = Math.max(0, mappedDealers.length - 2);
                const confirmingDelete = confirmDeleteId === product.id;

                return (
                  <tr
                    key={product.id}
                    className="group hover:bg-slate-50 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 transition-colors py-3.5 pr-4 align-middle border-b border-slate-100 border-r border-r-slate-100 min-w-[164px] max-w-[220px] sm:min-w-[210px] sm:max-w-[280px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.14)]">
                      <div className="font-medium text-slate-900 break-words">
                        {product.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        <span className="font-mono">{product.code}</span>
                        {product.notes && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{product.notes}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-700 align-middle border-b border-slate-100 whitespace-nowrap">
                      {product.category}
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-600 align-middle border-b border-slate-100 whitespace-nowrap">
                      {product.packSize || '—'}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-900 align-middle border-b border-slate-100 whitespace-nowrap">
                      {product.mrp > 0 ? formatCurrencyExact(product.mrp) : '—'}
                    </td>

                    {(() => {
                      const tradePrice = product.tradePrice ?? 0;
                      const gstPercent = product.gstPercent ?? 0;
                      const tradePriceWithTax =
                        typeof product.tradePriceWithTax === 'number' &&
                        product.tradePriceWithTax > 0
                          ? product.tradePriceWithTax
                          : tradePrice > 0
                            ? calculateTradePriceWithTax(tradePrice, gstPercent)
                            : 0;
                      return (
                        <>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 align-middle border-b border-slate-100 whitespace-nowrap">
                            {tradePrice > 0 ? formatCurrencyExact(tradePrice) : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600 align-middle border-b border-slate-100 whitespace-nowrap">
                            {tradePrice > 0 || gstPercent > 0 ? `${gstPercent}%` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 align-middle border-b border-slate-100 whitespace-nowrap">
                            {tradePriceWithTax > 0
                              ? formatCurrencyExact(tradePriceWithTax)
                              : '—'}
                          </td>
                        </>
                      );
                    })()}

                    <td className="py-3.5 px-4 text-xs align-middle border-b border-slate-100 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          product.status === 'Active'
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {product.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs align-middle border-b border-slate-100">
                      <button
                        type="button"
                        onClick={() => onMapDealers(product)}
                        className="text-left group/map"
                      >
                        <div className="font-medium text-slate-900 tabular-nums group-hover/map:underline">
                          {mappedDealers.length}{' '}
                          {mappedDealers.length === 1 ? 'dealer' : 'dealers'}
                        </div>
                        {mappedDealers.length > 0 ? (
                          <div className="text-slate-500 mt-0.5 max-w-[220px] truncate">
                            {previewNames}
                            {extraCount > 0 ? ` +${extraCount}` : ''}
                          </div>
                        ) : (
                          <div className="text-slate-400 mt-0.5">Not mapped yet</div>
                        )}
                      </button>
                    </td>

                    <td className="py-3.5 pl-4 text-right whitespace-nowrap align-middle border-b border-slate-100">
                      {confirmingDelete ? (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === product.id}
                            onClick={() => void handleConfirmDelete(product)}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors"
                          >
                            {deletingId === product.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === product.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onMapDealers(product)}
                            aria-label={`Map dealers for ${product.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                          >
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                            <span>Map Dealers</span>
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditProduct(product)}
                                aria-label={`Edit product ${product.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(product.id)}
                                aria-label={`Delete product ${product.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
