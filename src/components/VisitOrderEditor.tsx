import { useMemo, useState } from 'react';
import { Minus, PackagePlus, Plus, Search, X } from 'lucide-react';
import {
  Dealer,
  OrderDiscountInput,
  OrderDiscountType,
  Product,
  VisitOrderItem,
} from '../types';
import {
  ORDER_ITEM_LIMITS,
  PRODUCT_LIMITS,
  formatCurrencyExact,
  mergeDealerProductIds,
} from '../utils/visitLogic';
import {
  DEFAULT_ORDER_DISCOUNT,
  calculateOrderLineBreakdown,
  calculateOrderSummary,
  resolveProductGstPercent,
  resolveProductTradePrice,
  sanitizeOrderDiscount,
} from '../utils/orderBilling';

interface VisitOrderEditorProps {
  dealer?: Dealer;
  products: Product[];
  orderItems: VisitOrderItem[];
  newlyMappedProductIds: string[];
  discount?: OrderDiscountInput;
  onChangeOrderItems: (items: VisitOrderItem[]) => void;
  onChangeNewlyMappedProductIds: (ids: string[]) => void;
  onChangeDiscount?: (next: OrderDiscountInput) => void;
}

interface EditorRowMeta {
  productId: string;
  code: string;
  name: string;
  packSize: string;
  defaultTradePrice: number;
  defaultGstPercent: number;
  isNewMapping: boolean;
  isDiscontinued: boolean;
}

