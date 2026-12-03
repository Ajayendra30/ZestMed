export const STANDARD_DISCOUNT_PERCENT = 20;

export const calculateSellingPriceFromMrp = (mrpInput, discountPercent = STANDARD_DISCOUNT_PERCENT) => {
  if (mrpInput === '' || mrpInput === null || mrpInput === undefined) return '';
  const mrp = Number(mrpInput);
  if (!Number.isFinite(mrp) || mrp < 0) return '';
  const pct = Number(discountPercent);
  const safeDiscount = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : STANDARD_DISCOUNT_PERCENT;
  return Math.round(mrp * (1 - safeDiscount / 100));
};

export const clampDiscountPercent = (discountInput, fallback = STANDARD_DISCOUNT_PERCENT) => {
  if (discountInput === '' || discountInput === null || discountInput === undefined) return fallback;
  const pct = Number(discountInput);
  return Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : fallback;
};

export const recalculatePricingOnMrpChange = (mrpInput, discountInput, defaultDiscount = STANDARD_DISCOUNT_PERCENT) => {
  const hasDiscount = discountInput !== '' && discountInput !== null && discountInput !== undefined && Number.isFinite(Number(discountInput));
  const activeDiscount = hasDiscount ? clampDiscountPercent(discountInput, defaultDiscount) : defaultDiscount;
  const sellingPrice = calculateSellingPriceFromMrp(mrpInput, activeDiscount);
  return {
    mrp: mrpInput,
    price: sellingPrice === '' ? '' : sellingPrice,
    discount: hasDiscount ? discountInput : activeDiscount,
  };
};

export const recalculatePricingOnDiscountChange = (mrpInput, discountInput) => {
  if (discountInput === '' || discountInput === null || discountInput === undefined) {
    const hasMrp = mrpInput !== '' && mrpInput !== null && mrpInput !== undefined;
    const sellingPrice = hasMrp ? calculateSellingPriceFromMrp(mrpInput, 0) : '';
    return {
      discount: '',
      price: sellingPrice === '' ? '' : sellingPrice,
    };
  }
  const rawNum = Number(discountInput);
  const clamped = Number.isFinite(rawNum) ? Math.min(100, Math.max(0, rawNum)) : 0;
  const sellingPrice = calculateSellingPriceFromMrp(mrpInput, clamped);
  return {
    discount: rawNum > 100 || rawNum < 0 ? clamped : discountInput,
    price: sellingPrice === '' ? '' : sellingPrice,
  };
};

export const deriveOriginalMrpFromSellingPrice = (priceInput, discountPercent = STANDARD_DISCOUNT_PERCENT) => {
  if (priceInput === '' || priceInput === null || priceInput === undefined) return '';
  const price = Number(priceInput);
  if (!Number.isFinite(price) || price <= 0) return '';
  const pct = Number(discountPercent);
  const safeDiscount = Number.isFinite(pct) && pct >= 0 && pct < 100 ? pct : STANDARD_DISCOUNT_PERCENT;
  return Math.round(price / (1 - safeDiscount / 100));
};
