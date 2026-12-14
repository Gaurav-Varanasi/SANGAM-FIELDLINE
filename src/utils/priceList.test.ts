import test from 'node:test';
import assert from 'node:assert/strict';
import { Product } from '../types';
import {
  buildCategoryWisePriceList,
  formatPriceListCsv,
  resolveProductPricing,
} from './priceList';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: overrides.id ?? 'p1',
    code: overrides.code ?? 'PRD-001',
    name: overrides.name ?? 'Sample Product',
    category: overrides.category ?? 'Aasav - Aarisht',
    packSize: overrides.packSize ?? '450 ml',
    mrp: overrides.mrp ?? 220,
    tradePrice: overrides.tradePrice ?? 150,
    gstPercent: overrides.gstPercent ?? 12,
    tradePriceWithTax: overrides.tradePriceWithTax,
    status: overrides.status ?? 'Active',
    notes: overrides.notes ?? '',
    ownerId: overrides.ownerId ?? 'admin_1',
  };
}

test('resolveProductPricing calculates tradePriceWithTax and gstAmount when not stored', () => {
  const p = makeProduct({
    mrp: 250,
    tradePrice: 120,
    gstPercent: 12,
    tradePriceWithTax: undefined,
  });
  const pricing = resolveProductPricing(p);
  assert.equal(pricing.mrp, 250);
  assert.equal(pricing.tradePrice, 120);
  assert.equal(pricing.gstPercent, 12);
  assert.equal(pricing.tradePriceWithTax, 134.4);
  assert.equal(pricing.gstAmount, 14.4);
});

test('buildCategoryWisePriceList groups products in canonical Ayurvedic-first category order', () => {
  const products: Product[] = [
    makeProduct({
      id: 'p_tab',
      code: 'TAB-01',
      name: 'LivGuard Tabs',
      category: 'Tablet',
      mrp: 180,
      tradePrice: 110,
      gstPercent: 12,
    }),
    makeProduct({
      id: 'p_oil',
      code: 'OIL-01',
      name: 'Mahanarayan Taila',
      category: 'Oil',
      mrp: 310,
      tradePrice: 200,
      gstPercent: 12,
    }),
    makeProduct({
      id: 'p_aasav_2',
      code: 'AAS-02',
      name: 'Dashmularishta',
      category: 'Aasav - Aarisht',
      mrp: 240,
      tradePrice: 150,
      gstPercent: 12,
    }),
    makeProduct({
      id: 'p_aasav_1',
      code: 'AAS-01',
      name: 'Ashokarishta',
      category: 'Aasav - Aarisht',
      mrp: 210,
      tradePrice: 130,
      gstPercent: 12,
    }),
    makeProduct({
      id: 'p_churan',
      code: 'CHU-01',
      name: 'Triphala Churan',
      category: 'Churan',
      mrp: 120,
      tradePrice: 75,
      gstPercent: 5,
      status: 'Discontinued',
      notes: '100g jar',
    }),
  ];

  const report = buildCategoryWisePriceList(products, {
    search: '',
    category: 'All',
    status: 'All',
  });

  assert.deepEqual(
    report.groups.map((g) => g.category),
    ['Aasav - Aarisht', 'Churan', 'Oil', 'Tablet']
  );

  // Within Aasav - Aarisht, rows are sorted alphabetically by name
  assert.deepEqual(
    report.groups[0].rows.map((r) => r.name),
    ['Ashokarishta', 'Dashmularishta']
  );

  assert.equal(report.totalCatalogCount, 5);
  assert.equal(report.filteredCount, 5);
  assert.equal(report.activeCount, 4);
  assert.equal(report.discontinuedCount, 1);
  assert.equal(report.populatedCategoryCount, 4);
  assert.equal(report.minMrp, 120);
  assert.equal(report.maxMrp, 310);
});

test('buildCategoryWisePriceList filters by category, status, and search across code, pack size, and notes', () => {
  const products: Product[] = [
    makeProduct({
      id: '1',
      code: 'VAT-10',
      name: 'Chandraprabha Vati',
      category: 'Vati',
      packSize: '80 Tabs',
      notes: 'Classical urinary tonic',
      status: 'Active',
    }),
    makeProduct({
      id: '2',
      code: 'VAT-11',
      name: 'Arogyavardhini Vati',
      category: 'Vati',
      packSize: '60 Tabs',
      notes: 'Liver wellness',
      status: 'Discontinued',
    }),
    makeProduct({
      id: '3',
      code: 'KWA-05',
      name: 'Maharasnadi Kwatha',
      category: 'Kwatha',
      packSize: '450 ml',
      notes: 'Joint relief decoction',
      status: 'Active',
    }),
  ];

  const activeOnly = buildCategoryWisePriceList(products, {
    search: '',
    category: 'All',
    status: 'Active',
  });
  assert.equal(activeOnly.filteredCount, 2);
  assert.equal(activeOnly.discontinuedCount, 0);

  const byCategory = buildCategoryWisePriceList(products, {
    search: '',
    category: 'Vati',
    status: 'All',
  });
  assert.equal(byCategory.groups.length, 1);
  assert.equal(byCategory.groups[0].category, 'Vati');
  assert.equal(byCategory.filteredCount, 2);
  // Active sorted before Discontinued within category
  assert.equal(byCategory.groups[0].rows[0].status, 'Active');
  assert.equal(byCategory.groups[0].rows[1].status, 'Discontinued');

  const byNotesSearch = buildCategoryWisePriceList(products, {
    search: 'decoction',
    category: 'All',
    status: 'All',
  });
  assert.equal(byNotesSearch.filteredCount, 1);
  assert.equal(byNotesSearch.allRows[0].code, 'KWA-05');
});

test('formatPriceListCsv exports all pricing columns and safely escapes commas and quotes', () => {
  const products: Product[] = [
    makeProduct({
      id: '1',
      code: 'AWA-01',
      name: 'Chyawanprash "Special", Gold',
      category: 'Awaleh',
      packSize: '500 g',
      mrp: 420,
      tradePrice: 280,
      gstPercent: 12,
      tradePriceWithTax: 313.6,
      notes: 'Saffron, Amla rich',
    }),
  ];

  const report = buildCategoryWisePriceList(products, {
    search: '',
    category: 'All',
    status: 'All',
  });

  const csv = formatPriceListCsv(
    report,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi',
    '2026-12-12'
  );

  assert.match(csv, /Category,Product Code,Product Name,Pack Size,MRP \(INR\),Trade Price \(INR\),GST \(%\),GST Amount \(INR\),Trade Price w\/ Tax \(INR\),Status,Details \/ Notes/);
  assert.match(csv, /"Chyawanprash ""Special"", Gold"/);
  assert.match(csv, /280\.00,12,33\.60,313\.60,Active,"Saffron, Amla rich"/);
});
