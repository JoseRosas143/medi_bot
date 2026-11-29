export function parseTreatmentPrice(input: string) {
  const value = input.trim();
  if (!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const price = Number(value.replace(/[$,\s]/g, ''));
  return Number.isSafeInteger(Math.round(price * 100)) ? price : null;
}
