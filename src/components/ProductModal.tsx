import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Product, ProductCategory, ProductFormInput, ProductStatus } from '../types';
import {
  PRODUCT_CATEGORIES,
  formatCurrencyExact,
  generateNextProductCode,
  roundMoney,
  sanitizeProductPricing,
  validateProductInput,
} from '../utils/visitLogic';

interface ProductModalProps {
  open: boolean;
  product?: Product | null;
  existingProducts: Product[];
  onClose: () => void;
  onSubmit: (
    input: ProductFormInput,
    editingProduct: Product | null
  ) => Promise<void> | void;
}

function buildInitialProductForm(
  product: Product | null | undefined,
  existingProducts: Product[]
): ProductFormInput {
  if (product) {
    return {
      code: product.code,
      name: product.name,
      category: product.category,
      packSize: product.packSize,
      mrp: product.mrp > 0 ? String(product.mrp) : '',
      tradePrice:
        typeof product.tradePrice === 'number' && product.tradePrice > 0
          ? String(product.tradePrice)
          : '',
      gstPercent:
        typeof product.gstPercent === 'number' &&
        (product.gstPercent > 0 || (product.tradePrice ?? 0) > 0)
          ? String(product.gstPercent)
          : '',
      status: product.status,
      notes: product.notes,
    };
  }
  return {
    code: generateNextProductCode(existingProducts),
    name: '',
    category: 'Aasav - Aarisht',
    packSize: '',
    mrp: '',
    tradePrice: '',
    gstPercent: '',
    status: 'Active',
    notes: '',
  };
}

export function ProductModal({
  open,
  product = null,
  existingProducts,
  onClose,
  onSubmit,
}: ProductModalProps) {
  const isEditing = Boolean(product);
  const [form, setForm] = useState<ProductFormInput>(() =>
    buildInitialProductForm(product, existingProducts)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(buildInitialProductForm(product, existingProducts));
      setErrors({});
      setSubmitting(false);
    }
  }, [open, product, existingProducts]);

  if (!open) return null;

  const updateField = <K extends keyof ProductFormInput>(
    key: K,
    value: ProductFormInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const livePricing = sanitizeProductPricing(form.tradePrice, form.gstPercent);
  const liveGstAmount = roundMoney(livePricing.tradePriceWithTax - livePricing.tradePrice);
  const hasTradePriceInput = (form.tradePrice ?? '').trim() !== '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors = validateProductInput(form, existingProducts, product?.id ?? null);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(form, product);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={submitting ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="product-modal-title" className="text-base font-semibold text-slate-900">
              {isEditing ? 'Edit Product' : 'Add Product'}
            </h2>
            {product && (
              <p className="mt-0.5 text-xs font-mono text-slate-500">{product.code}</p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={isEditing ? 'Close edit product dialog' : 'Close add product dialog'}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="product-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Product Code
              </label>
              <input
                id="product-code"
                type="text"
                value={form.code}
                onChange={(e) => updateField('code', e.target.value)}
                placeholder="PRD-101"
                className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.code && <p className="mt-1 text-xs text-red-600">{errors.code}</p>}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="product-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Product Name
              </label>
              <input
                id="product-name"
                type="text"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder="e.g., Ashwagandharisht 450ml"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="product-category"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Product Category
              </label>
              <select
                id="product-category"
                value={form.category}
                onChange={(e) =>
                  updateField('category', e.target.value as ProductCategory)
                }
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                {PRODUCT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              {errors.category && (
                <p className="mt-1 text-xs text-red-600">{errors.category}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="product-pack"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Pack Size
              </label>
              <input
                id="product-pack"
                type="text"
                value={form.packSize}
                onChange={(e) => updateField('packSize', e.target.value)}
                placeholder="e.g., 450 ml Bottle, 100 g Jar"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
              {errors.packSize && (
                <p className="mt-1 text-xs text-red-600">{errors.packSize}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="product-mrp"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                MRP / Unit Rate (₹ INR)
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400"
                >
                  ₹
                </span>
                <input
                  id="product-mrp"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.mrp}
                  onChange={(e) => updateField('mrp', e.target.value)}
                  placeholder="0"
                  className="w-full pl-7 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              {errors.mrp && <p className="mt-1 text-xs text-red-600">{errors.mrp}</p>}
            </div>

            <div>
              <label
                htmlFor="product-status"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id="product-status"
                value={form.status}
                onChange={(e) => updateField('status', e.target.value as ProductStatus)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Discontinued">Discontinued</option>
              </select>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">
                Trade Pricing &amp; GST
              </p>
              <p className="text-[11px] text-slate-500">
                Trade Price with Tax auto-calculates
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="product-trade-price"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Trade Price (₹)
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400"
                  >
                    ₹
                  </span>
                  <input
                    id="product-trade-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.tradePrice ?? ''}
                    onChange={(e) => updateField('tradePrice', e.target.value)}
                    placeholder="0"
                    className="w-full pl-7 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                </div>
                {errors.tradePrice && (
                  <p className="mt-1 text-xs text-red-600">{errors.tradePrice}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="product-gst"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  GST (%)
                </label>
                <div className="relative">
                  <input
                    id="product-gst"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.gstPercent ?? ''}
                    onChange={(e) => updateField('gstPercent', e.target.value)}
                    placeholder="0, 5, 12, 18"
                    className="w-full pl-3 pr-7 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400"
                  >
                    %
                  </span>
                </div>
                {errors.gstPercent && (
                  <p className="mt-1 text-xs text-red-600">{errors.gstPercent}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="product-trade-price-with-tax"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Trade Price with Tax
                </label>
                <div
                  id="product-trade-price-with-tax"
                  data-testid="trade-price-with-tax-preview"
                  aria-live="polite"
                  className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums text-slate-900 bg-slate-100 border border-slate-200 rounded-lg"
                >
                  {hasTradePriceInput || livePricing.tradePrice > 0
                    ? formatCurrencyExact(livePricing.tradePriceWithTax)
                    : '—'}
                </div>
              </div>
            </div>

            {livePricing.tradePrice > 0 && (
              <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                {formatCurrencyExact(livePricing.tradePrice)} + {livePricing.gstPercent}% GST (
                {formatCurrencyExact(liveGstAmount)}) ={' '}
                <span className="font-semibold text-slate-900">
                  {formatCurrencyExact(livePricing.tradePriceWithTax)}
                </span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="product-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Composition / Notes (Optional)
            </label>
            <textarea
              id="product-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              placeholder="Active ingredients, storage note, or scheme details..."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none resize-none"
            />
            {errors.notes && <p className="mt-1 text-xs text-red-600">{errors.notes}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Save Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
