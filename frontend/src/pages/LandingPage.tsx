import { ArrowRight, BookText, Building2, RefreshCw, RotateCcw, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useSession } from '@/api/session';
import { Logo, TestModeLabel } from '@/components/basics';
import { CodeBlock } from '@/components/CodeBlock';
import { ThemeMenu } from '@/components/ThemeMenu';
import { Button } from '@/components/ui/button';

const STEPS = [
  { title: 'Create an order', text: 'From the dashboard, or from your server with one API call.' },
  { title: 'Share the checkout link', text: 'Your customer opens it and chooses how the test bank should answer.' },
  { title: 'See it in your ledger', text: 'The payment, the 2% fee and every refund appear as entries that always add up.' },
];

const SITUATIONS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: RotateCcw,
    title: 'The customer clicks twice',
    text: 'Both clicks carry the same key, so the second one returns the first payment instead of charging again.',
  },
  {
    icon: Building2,
    title: 'The bank does not answer',
    text: 'The payment stays open, and PayFlow asks the bank later what really happened.',
  },
  {
    icon: RefreshCw,
    title: 'The server crashes halfway',
    text: 'The payment, its ledger entries and its webhook event are saved together, or not at all.',
  },
  {
    icon: BookText,
    title: 'Someone asks where the money went',
    text: 'Double-entry bookkeeping: debits equal credits, and entries are never edited or deleted.',
  },
];

export function LandingPage() {
  const loggedIn = useSession().status === 'LOGGED_IN';
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-page sm:px-6">
          <Logo className="mr-auto" />
          <ThemeMenu />
          {loggedIn ? (
            <Button asChild>
              <Link to="/overview">Open dashboard</Link>
            </Button>
          ) : (
            <Button variant="ghost" asChild>
              <Link to="/login">Log in</Link>
            </Button>
          )}
        </div>
      </header>
      <main>
        <section className="mx-auto max-w-6xl px-page pt-12 pb-14 sm:px-6 sm:pt-16">
          <TestModeLabel />
          <h1 className="mt-4 max-w-2xl text-display">Payments that stay correct when things go wrong</h1>
          <p className="mt-4 max-w-xl text-lg text-muted-foreground">
            PayFlow is a simulated payment gateway. Create orders, take test payments, make refunds, and follow every
            rupee through the ledger.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button size="lg" asChild>
              <Link to={loggedIn ? '/overview' : '/register'}>
                {loggedIn ? 'Open dashboard' : 'Create a test account'}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#api">See the API</a>
            </Button>
          </div>
          <div className="mt-10 overflow-hidden rounded-lg border bg-card">
            {(['light', 'dark'] as const).map((theme) => (
              <img
                key={theme}
                src={`/images/overview-${theme}.png`}
                width={1440}
                height={900}
                alt="The PayFlow dashboard with payment volume, success rate, refunds and balance, filled with demo data"
                className={theme === 'light' ? 'w-full dark:hidden' : 'hidden w-full dark:block'}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">The real dashboard, with generated demo data.</p>
        </section>

        <section className="border-t bg-card">
          <div className="mx-auto max-w-6xl px-page py-14 sm:px-6">
            <h2 className="text-title">How it works</h2>
            <ol className="mt-6 grid gap-6 md:grid-cols-3">
              {STEPS.map(({ title, text }, i) => (
                <li key={title} className="border-t-2 border-primary pt-3">
                  <h3 className="text-base">
                    <span className="text-primary">{i + 1}.</span> {title}
                  </h3>
                  <p className="mt-1 text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto max-w-6xl px-page py-14 sm:px-6">
            <h2 className="text-title">What happens when…</h2>
            <dl className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">
              {SITUATIONS.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex gap-3">
                  <Icon className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <dt className="font-medium">{title}</dt>
                    <dd className="mt-0.5 text-muted-foreground">{text}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="api" className="scroll-mt-4 border-t bg-card">
          <div className="mx-auto grid max-w-6xl gap-8 px-page py-14 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <h2 className="text-title">One call to create an order</h2>
              <p className="mt-2 max-w-md text-muted-foreground">
                Your server sends the amount and gets a checkout token back. Every request that changes something carries
                an Idempotency-Key, so retrying is always safe.
              </p>
            </div>
            <CodeBlock withAnswer />
          </div>
        </section>
      </main>
      <footer className="border-t">
        <p className="mx-auto max-w-6xl px-page py-6 text-sm text-muted-foreground sm:px-6">
          PayFlow is a portfolio project. It never moves real money and never asks for real payment details.{' '}
          <a href="https://github.com/Akhandp10/payflow" className="text-primary underline underline-offset-4">
            Source code on GitHub
          </a>
        </p>
      </footer>
    </>
  );
}
