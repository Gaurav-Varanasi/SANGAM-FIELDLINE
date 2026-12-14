import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderWhatsAppHref,
  calculateOrderLineBreakdown,
  calculateOrderSummary,
  formatOrderWhatsAppMessage,
  resolveProductGstPercent,
  resolveProductTradePrice,
  sanitizeOrderDiscount,
} from './orderBilling';

test('resolveProductTradePrice uses base Trade Price (ex-GST) before backing out tax or MRP', () => {
  assert.equal(
    resolveProductTradePrice({
      mrp: 220,
      tradePrice: 140,
      gstPercent: 12,
      tradePriceWithTax: 156.8,
    }),
    140
  );
  assert.equal(
    resolveProductTradePrice({
      mrp: 220,
      tradePrice: 0,
      gstPercent: 12,
      tradePriceWithTax: 156.8,
    }),
    140
  );
  assert.equal(
    resolveProductTradePrice({
      mrp: 185,
      tradePrice: undefined,
      gstPercent: undefined,
      tradePriceWithTax: undefined,
    }),
    185
  );
  assert.equal(resolveProductGstPercent({ gstPercent: 12 }), 12);
  assert.equal(resolveProductGstPercent({ gstPercent: undefined }), 0);
});

test('calculateOrderLineBreakdown computes Trade Value, separate GST, and Grand Total without charging Free Qty', () => {
  const line = calculateOrderLineBreakdown({
    quantity: 10,
    freeQuantity: 2,
    unitPrice: 140,
    gstPercent: 12,
  });

  assert.equal(line.quantity, 10);
  assert.equal(line.freeQuantity, 2);
  assert.equal(line.taxableAmount, 1400);
  assert.equal(line.gstAmount, 168);
  assert.equal(line.lineTotal, 1568);

  // Pure free sample / scheme item (0 paid + 3 free) has zero financial value
  const freeOnly = calculateOrderLineBreakdown({
    quantity: 0,
    freeQuantity: 3,
    unitPrice: 140,
    gstPercent: 12,
  });
  assert.equal(freeOnly.quantity, 0);
  assert.equal(freeOnly.freeQuantity, 3);
  assert.equal(freeOnly.taxableAmount, 0);
  assert.equal(freeOnly.gstAmount, 0);
  assert.equal(freeOnly.lineTotal, 0);
});

test('calculateOrderSummary aggregates paid qty, free qty, trade subtotal, separate GST slabs, and grand total', () => {
  const summary = calculateOrderSummary([
    {
      quantity: 10,
      freeQuantity: 2,
      unitPrice: 140,
      gstPercent: 12,
      lineTotal: 1568,
    },
    {
      quantity: 5,
      freeQuantity: 1,
      unitPrice: 200,
      gstPercent: 5,
      lineTotal: 1050,
    },
    {
      quantity: 4,
      freeQuantity: 0,
      unitPrice: 100,
      gstPercent: 12,
      lineTotal: 448,
    },
  ]);

  assert.equal(summary.itemCount, 3);
  assert.equal(summary.totalPaidQty, 19);
  assert.equal(summary.totalFreeQty, 3);
  assert.equal(summary.totalUnits, 22);
  assert.equal(summary.tradeSubtotal, 2800); // 1400 + 1000 + 400
  assert.equal(summary.totalGst, 266); // 168 + 50 + 48
  assert.equal(summary.grandTotal, 3066); // 2800 + 266
  assert.deepEqual(summary.gstSlabs, [
    { gstPercent: 5, taxableAmount: 1000, gstAmount: 50 },
    { gstPercent: 12, taxableAmount: 1800, gstAmount: 216 },
  ]);
});

