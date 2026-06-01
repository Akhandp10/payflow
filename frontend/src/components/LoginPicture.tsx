import { Check } from 'lucide-react';

/** Widths of the bars and gaps of the barcode. It means nothing, it is only decoration. */
const BARS = [0, 7, 17, 23, 36, 43, 56, 62, 68, 82, 89, 102, 108, 114, 128, 135, 148, 154, 167, 173, 179, 193, 200, 213, 219, 232, 238, 244, 258, 265, 278, 287];

const LEDGER = [
  ['Bank clearing', '4,999.00', ''],
  ['Merchant payable', '', '4,899.02'],
  ['Fee revenue', '', '99.98'],
];

/**
 * The picture next to the login form: one sample payment as a receipt and as ledger entries.
 * The numbers are examples and add up like real ones. Screen readers skip it.
 */
export function LoginPicture() {
  return (
    <div
      aria-hidden="true"
      className="sticky top-4 m-4 hidden h-[calc(100dvh-2rem)] min-h-[52rem] flex-col justify-between overflow-hidden rounded-[1.25rem] bg-panel px-[8%] pt-16 pb-12 text-panel-text wide:flex"
    >
      <p className="text-[clamp(2.25rem,3.3vw,3rem)] leading-[1.06] font-bold tracking-tight">
        Follow every rupee from
        <br />
        checkout to ledger.
      </p>
      <div className="relative h-[35.5rem] w-full max-w-[40.5rem]">
        <Receipt />
        <LedgerCard />
      </div>
    </div>
  );
}

function Receipt() {
  return (
    <div className="absolute top-2 left-0 w-[22.25rem] -rotate-3 text-paper-text drop-shadow-(--panel-shadow-filter)">
      <div className="rounded-t-[0.875rem] bg-paper px-7.5 pt-7.5 pb-4">
        <p className="flex items-center gap-3 font-semibold">
          <span className="grid size-8.5 place-items-center rounded-full bg-paper-accent text-paper">
            <Check className="size-4" strokeWidth={3} />
          </span>
          Payment received
        </p>
        <p className="money mt-3 text-[2.625rem] leading-13 font-bold tracking-tighter">₹4,999.00</p>
        <p className="text-sm text-paper-muted">Receipt INV-1048</p>
        <hr className="my-5 border-t-2 border-dashed border-paper-line" />
        <p className="money flex justify-between text-[0.9375rem]">
          <span className="text-paper-muted">Merchant</span>
          <strong className="font-semibold">₹4,899.02</strong>
        </p>
        <p className="money mt-2 flex justify-between text-[0.9375rem]">
          <span className="text-paper-muted">Fee, 2%</span>
          <strong className="font-semibold">₹99.98</strong>
        </p>
        <svg viewBox="0 0 291 58" className="mt-5 w-full fill-paper-text">
          {BARS.map((x) => (
            <rect key={x} x={x} width="3.4" height="58" />
          ))}
        </svg>
      </div>
      {/* The torn edge */}
      <svg viewBox="0 0 356 14" className="-mt-px block w-full fill-paper" preserveAspectRatio="none">
        <path d={`M0 0H356V2${Array.from({ length: 12 }, (_, i) => `L${356 - i * 29.67 - 14.8} 14L${356 - (i + 1) * 29.67} 2`).join('')}Z`} />
      </svg>
    </div>
  );
}

function LedgerCard() {
  return (
    <div className="absolute right-0 bottom-0 w-[28.75rem] max-w-[92%] rounded-[0.875rem] bg-card-dark px-6.5 py-6 text-[0.9375rem] text-card-dark-text shadow-panel">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-base font-semibold">Ledger</p>
        <p className="flex h-6.5 items-center gap-1.5 rounded-sm bg-card-dark-badge px-2.5 text-sm font-medium text-mark">
          <Check className="size-3.5" strokeWidth={3} />
          Balanced
        </p>
      </div>
      <Row cells={['Account', 'Debit', 'Credit']} className="text-sm text-card-dark-muted" />
      {LEDGER.map((cells) => (
        <Row key={cells[0]} cells={cells} />
      ))}
      <Row cells={['Total', '4,999.00', '4,999.00']} className="mt-2 border-t border-card-dark-line pt-4 font-bold" />
    </div>
  );
}

function Row({ cells, className = '' }: { cells: string[]; className?: string }) {
  return (
    <p className={`money grid grid-cols-[1fr_6.5rem_7.6rem] py-1 ${className}`}>
      {cells.map((cell, i) => (
        <span key={i} className={i > 0 ? 'text-right' : ''}>
          {cell}
        </span>
      ))}
    </p>
  );
}
