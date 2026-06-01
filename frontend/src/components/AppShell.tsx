import {
  ArrowDownLeft,
  BookText,
  ChartColumn,
  Code,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { cn } from 'cn';
import { logOut } from '@/api/auth';
import { useSession } from '@/api/session';
import type { Balance, Merchant } from '@/api/types';
import { useRead } from '@/lib/query';
import { useSubmit } from '@/lib/useSubmit';
import { BusyButton, Logo, Money, Notice, TestModeLabel } from './basics';
import { ThemeMenu } from './ThemeMenu';
import { Button } from './ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from './ui/sheet';

const PAGES: { path: string; name: string; icon: LucideIcon }[] = [
  { path: '/overview', name: 'Overview', icon: ChartColumn },
  { path: '/payments', name: 'Payments', icon: ArrowDownLeft },
  { path: '/orders', name: 'Orders', icon: ReceiptText },
  { path: '/refunds', name: 'Refunds', icon: Undo2 },
  { path: '/ledger', name: 'Ledger', icon: BookText },
  { path: '/developers', name: 'Developers', icon: Code },
  { path: '/settings', name: 'Settings', icon: Settings },
];

/** Everything behind the login. When the login ends, for example after a 401, this leads to the login page. */
export function RequireLogin() {
  const { status, ended } = useSession();
  const { pathname } = useLocation();
  if (status === 'LOGGED_IN') return <AppShell />;
  if (status === 'ONBOARDING') return <Navigate to="/welcome" replace />;
  // After a logout the next person starts fresh. Otherwise the login returns to the same page.
  if (ended === 'by user') return <Navigate to="/login" replace />;
  const params = new URLSearchParams({ next: pathname });
  if (ended === 'expired') params.set('error', 'session_expired');
  return <Navigate to={`/login?${params}`} replace />;
}

function AppShell() {
  const { pathname } = useLocation();
  const page = PAGES.find((p) => pathname.startsWith(p.path));
  useEffect(() => {
    document.title = page ? `${page.name} · PayFlow` : 'PayFlow';
    return () => {
      document.title = 'PayFlow';
    };
  }, [page]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card lg:flex">
        <Link to="/overview" className="m-3 rounded-md px-2 py-1.5" aria-label="PayFlow, overview">
          <Logo />
        </Link>
        <Navigation />
        <Account />
      </aside>
      <div className="min-w-0">
        <TopBar />
        <main id="content" tabIndex={-1} className="mx-auto max-w-6xl px-page py-block outline-none sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Dashboard" className="grid gap-0.5 px-3">
      {PAGES.map(({ path, name, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex min-h-10 items-center gap-2.5 rounded-md px-2 text-sm font-medium lg:min-h-9',
              isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )
          }
        >
          <Icon className="size-4" aria-hidden="true" />
          {name}
        </NavLink>
      ))}
    </nav>
  );
}

function Account() {
  const { data: merchant } = useRead<Merchant>('/dashboard/me');
  const leaving = useSubmit();
  return (
    <div className="mt-auto border-t p-3">
      {leaving.error && (
        <Notice kind="error" className="mb-2">
          You are still logged in. {leaving.error.message}
        </Notice>
      )}
      <div className="mb-1 min-h-10 px-2">
        <p className="truncate text-sm font-medium">{merchant?.businessName}</p>
        <p className="truncate text-xs text-muted-foreground">{merchant?.email}</p>
      </div>
      <BusyButton
        variant="ghost"
        className="w-full justify-start px-2 text-muted-foreground"
        busy={leaving.busy}
        onClick={() => leaving.submit(logOut)}
      >
        {!leaving.busy && <LogOut aria-hidden="true" />}
        Log out
      </BusyButton>
    </div>
  );
}

function TopBar() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background px-page sm:px-6">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Open menu">
            <Menu aria-hidden="true" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 gap-0 bg-card">
          <SheetHeader>
            <SheetTitle>
              <Logo />
            </SheetTitle>
            <SheetDescription className="sr-only">Pages and your account</SheetDescription>
          </SheetHeader>
          <Navigation onNavigate={() => setOpen(false)} />
          <TestModeLabel className="mx-5 mt-4 w-fit" />
          <Account />
        </SheetContent>
      </Sheet>
      <TestModeLabel className="max-[26rem]:hidden" />
      <div className="ml-auto flex items-center gap-1">
        <CurrentBalance />
        <ThemeMenu />
      </div>
    </header>
  );
}

function CurrentBalance() {
  const { data, error } = useRead<Balance>('/dashboard/balance');
  return (
    <Link to="/ledger" className="flex min-h-9 items-center gap-2 rounded-md px-2 text-sm hover:bg-muted">
      <span className="text-muted-foreground">Balance</span>
      {data ? <Money paise={data.balance} className="font-semibold" /> : <span>{error ? 'not available' : '…'}</span>}
    </Link>
  );
}
