import { Product, ProductCategory, ProductStatus } from '../types';
import { PRODUCT_CATEGORIES, calculateTradePriceWithTax } from './visitLogic';

export interface PriceListFilters {
  search: string;
  category: ProductCategory | 'All';
  status: ProductStatus | 'All';
}

export interface PriceListRow {
  product: Product;
  code: string;
  name: string;
  category: ProductCategory;
  packSize: string;
  mrp: number;
  tradePrice: number;
  gstPercent: number;
  gstAmount: number;
  tradePriceWithTax: number;
  status: ProductStatus;
  notes: string;
}

export interface PriceListCategoryGroup {
  category: ProductCategory;
  rows: PriceListRow[];
  totalCount: number;
  activeCount: number;
  discontinuedCount: number;
}

export interface PriceListCategoryCount {
  category: ProductCategory;
  count: number;
}

export interface CategoryWisePriceListReport {
  groups: PriceListCategoryGroup[];
  allRows: PriceListRow[];
  totalCatalogCount: number;
  filteredCount: number;
  activeCount: number;
  discontinuedCount: number;
  populatedCategoryCount: number;
  totalCategoryCount: number;
  avgTradePriceWithTax: number;
  minMrp: number;
  maxMrp: number;
  categoryCounts: PriceListCategoryCount[];
}

