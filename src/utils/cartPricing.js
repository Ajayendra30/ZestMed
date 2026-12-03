export const FIXED_DELIVERY_CHARGE = 10;

export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function calculateCartPricing(cartItems = []) {
  const items = Array.isArray(cartItems) ? cartItems : [];
  const totalItemsCount = items.reduce((acc, item) => acc + (Number(item?.quantity) || 1), 0);

  const subtotal = roundCurrency(
    items.reduce((acc, item) => acc + ((Number(item?.price) || 0) * (Number(item?.quantity) || 1)), 0)
  );

  const totalMRP = roundCurrency(
    items.reduce((acc, item) => {
      const price = Number(item?.price) || 0;
      const mrp = Number(item?.mrp) || price;
      return acc + (mrp * (Number(item?.quantity) || 1));
    }, 0)
  );

  const totalSavings = roundCurrency(Math.max(0, totalMRP - subtotal));
  const deliveryCharge = items.length > 0 ? FIXED_DELIVERY_CHARGE : 0;
  const grandTotal = roundCurrency(subtotal + deliveryCharge);

  return {
    totalItemsCount,
    subtotal,
    totalMRP,
    totalSavings,
    deliveryCharge,
    grandTotal,
  };
}

export function calculateBuyNowPricing(item = {}, quantity = 1) {
  const qty = Math.max(1, Number(quantity) || 1);
  const unitPriceRaw = Number(item?.price) || 0;
  const unitMrp = roundCurrency(Number(item?.mrp) || roundCurrency(unitPriceRaw * 1.25));
  const unitSellingPrice = roundCurrency(unitMrp * 0.8);
  const totalMRP = roundCurrency(unitMrp * qty);
  const finalSellingPrice = roundCurrency(unitSellingPrice * qty);
  const discountAmount = roundCurrency(Math.max(0, totalMRP - finalSellingPrice));
  const deliveryCharge = totalMRP > 0 ? FIXED_DELIVERY_CHARGE : 0;
  const payableTotal = roundCurrency(finalSellingPrice + deliveryCharge);

  return {
    quantity: qty,
    unitMrp,
    unitSellingPrice,
    totalMRP,
    discountPercent: 20,
    discountAmount,
    finalSellingPrice,
    deliveryCharge,
    payableTotal,
  };
}

export function calculateDiagnosticBookPricing(test = {}) {
  const rawPrice = Number(test?.price) || 0;
  const mrp = roundCurrency(Number(test?.mrp) || roundCurrency(rawPrice * 1.25));
  const discountAmount = roundCurrency(mrp * 0.2);
  const finalSellingPrice = roundCurrency(Math.max(0, mrp - discountAmount));

  return {
    mrp,
    discountPercent: 20,
    discountAmount,
    finalSellingPrice,
    payableTotal: finalSellingPrice,
  };
}
