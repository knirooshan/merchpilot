/**
 * Format currency based on store settings
 * @param {number} amount - The amount to format
 * @param {object} settings - Store settings object containing currency info
 * @returns {string} Formatted currency string
 */
export const formatCurrency = (amount, settings) => {
  const numAmount = Number(amount);
  if (isNaN(numAmount)) return `$0.00`;

  const isNegative = numAmount < 0;
  const sign = isNegative ? "-" : "";
  const formattedAmount = addThousandSeparators(Math.abs(numAmount).toFixed(2));

  if (!settings?.currency) {
    // Fallback to USD if no settings
    return `${sign}$${formattedAmount}`;
  }

  const { symbol, position } = settings.currency;

  if (position === "after") {
    return `${sign}${formattedAmount}${symbol}`;
  }

  // Default: before
  return `${sign}${symbol}${formattedAmount}`;
};

/**
 * Format currency compactly for chart Y-axis ticks (e.g., $1.2M, $45k, -$500)
 * @param {number} amount
 * @param {object} settings
 * @returns {string}
 */
export const formatCompactCurrency = (amount, settings) => {
  const numAmount = Number(amount);
  if (isNaN(numAmount)) return "";

  const sign = numAmount < 0 ? "-" : "";
  const abs = Math.abs(numAmount);
  let compact;
  if (abs >= 1_000_000_000) {
    compact = `${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  } else if (abs >= 1_000_000) {
    compact = `${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  } else if (abs >= 1_000) {
    compact = `${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  } else {
    compact = abs.toFixed(0);
  }

  const symbol = settings?.currency?.symbol || "$";
  const position = settings?.currency?.position || "before";
  return position === "after"
    ? `${sign}${compact}${symbol}`
    : `${sign}${symbol}${compact}`;
};

/**
 * Add thousand separators to a formatted number string
 * "1234567.89" → "1,234,567.89"
 */
const addThousandSeparators = (numStr) => {
  const parts = numStr.split(".");
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return parts.join(".");
};

/**
 * Get currency symbol from settings
 * @param {object} settings - Store settings object
 * @returns {string} Currency symbol
 */
export const getCurrencySymbol = (settings) => {
  return settings?.currency?.symbol || "$";
};

/**
 * Get currency code from settings
 * @param {object} settings - Store settings object
 * @returns {string} Currency code (e.g., USD, EUR, INR)
 */
export const getCurrencyCode = (settings) => {
  return settings?.currency?.code || "USD";
};

/**
 * Get effective currency settings for a document (quotation/invoice).
 * If the document has its own currency stored, use it; otherwise fall back to global settings.
 * @param {object} document - Quotation or Invoice object (may have .currency field)
 * @param {object} settings - Global store settings
 * @returns {object} Settings-like object with { currency: { code, symbol, position } }
 */
export const getDocumentCurrencySettings = (document, settings) => {
  if (document?.currency?.code) {
    return {
      ...settings,
      currency: {
        code: document.currency.code,
        symbol: document.currency.symbol || document.currency.code,
        position: document.currency.position || "before",
      },
    };
  }
  return settings;
};

/**
 * Check if a document (quotation or invoice) is in a foreign currency.
 * Returns false if it's in the base currency (or no currency specified).
 * @param {object} document - Quotation or Invoice object (or { currency, exchangeRate })
 * @param {object} settings - Global store settings
 * @returns {boolean} True if foreign currency, false if base currency
 */
export const isForeignCurrency = (document, settings) => {
  if (!document?.currency?.code) return false;
  const baseCode =
    settings?.currency?.code ||
    document?.exchangeRate?.baseCurrency ||
    "LKR";
  if (document.currency.code.toUpperCase() === baseCode.toUpperCase()) {
    return false;
  }
  if (
    document?.exchangeRate?.baseCurrency &&
    document.currency.code.toUpperCase() ===
    document.exchangeRate.baseCurrency.toUpperCase()
  ) {
    return false;
  }
  return true;
};

