import { OrderDiscountInput, OrderDiscountType, Product, VisitOrderItem } from '../types';
import { buildWhatsAppHref } from './contactLinks';

export const ORDER_BILLING_LIMITS = {
  maxQuantity: 100_000,
  maxFreeQuantity: 100_000,
  maxUnitPrice: 10_000_000,
  maxGstPercent: 100,
  maxTaxable: 100_000_000,
  maxLineTotal: 200_000_000,
  maxDiscountPercent: 100,
} as const;

export const DEFAULT_ORDER_DISCOUNT: OrderDiscountInput = {
  discountType: 'percent',
  discountPercent: 0,
  discountAmount: 0,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatInrExact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

/**
 * Resolves the base Trade Price (ex-GST) for order billing.
 * Prefers product.tradePrice; if absent, backs out base rate from tradePriceWithTax;
 * otherwise falls back to MRP for legacy products without trade price configured.
 */
export function resolveProductTradePrice(
  product: Pick<Product, 'mrp' | 'tradePrice' | 'gstPercent' | 'tradePriceWithTax'>
): number {
  if (
    typeof product.tradePrice === 'number' &&
    Number.isFinite(product.tradePrice) &&
    product.tradePrice > 0
  ) {
    return round2(Math.min(ORDER_BILLING_LIMITS.maxUnitPrice, product.tradePrice));
  }
  if (
    typeof product.tradePriceWithTax === 'number' &&
    Number.isFinite(product.tradePriceWithTax) &&
    product.tradePriceWithTax > 0
  ) {
    const gst = resolveProductGstPercent(product);
    const base = gst > 0 ? product.tradePriceWithTax / (1 + gst / 100) : product.tradePriceWithTax;
    return round2(Math.min(ORDER_BILLING_LIMITS.maxUnitPrice, base));
  }
  if (typeof product.mrp === 'number' && Number.isFinite(product.mrp) && product.mrp > 0) {
    return round2(Math.min(ORDER_BILLING_LIMITS.maxUnitPrice, product.mrp));
  }
  return 0;
}

export function resolveProductGstPercent(
  product: Pick<Product, 'gstPercent'>
): number {
  if (
    typeof product.gstPercent === 'number' &&
    Number.isFinite(product.gstPercent) &&
    product.gstPercent >= 0
  ) {
    return round2(Math.min(ORDER_BILLING_LIMITS.maxGstPercent, product.gstPercent));
  }
  return 0;
}

export interface OrderLineBreakdown {
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
}

/**
 * Computes Trade Value (quantity * tradePrice), separate GST amount, and Total Line Value.
 * Free quantity is tracked for dispatch/scheme reporting and NEVER increases taxable value or GST.
 */
export function calculateOrderLineBreakdown(params: {
  quantity: number;
  freeQuantity?: number;
  unitPrice: number;
  gstPercent?: number;
}): OrderLineBreakdown {
  const quantity = Number.isFinite(params.quantity)
    ? Math.max(0, Math.min(ORDER_BILLING_LIMITS.maxQuantity, Math.floor(params.quantity)))
    : 0;
  const freeQuantity = Number.isFinite(params.freeQuantity ?? 0)
    ? Math.max(
        0,
        Math.min(ORDER_BILLING_LIMITS.maxFreeQuantity, Math.floor(params.freeQuantity ?? 0))
      )
    : 0;
  const unitPrice = Number.isFinite(params.unitPrice)
    ? Math.max(0, Math.min(ORDER_BILLING_LIMITS.maxUnitPrice, round2(params.unitPrice)))
    : 0;
  const gstPercent = Number.isFinite(params.gstPercent ?? 0)
    ? Math.max(0, Math.min(ORDER_BILLING_LIMITS.maxGstPercent, round2(params.gstPercent ?? 0)))
    : 0;

  const taxableAmount = Math.min(
    ORDER_BILLING_LIMITS.maxTaxable,
    round2(quantity * unitPrice)
  );
  const gstAmount = Math.min(
    ORDER_BILLING_LIMITS.maxTaxable,
    round2((taxableAmount * gstPercent) / 100)
  );
  const lineTotal = Math.min(
    ORDER_BILLING_LIMITS.maxLineTotal,
    round2(taxableAmount + gstAmount)
  );

  return {
    quantity,
    freeQuantity,
    unitPrice,
    gstPercent,
    taxableAmount,
    gstAmount,
    lineTotal,
  };
}

export interface OrderGstSlabSummary {
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
}

export interface OrderBillingSummary {
  itemCount: number;
  totalPaidQty: number;
  totalFreeQty: number;
  totalUnits: number;
  tradeSubtotal: number;
  totalGst: number;
  grossTotal: number;
  discountType: OrderDiscountType;
  discountPercent: number;
  discountAmount: number;
  grandTotal: number; // Net payable total = grossTotal - discountAmount
  gstSlabs: OrderGstSlabSummary[];
}

export function sanitizeOrderDiscount(
  grossTotal: number,
  input?: Partial<OrderDiscountInput> | null
): {
  discountType: OrderDiscountType;
  discountPercent: number;
  discountAmount: number;
  netTotal: number;
} {
  const safeGross =
    Number.isFinite(grossTotal) && grossTotal > 0
      ? Math.min(ORDER_BILLING_LIMITS.maxLineTotal, round2(grossTotal))
      : 0;
  const discountType: OrderDiscountType =
    input?.discountType === 'amount' ? 'amount' : 'percent';

  if (safeGross <= 0 || !input) {
    return {
      discountType,
      discountPercent: 0,
      discountAmount: 0,
      netTotal: safeGross,
    };
  }

  if (discountType === 'percent') {
    const rawPct = Number(input.discountPercent ?? 0);
    const discountPercent = Number.isFinite(rawPct)
      ? Math.max(0, Math.min(ORDER_BILLING_LIMITS.maxDiscountPercent, round2(rawPct)))
      : 0;
    const discountAmount = Math.min(
      safeGross,
      round2((safeGross * discountPercent) / 100)
    );
    const netTotal = round2(Math.max(0, safeGross - discountAmount));
    return { discountType, discountPercent, discountAmount, netTotal };
  }

  const rawAmt = Number(input.discountAmount ?? 0);
  const discountAmount = Number.isFinite(rawAmt)
    ? Math.max(0, Math.min(safeGross, round2(rawAmt)))
    : 0;
  const discountPercent =
    safeGross > 0 ? round2((discountAmount / safeGross) * 100) : 0;
  const netTotal = round2(Math.max(0, safeGross - discountAmount));
  return { discountType, discountPercent, discountAmount, netTotal };
}

export function calculateOrderSummary(
  items: Array<
    Pick<
      VisitOrderItem,
      'quantity' | 'freeQuantity' | 'unitPrice' | 'gstPercent' | 'taxableAmount' | 'gstAmount' | 'lineTotal'
    >
  >,
  fallbackOrderValue = 0,
  discount?: Partial<OrderDiscountInput> | null
): OrderBillingSummary {
  if (!items || items.length === 0) {
    const safeFallback =
      Number.isFinite(fallbackOrderValue) && fallbackOrderValue > 0
        ? round2(fallbackOrderValue)
        : 0;
    const disc = sanitizeOrderDiscount(safeFallback, discount);
    return {
      itemCount: 0,
      totalPaidQty: 0,
      totalFreeQty: 0,
      totalUnits: 0,
      tradeSubtotal: safeFallback,
      totalGst: 0,
      grossTotal: safeFallback,
      discountType: disc.discountType,
      discountPercent: disc.discountPercent,
      discountAmount: disc.discountAmount,
      grandTotal: disc.netTotal,
      gstSlabs: [],
    };
  }

  let totalPaidQty = 0;
  let totalFreeQty = 0;
  let tradeSubtotalRaw = 0;
  let totalGstRaw = 0;
  const slabMap = new Map<number, { taxable: number; gst: number }>();

  for (const item of items) {
    const breakdown = calculateOrderLineBreakdown({
      quantity: item.quantity,
      freeQuantity: item.freeQuantity ?? 0,
      unitPrice: item.unitPrice,
      gstPercent: item.gstPercent ?? 0,
    });
    totalPaidQty += breakdown.quantity;
    totalFreeQty += breakdown.freeQuantity;
    tradeSubtotalRaw += breakdown.taxableAmount;
    totalGstRaw += breakdown.gstAmount;

    if (breakdown.gstPercent > 0 && breakdown.gstAmount > 0) {
      const existing = slabMap.get(breakdown.gstPercent) ?? { taxable: 0, gst: 0 };
      existing.taxable = round2(existing.taxable + breakdown.taxableAmount);
      existing.gst = round2(existing.gst + breakdown.gstAmount);
      slabMap.set(breakdown.gstPercent, existing);
    }
  }

  const tradeSubtotal = Math.min(ORDER_BILLING_LIMITS.maxTaxable, round2(tradeSubtotalRaw));
  const totalGst = Math.min(ORDER_BILLING_LIMITS.maxTaxable, round2(totalGstRaw));
  const grossTotal = Math.min(
    ORDER_BILLING_LIMITS.maxLineTotal,
    round2(tradeSubtotal + totalGst)
  );
  const disc = sanitizeOrderDiscount(grossTotal, discount);

  const gstSlabs = Array.from(slabMap.entries())
    .map(([gstPercent, val]) => ({
      gstPercent,
      taxableAmount: val.taxable,
      gstAmount: val.gst,
    }))
    .sort((a, b) => a.gstPercent - b.gstPercent);

  return {
    itemCount: items.length,
    totalPaidQty,
    totalFreeQty,
    totalUnits: totalPaidQty + totalFreeQty,
    tradeSubtotal,
    totalGst,
    grossTotal,
    discountType: disc.discountType,
    discountPercent: disc.discountPercent,
    discountAmount: disc.discountAmount,
    grandTotal: disc.netTotal,
    gstSlabs,
  };
}

export interface OrderConfirmationData {
  visitId: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  dealerPhone: string;
  dealerRouteName: string;
  date: string;
  purpose: string;
  salespersonName: string;
  orderItems: VisitOrderItem[];
  orderValue: number;
  discountType?: OrderDiscountType;
  discountPercent?: number;
  discountAmount?: number;
  dispatchDate?: string;
  notes?: string;
}

function formatReadableOrderDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatOrderWhatsAppMessage(
  order: OrderConfirmationData,
  companyName: string,
  companyAddress?: string
): string {
  const summary = calculateOrderSummary(
    order.orderItems,
    order.orderValue,
    order.discountAmount || order.discountPercent
      ? {
          discountType: order.discountType ?? 'percent',
          discountPercent: order.discountPercent ?? 0,
          discountAmount: order.discountAmount ?? 0,
        }
      : undefined
  );
  const lines: string[] = [];

  const isTelephonic = order.purpose === 'Telephonic Order';
  lines.push(`*${companyName}*`);
  if (companyAddress) {
    lines.push(companyAddress);
  }
  lines.push(isTelephonic ? `*Telephonic Order Confirmation*` : `*Order Confirmation*`);
  lines.push('');
  lines.push(
    `Dealer: *${order.dealerName}*${order.dealerCode ? ` (${order.dealerCode})` : ''}`
  );
  if (order.dealerRouteName) {
    lines.push(`Route: ${order.dealerRouteName}`);
  }
  if (isTelephonic) {
    lines.push(`Order Type: Telephonic Order`);
  }
  lines.push(`Date: ${formatReadableOrderDate(order.date)}`);
  if (order.dispatchDate && /^\d{4}-\d{2}-\d{2}$/.test(order.dispatchDate)) {
    lines.push(`Dispatch Date: ${formatReadableOrderDate(order.dispatchDate)}`);
  }
  if (order.salespersonName) {
    lines.push(`Salesperson: ${order.salespersonName}`);
  }

  if (order.orderItems.length > 0) {
    lines.push('');
    lines.push('*Order Details:*');
    order.orderItems.forEach((item, idx) => {
      const b = calculateOrderLineBreakdown({
        quantity: item.quantity,
        freeQuantity: item.freeQuantity ?? 0,
        unitPrice: item.unitPrice,
        gstPercent: item.gstPercent ?? 0,
      });
      const pack = item.packSize ? ` (${item.packSize})` : '';
      const qtyPart =
        b.freeQuantity > 0
          ? `Qty: ${b.quantity} + ${b.freeQuantity} Free`
          : `Qty: ${b.quantity}`;
      lines.push(`${idx + 1}. *${item.productName}*${pack}`);
      if (b.gstPercent > 0) {
        lines.push(
          `   ${qtyPart} | Trade Rate: ${formatInrExact(b.unitPrice)} | Value: ${formatInrExact(b.taxableAmount)} + GST ${b.gstPercent}% (${formatInrExact(b.gstAmount)}) = ${formatInrExact(b.lineTotal)}`
        );
      } else {
        lines.push(
          `   ${qtyPart} | Trade Rate: ${formatInrExact(b.unitPrice)} | Value: ${formatInrExact(b.taxableAmount)}`
        );
      }
    });

    lines.push('');
    lines.push('*Order Summary:*');
    lines.push(
      summary.totalFreeQty > 0
        ? `Total Qty: ${summary.totalPaidQty} Paid + ${summary.totalFreeQty} Free`
        : `Total Qty: ${summary.totalPaidQty}`
    );
    lines.push(`Trade Value (Subtotal): ${formatInrExact(summary.tradeSubtotal)}`);
    lines.push(`GST: ${formatInrExact(summary.totalGst)}`);
    if (summary.discountAmount > 0) {
      lines.push(`Total (Trade + GST): ${formatInrExact(summary.grossTotal)}`);
      const discLabel =
        summary.discountType === 'percent' && summary.discountPercent > 0
          ? `Discount (${summary.discountPercent}%)`
          : 'Discount';
      lines.push(`${discLabel}: -${formatInrExact(summary.discountAmount)}`);
      lines.push(`*Net Payable Total: ${formatInrExact(summary.grandTotal)}*`);
    } else {
      lines.push(`*Grand Total: ${formatInrExact(summary.grandTotal)}*`);
    }
  } else {
    lines.push('');
    lines.push(`*Order Total: ${formatInrExact(summary.grandTotal)}*`);
  }

  if (order.notes && order.notes.trim()) {
    lines.push('');
    lines.push(`Note: ${order.notes.trim()}`);
  }

  lines.push('');
  lines.push('Thank you for your order!');

  return lines.join('\n');
}

export function buildOrderWhatsAppHref(
  order: OrderConfirmationData,
  companyName: string,
  companyAddress?: string
): string | null {
  const message = formatOrderWhatsAppMessage(order, companyName, companyAddress);
  return buildWhatsAppHref(order.dealerPhone, message);
}