export interface ResolvedProductPricing {
  mrp: number;
  tradePrice: number;
  gstPercent: number;
  gstAmount: number;
  tradePriceWithTax: number;
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

export function resolveProductPricing(product: Product): ResolvedProductPricing {
  const mrp = roundMoney(Number(product.mrp ?? 0));
  const tradePrice = roundMoney(Number(product.tradePrice ?? 0));
  const rawGst = Number(product.gstPercent ?? 0);
  const gstPercent =
    Number.isFinite(rawGst) && rawGst >= 0 && rawGst <= 100
      ? Math.round(rawGst * 100) / 100
      : 0;
  const rawWithTax = Number(product.tradePriceWithTax);
  const tradePriceWithTax =
    Number.isFinite(rawWithTax) && rawWithTax > 0
      ? roundMoney(rawWithTax)
      : tradePrice > 0
        ? calculateTradePriceWithTax(tradePrice, gstPercent)
        : 0;
  const gstAmount =
    tradePrice > 0 && tradePriceWithTax >= tradePrice
      ? roundMoney(tradePriceWithTax - tradePrice)
      : roundMoney((tradePrice * gstPercent) / 100);

  return {
    mrp,
    tradePrice,
    gstPercent,
    gstAmount,
    tradePriceWithTax,
  };
}

function toPriceListRow(product: Product): PriceListRow {
  const pricing = resolveProductPricing(product);
  const category: ProductCategory = PRODUCT_CATEGORIES.includes(product.category)
    ? product.category
    : 'Other';
  return {
    product,
    code: (product.code || '').trim() || '—',
    name: (product.name || '').trim() || 'Unnamed Product',
    category,
    packSize: (product.packSize || '').trim() || '—',
    mrp: pricing.mrp,
    tradePrice: pricing.tradePrice,
    gstPercent: pricing.gstPercent,
    gstAmount: pricing.gstAmount,
    tradePriceWithTax: pricing.tradePriceWithTax,
    status: product.status === 'Discontinued' ? 'Discontinued' : 'Active',
    notes: (product.notes || '').trim(),
  };
}

export function buildCategoryWisePriceList(
  products: Product[],
  filters: PriceListFilters
): CategoryWisePriceListReport {
  const queryText = filters.search.trim().toLowerCase();

  // Compute category counts respecting status + search so filter tabs show live matches
  const statusAndSearchRows = products
    .map(toPriceListRow)
    .filter((row) => {
      if (filters.status !== 'All' && row.status !== filters.status) {
        return false;
      }
      if (!queryText) return true;
      const haystack = [
        row.code,
        row.name,
        row.category,
        row.packSize,
        row.notes,
        row.status,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(queryText);
    });

  const countByCategory = new Map<ProductCategory, number>();
  for (const row of statusAndSearchRows) {
    countByCategory.set(
      row.category,
      (countByCategory.get(row.category) ?? 0) + 1
    );
  }

  const categoryCounts: PriceListCategoryCount[] = PRODUCT_CATEGORIES.map(
    (category) => ({
      category,
      count: countByCategory.get(category) ?? 0,
    })
  ).filter((entry) => entry.count > 0);

  const filteredRows = statusAndSearchRows.filter((row) => {
    if (filters.category !== 'All' && row.category !== filters.category) {
      return false;
    }
    return true;
  });

  const rowsByCategory = new Map<ProductCategory, PriceListRow[]>();
  for (const row of filteredRows) {
    const bucket = rowsByCategory.get(row.category) ?? [];
    bucket.push(row);
    rowsByCategory.set(row.category, bucket);
  }

  const groups: PriceListCategoryGroup[] = [];
  const orderedRows: PriceListRow[] = [];

  for (const category of PRODUCT_CATEGORIES) {
    const bucket = rowsByCategory.get(category);
    if (!bucket || bucket.length === 0) continue;

    bucket.sort((a, b) => {
      // Keep active products above discontinued within a category, then A-Z by name & code
      if (a.status !== b.status) {
        return a.status === 'Active' ? -1 : 1;
      }
      const nameCmp = a.name.localeCompare(b.name, 'en-IN', {
        sensitivity: 'base',
      });
      if (nameCmp !== 0) return nameCmp;
      return a.code.localeCompare(b.code, 'en-IN', { sensitivity: 'base' });
    });

    const activeCount = bucket.filter((r) => r.status === 'Active').length;
    const discontinuedCount = bucket.length - activeCount;

    groups.push({
      category,
      rows: bucket,
      totalCount: bucket.length,
      activeCount,
      discontinuedCount,
    });
    orderedRows.push(...bucket);
  }

  let activeCount = 0;
  let discontinuedCount = 0;
  let tradeWithTaxSum = 0;
  let tradeWithTaxCount = 0;
  let minMrp = Infinity;
  let maxMrp = 0;

  for (const row of orderedRows) {
    if (row.status === 'Active') {
      activeCount += 1;
    } else {
      discontinuedCount += 1;
    }
    if (row.tradePriceWithTax > 0) {
      tradeWithTaxSum += row.tradePriceWithTax;
      tradeWithTaxCount += 1;
    }
    if (row.mrp > 0) {
      if (row.mrp < minMrp) minMrp = row.mrp;
      if (row.mrp > maxMrp) maxMrp = row.mrp;
    }
  }

  const allPopulatedCategories = new Set<ProductCategory>();
  for (const p of products) {
    const cat = PRODUCT_CATEGORIES.includes(p.category) ? p.category : 'Other';
    allPopulatedCategories.add(cat);
  }

  return {
    groups,
    allRows: orderedRows,
    totalCatalogCount: products.length,
    filteredCount: orderedRows.length,
    activeCount,
    discontinuedCount,
    populatedCategoryCount: groups.length,
    totalCategoryCount: allPopulatedCategories.size,
    avgTradePriceWithTax:
      tradeWithTaxCount > 0 ? roundMoney(tradeWithTaxSum / tradeWithTaxCount) : 0,
    minMrp: Number.isFinite(minMrp) ? minMrp : 0,
    maxMrp,
    categoryCounts,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatPriceListCsv(
  report: CategoryWisePriceListReport,
  companyName: string,
  companyAddress: string,
  generatedDateIso: string
): string {
  const lines: string[] = [];
  lines.push(
    [
      escapeCsvCell(`${companyName} — Product Price List`),
      escapeCsvCell(companyAddress),
      escapeCsvCell(`Generated: ${generatedDateIso}`),
    ].join(',')
  );
  lines.push(
    [
      escapeCsvCell(`Products: ${report.filteredCount}`),
      escapeCsvCell(`Categories: ${report.populatedCategoryCount}`),
      escapeCsvCell(`Active: ${report.activeCount}`),
      escapeCsvCell(`Discontinued: ${report.discontinuedCount}`),
    ].join(',')
  );
  lines.push('');

  lines.push(
    [
      'Category',
      'Product Code',
      'Product Name',
      'Pack Size',
      'MRP (INR)',
      'Trade Price (INR)',
      'GST (%)',
      'GST Amount (INR)',
      'Trade Price w/ Tax (INR)',
      'Status',
      'Details / Notes',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const group of report.groups) {
    for (const row of group.rows) {
      lines.push(
        [
          row.category,
          row.code,
          row.name,
          row.packSize,
          row.mrp > 0 ? row.mrp.toFixed(2) : '',
          row.tradePrice > 0 ? row.tradePrice.toFixed(2) : '',
          row.tradePrice > 0 || row.gstPercent > 0 ? row.gstPercent : '',
          row.tradePrice > 0 ? row.gstAmount.toFixed(2) : '',
          row.tradePriceWithTax > 0 ? row.tradePriceWithTax.toFixed(2) : '',
          row.status,
          row.notes,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  return lines.join('\r\n');
}
