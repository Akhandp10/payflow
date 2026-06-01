import {
  ChevronDown,
  Code,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  NotebookText,
  ReceiptText,
  SlidersHorizontal,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { cn } from 'cn';
import { logOut } from '@/api/auth';
import { useSession } from '@/api/session';
import type { Merchant } from '@/api/types';
import { useRead } from '@/lib/query';
import { useSubmit } from '@/lib/useSubmit';
import { BusyButton, Logo, Notice, TestModeLabel } from './basics';
import { ThemeChoices, ThemeMenu } from './ThemeMenu';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './ui/sheet';

const PAGES: { path: string; name: string; icon: LucideIcon }[] = [
  { path: '/overview', name: 'Overview', icon: LayoutDashboard },
  { path: '/orders', name: 'Orders', icon: ReceiptText },
  { path: '/payments', name: 'Payments', icon: CreditCard },
  { path: '/refunds', name: 'Refunds', icon: Undo2 },
  { path: '/ledger', name: 'Ledger', icon: NotebookText },
  { path: '/developers', name: 'Developers', icon: Code },
  { path: '/settings', name: 'Settings', icon: SlidersHorizontal },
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
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_1fr]">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="on-sidebar hidden bg-sidebar lg:block">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto px-3.5">
          <SidebarContent />
        </div>
      </aside>
      <div className="min-w-0">
        <MobileBar />
        <main id="content" tabIndex={-1} className="mx-auto max-w-7xl px-page py-6 outline-none sm:px-6 lg:px-9.5">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <Link
        to="/overview"
        onClick={onNavigate}
        aria-label="PayFlow, overview"
        className="mt-4.5 mb-4 w-fit rounded-md px-2.5 py-1 text-sidebar-strong"
      >
        <Logo onDark />
      </Link>
      <nav aria-label="Dashboard" className="grid gap-1">
        {PAGES.map(({ path, name, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex h-11 items-center gap-3 rounded-md px-3 text-[0.9375rem] font-medium transition-colors',
                isActive
                  ? 'bg-sidebar-active text-sidebar-strong'
                  : 'text-sidebar-text hover:bg-sidebar-active/50 hover:text-sidebar-strong',
              )
            }
          >
            <Icon className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
            {name}
          </NavLink>
        ))}
      </nav>
      <SidebarAccount />
    </>
  );
}

const ON_SIDEBAR = 'text-sidebar-text hover:bg-sidebar-active hover:text-sidebar-strong';

function SidebarAccount() {
  const { data: merchant } = useRead<Merchant>('/dashboard/me');
  const leaving = useSubmit();
  return (
    <div className="mt-auto py-4">
      {leaving.error && (
        <Notice kind="error" className="mb-2">
          You are still logged in. {leaving.error.message}
        </Notice>
      )}
      <p className="mb-1 truncate px-3 text-sm text-sidebar-text">{merchant?.businessName}</p>
      <div className="flex items-center justify-between">
        <BusyButton
          variant="ghost"
          className={cn('px-3 has-[>svg]:px-3', ON_SIDEBAR)}
          busy={leaving.busy}
          onClick={() => leaving.submit(logOut)}
        >
          {!leaving.busy && <LogOut aria-hidden="true" />}
          Log out
        </BusyButton>
        <ThemeMenu className={ON_SIDEBAR} />
      </div>
    </div>
  );
}

function MobileBar() {
  const [open, setOpen] = useState(false);
  return (
    <header className="on-sidebar sticky top-0 z-30 flex h-14 items-center gap-1 bg-sidebar px-2 text-sidebar-strong lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className={ON_SIDEBAR} aria-label="Open menu">
            <Menu className="size-5" aria-hidden="true" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="on-sidebar w-72 gap-0 border-0 bg-sidebar px-3.5 text-sidebar-text">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Pages and your account</SheetDescription>
          <SidebarContent onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <Logo onDark />
      <TestModeLabel className="mr-2 ml-auto" />
    </header>
  );
}

/** The merchant's menu in the header of the Overview page. */
export function AccountMenu() {
  const { data: merchant } = useRead<Merchant>('/dashboard/me');
  const leaving = useSubmit();
  const name = merchant?.businessName ?? '…';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-11 max-w-56 gap-2.5 border-border pr-3 pl-2 has-[>svg]:px-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-sm bg-success-bg text-[0.8125rem] font-bold text-success" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="sr-only">Account, </span>
          <span className="truncate max-sm:sr-only">{name}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{merchant?.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <SlidersHorizontal aria-hidden="true" />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <ThemeChoices />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => leaving.submit(logOut)}>
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