export function VisitOrderEditor({
  dealer,
  products,
  orderItems,
  newlyMappedProductIds,
  discount = DEFAULT_ORDER_DISCOUNT,
  onChangeOrderItems,
  onChangeNewlyMappedProductIds,
  onChangeDiscount,
}: VisitOrderEditorProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [rateOverrides, setRateOverrides] = useState<Record<string, string>>({});
  const [gstOverrides, setGstOverrides] = useState<Record<string, string>>({});

  const productsById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const orderItemsByProductId = useMemo(
    () => new Map(orderItems.map((item) => [item.productId, item])),
    [orderItems]
  );

  const existingMappedSet = useMemo(
    () => new Set(dealer?.productIds ?? []),
    [dealer?.productIds]
  );

  const newlyMappedSet = useMemo(
    () => new Set(newlyMappedProductIds),
    [newlyMappedProductIds]
  );

  const effectiveMappedIds = useMemo(
    () => mergeDealerProductIds(dealer?.productIds, newlyMappedProductIds),
    [dealer?.productIds, newlyMappedProductIds]
  );

  const effectiveMappedSet = useMemo(
    () => new Set(effectiveMappedIds),
    [effectiveMappedIds]
  );

  const displayedRows = useMemo(() => {
    const rowIds = new Set<string>(effectiveMappedIds);
    for (const item of orderItems) {
      rowIds.add(item.productId);
    }

    const list: EditorRowMeta[] = [];

    for (const id of rowIds) {
      const product = productsById.get(id);
      const existingLine = orderItemsByProductId.get(id);
      if (product) {
        list.push({
          productId: product.id,
          code: product.code,
          name: product.name,
          packSize: product.packSize,
          defaultTradePrice: resolveProductTradePrice(product),
          defaultGstPercent: resolveProductGstPercent(product),
          isNewMapping:
            newlyMappedSet.has(product.id) && !existingMappedSet.has(product.id),
          isDiscontinued: product.status === 'Discontinued',
        });
      } else if (existingLine) {
        list.push({
          productId: existingLine.productId,
          code: existingLine.productCode,
          name: existingLine.productName,
          packSize: existingLine.packSize,
          defaultTradePrice: existingLine.unitPrice,
          defaultGstPercent: existingLine.gstPercent ?? 0,
          isNewMapping: false,
          isDiscontinued: false,
        });
      }
    }

    return list.sort((a, b) => {
      if (a.isNewMapping !== b.isNewMapping) return a.isNewMapping ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [
    effectiveMappedIds,
    orderItems,
    productsById,
    orderItemsByProductId,
    newlyMappedSet,
    existingMappedSet,
  ]);

  const unmappedCatalogProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return products
      .filter((p) => !effectiveMappedSet.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return [p.code, p.name, p.category, p.packSize]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'Active' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [products, effectiveMappedSet, pickerSearch]);

  const atDealerMappingCap = effectiveMappedIds.length >= PRODUCT_LIMITS.maxPerDealer;

  const summary = useMemo(
    () => calculateOrderSummary(orderItems, 0, discount),
    [orderItems, discount]
  );

  const handleDiscountTypeChange = (nextType: OrderDiscountType) => {
    if (!onChangeDiscount) return;
    if (nextType === discount.discountType) return;
    const sanitized = sanitizeOrderDiscount(summary.grossTotal, {
      discountType: nextType,
      discountPercent: nextType === 'percent' ? summary.discountPercent : 0,
      discountAmount: nextType === 'amount' ? summary.discountAmount : 0,
    });
    onChangeDiscount({
      discountType: sanitized.discountType,
      discountPercent: sanitized.discountPercent,
      discountAmount: sanitized.discountAmount,
    });
  };

  const handleDiscountValueChange = (rawVal: string) => {
    if (!onChangeDiscount) return;
    const parsed = rawVal.trim() === '' ? 0 : Number(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const sanitized = sanitizeOrderDiscount(summary.grossTotal, {
      discountType: discount.discountType,
      discountPercent: discount.discountType === 'percent' ? parsed : 0,
      discountAmount: discount.discountType === 'amount' ? parsed : 0,
    });
    onChangeDiscount({
      discountType: sanitized.discountType,
      discountPercent: sanitized.discountPercent,
      discountAmount: sanitized.discountAmount,
    });
  };

  const upsertLineItem = (
    row: Pick<
      EditorRowMeta,
      'productId' | 'code' | 'name' | 'packSize' | 'defaultTradePrice' | 'defaultGstPercent'
    >,
    updates: {
      quantity?: number;
      freeQuantity?: number;
      unitPrice?: number;
      gstPercent?: number;
    }
  ) => {
    const existing = orderItemsByProductId.get(row.productId);
    const rateOverrideStr = rateOverrides[row.productId];
    const gstOverrideStr = gstOverrides[row.productId];

    const resolvedQty =
      updates.quantity !== undefined ? updates.quantity : existing?.quantity ?? 0;
    const resolvedFreeQty =
      updates.freeQuantity !== undefined
        ? updates.freeQuantity
        : existing?.freeQuantity ?? 0;

    const resolvedPrice =
      updates.unitPrice !== undefined
        ? updates.unitPrice
        : existing
          ? existing.unitPrice
          : rateOverrideStr !== undefined && rateOverrideStr !== ''
            ? Number(rateOverrideStr)
            : row.defaultTradePrice;

    const resolvedGst =
      updates.gstPercent !== undefined
        ? updates.gstPercent
        : existing && existing.gstPercent !== undefined
          ? existing.gstPercent
          : gstOverrideStr !== undefined && gstOverrideStr !== ''
            ? Number(gstOverrideStr)
            : row.defaultGstPercent;

    const breakdown = calculateOrderLineBreakdown({
      quantity: resolvedQty,
      freeQuantity: resolvedFreeQty,
      unitPrice: resolvedPrice,
      gstPercent: resolvedGst,
    });

    if (breakdown.quantity <= 0 && breakdown.freeQuantity <= 0) {
      onChangeOrderItems(orderItems.filter((item) => item.productId !== row.productId));
      return;
    }

    const nextItem: VisitOrderItem = {
      productId: row.productId,
      productCode: row.code,
      productName: row.name,
      packSize: row.packSize,
      quantity: breakdown.quantity,
      freeQuantity: breakdown.freeQuantity,
      unitPrice: breakdown.unitPrice,
      gstPercent: breakdown.gstPercent,
      taxableAmount: breakdown.taxableAmount,
      gstAmount: breakdown.gstAmount,
      lineTotal: breakdown.lineTotal,
    };

    if (existing) {
      onChangeOrderItems(
        orderItems.map((item) =>
          item.productId === row.productId ? nextItem : item
        )
      );
    } else if (orderItems.length < ORDER_ITEM_LIMITS.maxItems) {
      onChangeOrderItems([...orderItems, nextItem]);
    }
  };

  const handleMapAndAddProduct = (product: Product) => {
    if (atDealerMappingCap) return;
    if (!existingMappedSet.has(product.id) && !newlyMappedSet.has(product.id)) {
      onChangeNewlyMappedProductIds([...newlyMappedProductIds, product.id]);
    }
    const defaultTradePrice = resolveProductTradePrice(product);
    const defaultGstPercent = resolveProductGstPercent(product);
    upsertLineItem(
      {
        productId: product.id,
        code: product.code,
        name: product.name,
        packSize: product.packSize,
        defaultTradePrice,
        defaultGstPercent,
      },
      {
        quantity: 1,
        freeQuantity: 0,
        unitPrice: defaultTradePrice,
        gstPercent: defaultGstPercent,
      }
    );
  };

  const handleRemoveNewMapping = (productId: string) => {
    onChangeNewlyMappedProductIds(
      newlyMappedProductIds.filter((id) => id !== productId)
    );
    onChangeOrderItems(orderItems.filter((item) => item.productId !== productId));
  };

  if (!dealer) {
    return (
      <div className="p-3.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/60">
        <p className="text-xs font-medium text-slate-700">Product Order</p>
        <p className="mt-0.5 text-xs text-slate-500">
          Select a dealer above to load their mapped products and calculate Trade Value,
          GST, and Total Order Value automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900">
            Product Order
            <span className="ml-1.5 font-normal text-slate-500">
              ({displayedRows.length} mapped)
            </span>
          </p>
          <p className="text-[11px] text-slate-500">
            Calculated on Trade Price with Free Qty &amp; separate GST per item.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setPickerOpen((prev) => !prev);
            setPickerSearch('');
          }}
          disabled={products.length === 0 || (atDealerMappingCap && !pickerOpen)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:border-slate-500 hover:text-slate-950 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          {pickerOpen ? (
            <>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Close Picker</span>
            </>
          ) : (
            <>
              <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Map New Product</span>
            </>
          )}
        </button>
      </div>

      {pickerOpen && (
        <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-700">
              Add a catalog product to this order and map it to {dealer.name}
            </p>
            {atDealerMappingCap && (
              <span className="text-[11px] text-amber-700">
                Max {PRODUCT_LIMITS.maxPerDealer} products per dealer reached
              </span>
            )}
          </div>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search catalog products to map"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Search catalog by name, code, or category..."
              className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
            />
          </div>

          {unmappedCatalogProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-1.5">
              {products.length === 0
                ? 'No products exist in the catalog yet.'
                : pickerSearch.trim()
                  ? 'No unmapped products match your search.'
                  : 'All catalog products are already mapped to this dealer.'}
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/80 border border-slate-200 rounded-md bg-white">
              {unmappedCatalogProducts.map((product) => {
                const tradePrice = resolveProductTradePrice(product);
                const gstPct = resolveProductGstPercent(product);
                return (
                  <div
                    key={product.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">
                        {product.name}
                        {product.status === 'Discontinued' && (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            (Discontinued)
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        <span className="font-mono">{product.code}</span>
                        {product.packSize ? ` · ${product.packSize}` : ''}
                        <span className="font-mono tabular-nums">
                          {' '}
                          · Trade {formatCurrencyExact(tradePrice)}
                          {gstPct > 0 ? ` + ${gstPct}% GST` : ''}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={atDealerMappingCap}
                      onClick={() => handleMapAndAddProduct(product)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Map &amp; Add</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {displayedRows.length === 0 ? (
        <div className="px-3.5 py-4 text-center">
          <p className="text-xs text-slate-500">
            {products.length === 0
              ? 'No products are in the catalog yet. You can still enter a manual order value below.'
              : `No products mapped to ${dealer.name} yet. Click "Map New Product" above to add products to this order.`}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-medium text-slate-500">
                <th className="py-2 pl-3.5 pr-2 font-medium">Product</th>
                <th className="py-2 px-1.5 font-medium text-right whitespace-nowrap">
                  Trade Price
                </th>
                <th className="py-2 px-1.5 font-medium text-center whitespace-nowrap">
                  Qty
                </th>
                <th className="py-2 px-1.5 font-medium text-center whitespace-nowrap">
                  Free Qty
                </th>
                <th className="py-2 px-1.5 font-medium text-right whitespace-nowrap">
                  GST %
                </th>
                <th className="py-2 pl-2 pr-3.5 font-medium text-right whitespace-nowrap">
                  Value
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.map((row) => {
                const line = orderItemsByProductId.get(row.productId);
                const qty = line?.quantity ?? 0;
                const freeQty = line?.freeQuantity ?? 0;
                const isActive = qty > 0 || freeQty > 0;

                const rateDisplay =
                  rateOverrides[row.productId] !== undefined
                    ? rateOverrides[row.productId]
                    : String(line ? line.unitPrice : row.defaultTradePrice);
                const numericRate =
                  rateDisplay.trim() === ''
                    ? 0
                    : Number.isFinite(Number(rateDisplay))
                      ? Number(rateDisplay)
                      : row.defaultTradePrice;

                const gstDisplay =
                  gstOverrides[row.productId] !== undefined
                    ? gstOverrides[row.productId]
                    : String(
                        line && line.gstPercent !== undefined
                          ? line.gstPercent
                          : row.defaultGstPercent
                      );
                const numericGst =
                  gstDisplay.trim() === ''
                    ? 0
                    : Number.isFinite(Number(gstDisplay))
                      ? Number(gstDisplay)
                      : row.defaultGstPercent;

                const breakdown = calculateOrderLineBreakdown({
                  quantity: qty,
                  freeQuantity: freeQty,
                  unitPrice: numericRate,
                  gstPercent: numericGst,
                });

                return (
                  <tr
                    key={row.productId}
                    className={isActive ? 'bg-emerald-50/40' : 'bg-white'}
                  >
                    <td className="py-2 pl-3.5 pr-2 align-middle">
                      <div className="min-w-0 max-w-[180px]">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {row.name}
                          </p>
                          {row.isNewMapping && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 whitespace-nowrap shrink-0">
                              New
                              <button
                                type="button"
                                onClick={() => handleRemoveNewMapping(row.productId)}
                                aria-label={`Remove new mapping for ${row.name}`}
                                className="text-slate-400 hover:text-red-600"
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          <span className="font-mono">{row.code}</span>
                          {row.packSize ? ` · ${row.packSize}` : ''}
                          {row.isDiscontinued ? ' · Discontinued' : ''}
                        </p>
                      </div>
                    </td>

                    <td className="py-2 px-1.5 align-middle">
                      <div className="relative w-20 ml-auto">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-slate-400"
                        >
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Trade price for ${row.name}`}
                          value={rateDisplay}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRateOverrides((prev) => ({
                              ...prev,
                              [row.productId]: val,
                            }));
                            const parsed = val.trim() === '' ? 0 : Number(val);
                            if (isActive && Number.isFinite(parsed) && parsed >= 0) {
                              upsertLineItem(row, {
                                quantity: qty,
                                freeQuantity: freeQty,
                                unitPrice: parsed,
                                gstPercent: numericGst,
                              });
                            }
                          }}
                          className="w-full pl-4 pr-1 py-1 text-xs font-mono text-right text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none tabular-nums"
                        />
                      </div>
                    </td>

                    <td className="py-2 px-1.5 align-middle text-center">
                      <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${row.name}`}
                          disabled={qty <= 0}
                          onClick={() =>
                            upsertLineItem(row, {
                              quantity: Math.max(0, qty - 1),
                              freeQuantity: freeQty,
                              unitPrice: numericRate,
                              gstPercent: numericGst,
                            })
                          }
                          className="px-1.5 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                        >
                          <Minus className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <input
                          type="number"
                          min="0"
                          max={ORDER_ITEM_LIMITS.maxQuantity}
                          step="1"
                          aria-label={`Quantity for ${row.name}`}
                          value={qty === 0 ? '' : String(qty)}
                          placeholder="0"
                          onChange={(e) => {
                            const parsed =
                              e.target.value.trim() === '' ? 0 : Number(e.target.value);
                            upsertLineItem(row, {
                              quantity: parsed,
                              freeQuantity: freeQty,
                              unitPrice: numericRate,
                              gstPercent: numericGst,
                            });
                          }}
                          className="w-10 py-1 text-xs font-mono text-center text-slate-900 focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${row.name}`}
                          onClick={() =>
                            upsertLineItem(row, {
                              quantity: qty + 1,
                              freeQuantity: freeQty,
                              unitPrice: numericRate,
                              gstPercent: numericGst,
                            })
                          }
                          className="px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>

                    <td className="py-2 px-1.5 align-middle text-center">
                      <input
                        type="number"
                        min="0"
                        max={ORDER_ITEM_LIMITS.maxFreeQuantity}
                        step="1"
                        aria-label={`Free quantity for ${row.name}`}
                        value={freeQty === 0 ? '' : String(freeQty)}
                        placeholder="0"
                        onChange={(e) => {
                          const parsed =
                            e.target.value.trim() === '' ? 0 : Number(e.target.value);
                          upsertLineItem(row, {
                            quantity: qty,
                            freeQuantity: parsed,
                            unitPrice: numericRate,
                            gstPercent: numericGst,
                          });
                        }}
                        className="w-14 px-1.5 py-1 text-xs font-mono text-center text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none tabular-nums"
                      />
                    </td>

                    <td className="py-2 px-1.5 align-middle">
                      <div className="relative w-14 ml-auto">
                        <input
                          type="number"
                          min="0"
                          max={ORDER_ITEM_LIMITS.maxGstPercent}
                          step="0.5"
                          aria-label={`GST percentage for ${row.name}`}
                          value={gstDisplay}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGstOverrides((prev) => ({
                              ...prev,
                              [row.productId]: val,
                            }));
                            const parsed = val.trim() === '' ? 0 : Number(val);
                            if (
                              isActive &&
                              Number.isFinite(parsed) &&
                              parsed >= 0 &&
                              parsed <= 100
                            ) {
                              upsertLineItem(row, {
                                quantity: qty,
                                freeQuantity: freeQty,
                                unitPrice: numericRate,
                                gstPercent: parsed,
                              });
                            }
                          }}
                          className="w-full pl-1.5 pr-4 py-1 text-xs font-mono text-right text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none tabular-nums"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-slate-400"
                        >
                          %
                        </span>
                      </div>
                    </td>

                    <td className="py-2 pl-2 pr-3.5 align-middle text-right font-mono tabular-nums whitespace-nowrap">
                      {isActive ? (
                        <div>
                          <span className="block text-xs font-semibold text-slate-900">
                            {formatCurrencyExact(breakdown.taxableAmount)}
                          </span>
                          {breakdown.gstAmount > 0 && (
                            <span className="block text-[10px] text-slate-500">
                              +GST {formatCurrencyExact(breakdown.gstAmount)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(orderItems.length > 0 || newlyMappedProductIds.length > 0) && (
        <div className="px-3.5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
          <div className="text-slate-600 space-y-1">
            {orderItems.length > 0 && (
              <p>
                <span className="font-medium text-slate-900 tabular-nums">
                  {summary.itemCount}
                </span>{' '}
                item{summary.itemCount === 1 ? '' : 's'} ·{' '}
                <span className="font-medium text-slate-900 tabular-nums">
                  {summary.totalPaidQty}
                </span>{' '}
                paid
                {summary.totalFreeQty > 0 && (
                  <>
                    {' '}
                    +{' '}
                    <span className="font-medium text-emerald-700 tabular-nums">
                      {summary.totalFreeQty}
                    </span>{' '}
                    free
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onChangeOrderItems([])}
                  className="ml-2.5 text-[11px] text-slate-500 underline underline-offset-2 hover:text-slate-900"
                >
                  Clear order
                </button>
              </p>
            )}
            {summary.gstSlabs.length > 0 && (
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                GST breakdown:{' '}
                {summary.gstSlabs
                  .map(
                    (s) =>
                      `${s.gstPercent}% (${formatCurrencyExact(s.gstAmount)})`
                  )
                  .join(' · ')}
              </p>
            )}
            {newlyMappedProductIds.length > 0 && (
              <p className="text-[11px] text-emerald-700">
                +{newlyMappedProductIds.length} new product
                {newlyMappedProductIds.length === 1 ? '' : 's'} will be saved to{' '}
                {dealer.name}&apos;s mapped products
              </p>
            )}
          </div>

          {orderItems.length > 0 && (
            <div className="sm:min-w-[270px] space-y-1.5 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-200">
              <div className="flex items-center justify-between gap-4 text-[11px] text-slate-600">
                <span>Trade Value (Subtotal)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrencyExact(summary.tradeSubtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 text-[11px] text-slate-600">
                <span>GST (Separate)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  + {formatCurrencyExact(summary.totalGst)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-200 text-xs font-medium text-slate-900">
                <span>Total (Trade + GST)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrencyExact(summary.grossTotal)}
                </span>
              </div>

              {onChangeDiscount && (
                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-slate-600 font-medium whitespace-nowrap">
                    Discount
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div
                      role="group"
                      aria-label="Order discount unit"
                      className="inline-flex border border-slate-200 rounded-md overflow-hidden bg-white"
                    >
                      <button
                        type="button"
                        onClick={() => handleDiscountTypeChange('percent')}
                        className={`px-1.5 py-0.5 text-[11px] font-mono font-medium transition-colors ${
                          discount.discountType === 'percent'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDiscountTypeChange('amount')}
                        className={`px-1.5 py-0.5 text-[11px] font-mono font-medium border-l border-slate-200 transition-colors ${
                          discount.discountType === 'amount'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        ₹
                      </button>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={
                        discount.discountType === 'percent'
                          ? 100
                          : summary.grossTotal
                      }
                      step="0.01"
                      aria-label={
                        discount.discountType === 'percent'
                          ? 'Order discount percentage'
                          : 'Order discount amount in INR'
                      }
                      value={
                        discount.discountType === 'percent'
                          ? discount.discountPercent === 0
                            ? ''
                            : String(discount.discountPercent)
                          : discount.discountAmount === 0
                            ? ''
                            : String(discount.discountAmount)
                      }
                      placeholder="0"
                      onChange={(e) => handleDiscountValueChange(e.target.value)}
                      className="w-16 px-1.5 py-0.5 text-xs font-mono text-right text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none tabular-nums"
                    />
                    <span className="font-mono tabular-nums text-emerald-700 min-w-[68px] text-right">
                      {summary.discountAmount > 0
                        ? `− ${formatCurrencyExact(summary.discountAmount)}`
                        : '₹0.00'}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-200 text-xs font-semibold text-slate-900">
                <span>
                  {summary.discountAmount > 0
                    ? 'Net Order Total'
                    : 'Total Order Value'}
                </span>
                <span className="font-mono text-sm tabular-nums">
                  {formatCurrencyExact(summary.grandTotal)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