test('formatOrderWhatsAppMessage and buildOrderWhatsAppHref build dealer WhatsApp confirmation link with Free Qty & separate GST', () => {
  const order = {
    visitId: 'vis_1',
    dealerId: 'dlr_1',
    dealerName: 'Kashi Ayurveda Kendra',
    dealerCode: 'DLR-101',
    dealerPhone: '9876543210',
    dealerRouteName: 'Lanka Beat',
    date: '2026-12-12',
    purpose: 'Order Collection',
    salespersonName: 'Amit Sharma',
    orderValue: 1568,
    orderItems: [
      {
        productId: 'prd_1',
        productCode: 'PRD-101',
        productName: 'Dashmularishta',
        packSize: '450 ml',
        quantity: 10,
        freeQuantity: 2,
        unitPrice: 140,
        gstPercent: 12,
        taxableAmount: 1400,
        gstAmount: 168,
        lineTotal: 1568,
      },
    ],
  };

  const msg = formatOrderWhatsAppMessage(
    order,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.match(msg, /SANGAM PHARMACEUTICALS/);
  assert.match(msg, /Kashi Ayurveda Kendra/);
  assert.match(msg, /Qty: 10 \+ 2 Free/);
  assert.match(msg, /Trade Rate: ₹140\.00/);
  assert.match(msg, /GST 12% \(₹168\.00\)/);
  assert.match(msg, /Trade Value \(Subtotal\): ₹1,400\.00/);
  assert.match(msg, /GST: ₹168\.00/);
  assert.match(msg, /Grand Total: ₹1,568\.00/);

  const href = buildOrderWhatsAppHref(
    order,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.ok(href && href.startsWith('https://wa.me/919876543210?text='));

  const noPhoneHref = buildOrderWhatsAppHref(
    { ...order, dealerPhone: '' },
    'SANGAM PHARMACEUTICALS'
  );
  assert.equal(noPhoneHref, null);
});

test('sanitizeOrderDiscount and calculateOrderSummary apply percent and flat rupee discounts after Total', () => {
  const items = [
    {
      productId: 'p1',
      productCode: 'AYU-01',
      productName: 'Ashwagandharisht',
      packSize: '450ml',
      quantity: 10,
      freeQuantity: 2,
      unitPrice: 100,
      gstPercent: 12,
      taxableAmount: 1000,
      gstAmount: 120,
      lineTotal: 1120,
    },
  ];

  // 10% discount on grossTotal 1120 -> discount 112, netTotal 1008
  const pctSummary = calculateOrderSummary(items, 0, {
    discountType: 'percent',
    discountPercent: 10,
    discountAmount: 0,
  });
  assert.equal(pctSummary.tradeSubtotal, 1000);
  assert.equal(pctSummary.totalGst, 120);
  assert.equal(pctSummary.grossTotal, 1120);
  assert.equal(pctSummary.discountType, 'percent');
  assert.equal(pctSummary.discountPercent, 10);
  assert.equal(pctSummary.discountAmount, 112);
  assert.equal(pctSummary.grandTotal, 1008);

  // Flat ₹120 discount on grossTotal 1120 -> netTotal 1000
  const amtSummary = calculateOrderSummary(items, 0, {
    discountType: 'amount',
    discountPercent: 0,
    discountAmount: 120,
  });
  assert.equal(amtSummary.grossTotal, 1120);
  assert.equal(amtSummary.discountType, 'amount');
  assert.equal(amtSummary.discountAmount, 120);
  assert.equal(amtSummary.discountPercent, 10.71);
  assert.equal(amtSummary.grandTotal, 1000);

  // Clamping: >100% or amount > grossTotal cannot produce negative netTotal
  const overPct = sanitizeOrderDiscount(500, {
    discountType: 'percent',
    discountPercent: 150,
  });
  assert.equal(overPct.discountPercent, 100);
  assert.equal(overPct.discountAmount, 500);
  assert.equal(overPct.netTotal, 0);

  const overAmt = sanitizeOrderDiscount(500, {
    discountType: 'amount',
    discountAmount: 900,
  });
  assert.equal(overAmt.discountAmount, 500);
  assert.equal(overAmt.netTotal, 0);

  // WhatsApp message includes Total (Trade + GST), Discount, and Net Payable Total when discount > 0
  const msgWithDiscount = formatOrderWhatsAppMessage(
    {
      visitId: 'vis-disc-1',
      dealerId: 'dlr-1',
      dealerName: 'Kashi Ayurveda Kendra',
      dealerCode: 'DLR-01',
      dealerPhone: '9876543210',
      dealerRouteName: 'Lanka Beat',
      date: '2026-12-12',
      purpose: 'Order Collection',
      salespersonName: 'Ravi Kumar',
      orderItems: items,
      orderValue: 1008,
      discountType: 'percent',
      discountPercent: 10,
      discountAmount: 112,
    },
    'SANGAM PHARMACEUTICALS'
  );
  assert.match(msgWithDiscount, /Total \(Trade \+ GST\): ₹1,120\.00/);
  assert.match(msgWithDiscount, /Discount \(10%\): -₹112\.00/);
  assert.match(msgWithDiscount, /Net Payable Total: ₹1,008\.00/);

  const telephonicMsg = formatOrderWhatsAppMessage(
    {
      visitId: 'vis-phone-1',
      dealerId: 'dlr-2',
      dealerName: 'Shree Ganesh Medical',
      dealerCode: 'DLR-02',
      dealerPhone: '9876543211',
      dealerRouteName: 'Sigra Beat',
      date: '2026-12-12',
      purpose: 'Telephonic Order',
      salespersonName: 'Ravi Kumar',
      orderItems: items,
      orderValue: 1120,
    },
    'SANGAM PHARMACEUTICALS'
  );
  assert.match(telephonicMsg, /\*Telephonic Order Confirmation\*/);
  assert.match(telephonicMsg, /Order Type: Telephonic Order/);
});

