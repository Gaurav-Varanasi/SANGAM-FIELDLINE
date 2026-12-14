/**
 * Phone number normalization and deep-link builders for direct Call (tel:)
 * and WhatsApp (https://wa.me/) actions, tuned for Indian field numbers
 * while supporting explicit international prefixes.
 */

export interface NormalizedPhone {
  callHref: string;
  whatsAppHref: string | null;
  displayPhone: string;
}

/**
 * Strips non-digit formatting while preserving whether the user explicitly
 * supplied an international prefix (`+` or `00`).
 */
export function normalizePhoneForDialing(rawPhone: string): {
  callHref: string | null;
  whatsAppDigits: string | null;
} {
  const trimmed = (rawPhone ?? '').trim();
  if (!trimmed) {
    return { callHref: null, whatsAppDigits: null };
  }

  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  // Require at least 7 digits for a dialable telephone number
  if (digits.length < 7 || digits.length > 15) {
    return { callHref: null, whatsAppDigits: null };
  }

  // Case 1: Explicit international format with '+' (e.g. +91 98765 43210 or +1 555 123 4567)
  if (hasLeadingPlus) {
    return {
      callHref: `tel:+${digits}`,
      whatsAppDigits: digits.length >= 10 ? digits : null,
    };
  }

  // Case 2: Explicit international format with '00' (e.g. 00919876543210)
  if (digits.startsWith('00') && digits.length >= 12) {
    const intlDigits = digits.slice(2);
    return {
      callHref: `tel:+${intlDigits}`,
      whatsAppDigits: intlDigits,
    };
  }

  // Case 3: Standard 10-digit Indian mobile number (starts with 6, 7, 8, or 9)
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return {
      callHref: `tel:+91${digits}`,
      whatsAppDigits: `91${digits}`,
    };
  }

  // Case 4: 11-digit Indian mobile number with leading trunk '0' (e.g. 09876543210)
  if (digits.length === 11 && /^0[6-9]/.test(digits)) {
    const local10 = digits.slice(1);
    return {
      callHref: `tel:+91${local10}`,
      whatsAppDigits: `91${local10}`,
    };
  }

  // Case 5: 12-digit Indian mobile number with country code '91' (e.g. 919876543210)
  if (digits.length === 12 && /^91[6-9]/.test(digits)) {
    return {
      callHref: `tel:+${digits}`,
      whatsAppDigits: digits,
    };
  }

  // Case 6: Other 10-digit local numbers or STD landlines (e.g. 0542-2361234)
  // Dialable via tel:, and if 10+ digits without leading 0, usable on WhatsApp as well.
  const whatsAppDigits =
    digits.length === 10 && !digits.startsWith('0')
      ? `91${digits}`
      : digits.length >= 11 && !digits.startsWith('0')
        ? digits
        : null;

  return {
    callHref: `tel:${digits}`,
    whatsAppDigits,
  };
}

export function buildCallHref(rawPhone: string): string | null {
  return normalizePhoneForDialing(rawPhone).callHref;
}

export function buildWhatsAppHref(
  rawPhone: string,
  prefillMessage?: string
): string | null {
  const { whatsAppDigits } = normalizePhoneForDialing(rawPhone);
  if (!whatsAppDigits) return null;
  const base = `https://wa.me/${whatsAppDigits}`;
  const trimmedMsg = (prefillMessage ?? '').trim();
  if (!trimmedMsg) return base;
  return `${base}?text=${encodeURIComponent(trimmedMsg)}`;
}
