import { CopyButton } from './basics';

/** The server API has its own address, because the web server in front of this page does not forward it. */
const EXAMPLE = `curl http://localhost:8080/api/v1/orders \\
  -H 'X-Api-Key: pf_test_...' \\
  -H 'Idempotency-Key: order-1042' \\
  -H 'Content-Type: application/json' \\
  -d '{"amount": 125000, "receipt": "INV-1042"}'`;

const ANSWER = `{
  "amount": 125000,
  "currency": "INR",
  "receipt": "INV-1042",
  "status": "CREATED",
  "checkoutToken": "ano_C956o1zIP-E6VjNp...",
  ...
}`;

export function CodeBlock({ withAnswer = false }: { withAnswer?: boolean }) {
  return (
    <div className="grid gap-3">
      <Code label="Request" text={EXAMPLE} copy />
      {withAnswer && <Code label="Answer: 201 Created" text={ANSWER} />}
      <p className="text-sm text-muted-foreground">
        Amounts are in paise: 125000 is ₹1,250.00. Sending the same request again with the same Idempotency-Key returns
        the same order.
      </p>
    </div>
  );
}

function Code({ label, text, copy = false }: { label: string; text: string; copy?: boolean }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-md border bg-muted">
      <figcaption className="flex min-h-9 items-center justify-between border-b px-3 text-xs text-muted-foreground">
        {label}
        {copy && <CopyButton text={text} label="Copy" size="xs" variant="ghost" />}
      </figcaption>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed" tabIndex={0} aria-label={label}>
        {text}
      </pre>
    </figure>
  );
}
