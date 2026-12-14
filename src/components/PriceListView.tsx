import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Search,
} from 'lucide-react';
import { Product, ProductCategory, ProductStatus } from '../types';
import { formatCurrencyExact } from '../utils/visitLogic';
import {
  buildCategoryWisePriceList,
} from '../utils/priceList';
import {
  downloadPriceListCsv,
  downloadPriceListPdf,
} from '../utils/priceListExport';
import { COMPANY_PROFILE } from '../data/companyProfile';

export interface PriceListViewProps {
  products: Product[];
  todayIso: string;
  onNotify?: (message: string) => void;
}

const STATUS_OPTIONS: Array<{ id: ProductStatus | 'All'; label: string }> = [
  { id: 'All', label: 'All' },
  { id: 'Active', label: 'Active' },
  { id: 'Discontinued', label: 'Discontinued' },
];

export function PriceListView({
  products,
  todayIso,
  onNotify,
}: PriceListViewProps) {
  const [search, setSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | 'All'>('All');
  const [selectedStatus, setSelectedStatus] = useState<ProductStatus | 'All'>('All');
  const [collapsedCategories, setCollapsedCategories] = useState<Set<ProductCategory>>(
    () => new Set()
  );
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  const report = useMemo(
    () =>
      buildCategoryWisePriceList(products, {
        search,
        category: selectedCategory,
        status: selectedStatus,
      }),
    [products, search, selectedCategory, selectedStatus]
  );

  const visibleCategoryTabs = useMemo(() => {
    if (
      selectedCategory === 'All' ||
      report.categoryCounts.some((c) => c.category === selectedCategory)
    ) {
      return report.categoryCounts;
    }
    return [
      ...report.categoryCounts,
      { category: selectedCategory, count: 0 },
    ];
  }, [report.categoryCounts, selectedCategory]);

  const hasActiveFilters =
    search.trim() !== '' ||
    selectedCategory !== 'All' ||
    selectedStatus !== 'All';

  const allCollapsed =
    report.groups.length > 0 &&
    report.groups.every((g) => collapsedCategories.has(g.category));

  const toggleCategoryCollapse = (category: ProductCategory) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const handleToggleAllCategories = () => {
    if (allCollapsed) {
      setCollapsedCategories(new Set());
    } else {
      setCollapsedCategories(new Set(report.groups.map((g) => g.category)));
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSelectedCategory('All');
    setSelectedStatus('All');
    setCollapsedCategories(new Set());
  };

  const filterSummary = [
    selectedCategory === 'All' ? 'All Categories' : selectedCategory,
    selectedStatus === 'All' ? 'All Statuses' : selectedStatus,
    search.trim() ? `Search: "${search.trim()}"` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const handleExportCsv = () => {
    const file = downloadPriceListCsv(
      report,
      COMPANY_PROFILE.name,
      COMPANY_PROFILE.address,
      todayIso
    );
    onNotify?.(`Exported Product Price List to ${file}.`);
  };

  const handleExportPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const file = downloadPriceListPdf(
        report,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso,
        filterSummary
      );
      onNotify?.(`Exported Product Price List PDF (${file}).`);
    } finally {
      setExportingPdf(false);
    }
  };

  const totalMatchesAcrossCategories = report.categoryCounts.reduce(
    (sum, item) => sum + item.count,
    0
  );

  return (
    <div className="space-y-6" data-testid="price-list-workspace">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Product Price List
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            View-only company catalog · Category-wise MRP, Trade Price, GST &amp; pack details
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            disabled={report.filteredCount === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet
              className="w-3.5 h-3.5 text-slate-500"
              aria-hidden="true"
            />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            disabled={report.filteredCount === 0 || exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
        <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs text-slate-500">Products Listed</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.filteredCount}
            {hasActiveFilters && (
              <span className="text-sm font-normal text-slate-400">
                {' '}
                / {report.totalCatalogCount}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {report.activeCount} active
            {report.discontinuedCount > 0
              ? ` · ${report.discontinuedCount} discontinued`
              : ''}
          </p>
        </div>

        <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs text-slate-500">Categories</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.populatedCategoryCount}
            {report.totalCategoryCount > report.populatedCategoryCount && (
              <span className="text-sm font-normal text-slate-400">
                {' '}
                / {report.totalCategoryCount}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Grouped in catalog order
          </p>
        </div>

        <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
          <p className="text-xs text-slate-500">Avg. Trade w/ Tax</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.avgTradePriceWithTax > 0
              ? formatCurrencyExact(report.avgTradePriceWithTax)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Inclusive of applicable GST
          </p>
        </div>

        <div className="py-4 pl-4">
          <p className="text-xs text-slate-500">MRP Range</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.maxMrp > 0
              ? report.minMrp === report.maxMrp
                ? formatCurrencyExact(report.maxMrp)
                : `${formatCurrencyExact(report.minMrp)} – ${formatCurrencyExact(report.maxMrp)}`
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Printed retail price span
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3 pb-4 border-b border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter products by status"
              className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white"
            >
              {STATUS_OPTIONS.map((option, idx) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSelectedStatus(option.id)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    idx > 0 ? 'border-l border-slate-200' : ''
                  } ${
                    selectedStatus === option.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {report.groups.length > 1 && (
              <button
                type="button"
                onClick={handleToggleAllCategories}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                {allCollapsed ? 'Expand all categories' : 'Collapse all categories'}
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="relative w-full md:w-80">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search product price list"
              placeholder="Search code, product name, pack, notes..."
              className="w-full pl-9 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Interactive Category Tabs */}
        {visibleCategoryTabs.length > 0 && (
          <div className="overflow-x-auto -mx-1 px-1">
            <div
              role="tablist"
              aria-label="Filter price list by category"
              className="flex items-center gap-1.5 min-w-max py-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'All'}
                onClick={() => setSelectedCategory('All')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === 'All'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                }`}
              >
                <span>All Categories</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    selectedCategory === 'All'
                      ? 'text-slate-300'
                      : 'text-slate-400'
                  }`}
                >
                  {totalMatchesAcrossCategories}
                </span>
              </button>

              {visibleCategoryTabs.map((entry) => {
                const active = selectedCategory === entry.category;
                return (
                  <button
                    key={entry.category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(entry.category)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <span>{entry.category}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    >
                      {entry.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Category-Wise Product Tables */}
      {report.groups.length === 0 ? (
        report.totalCatalogCount === 0 ? (
          <div className="py-16 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-medium text-slate-900">
              No products in the price list yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Once your Administrator adds products to the company catalog, the complete category-wise price list will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="py-16 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-medium text-slate-900">
              No products match your search or filter
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Try a different keyword or reset your category and status filters to see the full price list.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        )
      ) : (
        <div className="space-y-8">
          {report.groups.map((group) => {
            const isCollapsed = collapsedCategories.has(group.category);
            return (
              <section
                key={group.category}
                aria-label={`${group.category} price list`}
                className="space-y-2"
              >
                {/* Category Section Header */}
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-900/15">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleCategoryCollapse(group.category)}
                    className="inline-flex items-center gap-2 text-left group min-w-0"
                  >
                    {isCollapsed ? (
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 group-hover:text-slate-900 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className="w-4 h-4 text-slate-500 group-hover:text-slate-900 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 group-hover:text-slate-700 truncate">
                      {group.category}
                    </h2>
                  </button>

                  <p className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    <span className="font-mono font-medium text-slate-700">
                      {group.totalCount}
                    </span>{' '}
                    {group.totalCount === 1 ? 'product' : 'products'}
                    {group.discontinuedCount > 0 && (
                      <span>
                        {' '}
                        · {group.activeCount} active, {group.discontinuedCount}{' '}
                        discontinued
                      </span>
                    )}
                  </p>
                </div>

                {/* Category Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto relative">
                    <table className="w-full text-left border-separate border-spacing-0">
                      <thead>
                        <tr className="text-xs font-medium text-slate-500">
                          <th className="sticky left-0 z-20 bg-white py-2.5 pr-4 font-medium border-b border-slate-200 border-r border-r-slate-100 min-w-[176px] max-w-[260px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.12)]">
                            Product
                          </th>
                          <th className="py-2.5 px-3 font-medium border-b border-slate-200 whitespace-nowrap">
                            Pack Size
                          </th>
                          <th className="py-2.5 px-3 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                            MRP
                          </th>
                          <th className="py-2.5 px-3 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                            Trade Price
                          </th>
                          <th className="py-2.5 px-3 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                            GST
                          </th>
                          <th className="py-2.5 px-3 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                            Trade Price w/ Tax
                          </th>
                          <th className="py-2.5 px-3 font-medium border-b border-slate-200 whitespace-nowrap">
                            Status
                          </th>
                          <th className="py-2.5 pl-3 font-medium border-b border-slate-200 min-w-[180px]">
                            Details / Notes
                          </th>
                        </tr>
                      </thead>
                      <tbody className="text-xs">
                        {group.rows.map((row) => (
                          <tr
                            key={row.product.id}
                            className="group hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50/80 transition-colors py-3 pr-4 align-top border-b border-slate-100 border-r border-r-slate-100 min-w-[176px] max-w-[260px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.12)]">
                              <p className="text-sm font-medium text-slate-900 break-words leading-snug">
                                {row.name}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                {row.code}
                              </p>
                            </td>

                            <td className="py-3 px-3 align-top text-slate-700 border-b border-slate-100 whitespace-nowrap">
                              {row.packSize}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums font-medium text-slate-900 border-b border-slate-100 whitespace-nowrap">
                              {row.mrp > 0 ? formatCurrencyExact(row.mrp) : '—'}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 border-b border-slate-100 whitespace-nowrap">
                              {row.tradePrice > 0
                                ? formatCurrencyExact(row.tradePrice)
                                : '—'}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600 border-b border-slate-100 whitespace-nowrap">
                              {row.tradePrice > 0 || row.gstPercent > 0 ? (
                                <>
                                  <span>{row.gstPercent}%</span>
                                  {row.tradePrice > 0 && row.gstAmount > 0 && (
                                    <span className="block text-[10px] text-slate-400">
                                      +{formatCurrencyExact(row.gstAmount)}
                                    </span>
                                  )}
                                </>
                              ) : (
                                '—'
                              )}
                            </td>

                            <td className="py-3 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 border-b border-slate-100 whitespace-nowrap">
                              {row.tradePriceWithTax > 0
                                ? formatCurrencyExact(row.tradePriceWithTax)
                                : '—'}
                            </td>

                            <td className="py-3 px-3 align-top border-b border-slate-100 whitespace-nowrap">
                              <span
                                className={`font-medium ${
                                  row.status === 'Active'
                                    ? 'text-emerald-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {row.status}
                              </span>
                            </td>

                            <td className="py-3 pl-3 align-top text-slate-600 border-b border-slate-100 leading-relaxed max-w-[300px] break-words">
                              {row.notes || <span className="text-slate-300">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
