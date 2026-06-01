/**
 * Money is always a whole number of paise. Rupees with decimals exist only as text,
 * because 0.1 + 0.2 is not 0.3 in JavaScript.
 */
const MAX_PAISE = 100_000_000; // the backend's limit: 10,00,000 rupees

export type ParsedAmount = { paise: number; error?: undefined } | { paise?: undefined; error: string };

/** Turns text such as "1,00,000" or "100.5" into paise without any decimal maths. */
export function parseRupees(text: string): ParsedAmount {
  const match = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) {
    return { error: 'Enter an amount like 100 or 100.50' };
  }
  const rupees = match[1]!.replaceAll(',', '');
  const paise = (match[2] ?? '').padEnd(2, '0');
  const total = Number(rupees + paise); // joins the digits: "100" and "50" become 10050
  if (total < 1) {
    return { error: 'Enter an amount above zero' };
  }
  if (total > MAX_PAISE) {
    return { error: `The most you can enter is ${formatPaise(MAX_PAISE)}` };
  }
  return { paise: total };
}

/** 10050 becomes "100.50", ready for an input field. */
export function paiseToInput(paise: number): string {
  const digits = String(paise).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** 10000000 becomes "₹1,00,000.00". */
export function formatPaise(paise: number): string {
  const [rupees, rest] = paiseToInput(Math.abs(paise)).split('.');
  return `${paise < 0 ? '-' : ''}₹${Number(rupees).toLocaleString('en-IN')}.${rest}`;
}
