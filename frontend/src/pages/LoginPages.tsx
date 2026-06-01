import type { FormEvent, ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { cancelOnboarding, destination, finishOnboarding, logIn, register } from '@/api/auth';
import { useSession } from '@/api/session';
import { GoogleButton } from '@/components/GoogleButton';
import { BusyButton, Field, Logo, Notice, TestModeLabel } from '@/components/basics';
import { ThemeMenu } from '@/components/ThemeMenu';
import { errorMessage } from '@/lib/messages';
import { useSubmit } from '@/lib/useSubmit';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export function LoginPage() {
  const { busy, error, submit } = useSubmit();
  const [params] = useSearchParams();
  const message = error?.message ?? errorMessage(params.get('error'));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(() => logIn(text(form, 'email'), text(form, 'password')));
  }
  return (
    <LoggedOutPage title="Log in">
      {message && (
        <Notice kind="error" className="mb-4">
          {message}
        </Notice>
      )}
      <GoogleChoice />
      <form onSubmit={onSubmit} className="grid gap-4">
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <BusyButton type="submit" size="lg" busy={busy} className="w-full">
          Log in
        </BusyButton>
      </form>
      <p className="mt-4 text-sm">
        New here?{' '}
        <Link to="/register" className="text-primary underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </LoggedOutPage>
  );
}

export function RegisterPage() {
  const { busy, error, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(() => register(text(form, 'businessName'), text(form, 'email'), text(form, 'password')));
  }
  return (
    <LoggedOutPage title="Create an account">
      <GoogleChoice />
      <form onSubmit={onSubmit} className="grid gap-4">
        {error && <Notice kind="error">{error.message}</Notice>}
        <BusinessNameField error={error?.fields['businessName']} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          error={error?.fields['email']}
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters"
          error={error?.fields['password']}
          minLength={10}
          maxLength={72}
          required
        />
        <BusyButton type="submit" size="lg" busy={busy} className="w-full">
          Create account
        </BusyButton>
      </form>
      <p className="mt-4 text-sm">
        Already have an account?{' '}
        <Link to="/login" className="text-primary underline underline-offset-4">
          Log in
        </Link>
      </p>
    </LoggedOutPage>
  );
}

/** The one extra step for new Google users. */
export function WelcomePage() {
  const { status, googleEmail } = useSession();
  const { busy, error, submit } = useSubmit();
  if (status === 'LOGGED_IN') return <Navigate to="/overview" replace />;
  if (status === 'LOGGED_OUT') return <Navigate to="/login" replace />;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const businessName = text(new FormData(event.currentTarget), 'businessName');
    void submit(() => finishOnboarding(businessName));
  }
  return (
    <Page title="Welcome to PayFlow">
      <p className="mb-4 text-sm">
        One last step. Your account will use <strong className="break-all">{googleEmail}</strong>.
      </p>
      <form onSubmit={onSubmit} className="grid gap-4">
        {error && <Notice kind="error">{error.message}</Notice>}
        <BusinessNameField error={error?.fields['businessName']} />
        <BusyButton type="submit" size="lg" busy={busy} className="w-full">
          Create account
        </BusyButton>
        <BusyButton variant="ghost" size="lg" className="w-full" disabled={busy} onClick={() => submit(cancelOnboarding)}>
          Cancel
        </BusyButton>
      </form>
    </Page>
  );
}

function BusinessNameField({ error }: { error?: string }) {
  return (
    <Field
      label="Business name"
      name="businessName"
      autoComplete="organization"
      hint="Your customers see this when they pay"
      error={error}
      maxLength={200}
      required
    />
  );
}

/** Hidden when this server has no Google credentials. */
function GoogleChoice() {
  const { googleEnabled } = useSession();
  const [params] = useSearchParams();
  if (!googleEnabled) return null;
  return (
    <>
      <GoogleButton next={destination(params.get('next'))} />
      <div className="my-5 flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}

/** Someone who is logged in goes straight to the dashboard, also right after logging in here. */
function LoggedOutPage({ title, children }: { title: string; children: ReactNode }) {
  const { status } = useSession();
  const [params] = useSearchParams();
  if (status === 'LOGGED_IN') return <Navigate to={destination(params.get('next'))} replace />;
  return <Page title={title}>{children}</Page>;
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between px-page sm:px-6">
        <Link to="/" className="rounded-md" aria-label="PayFlow, home">
          <Logo />
        </Link>
        <ThemeMenu />
      </header>
      <main className="mx-auto w-full max-w-sm flex-1 px-page pt-[8vh] pb-12">
        <h1 className="mb-6 text-title">{title}</h1>
        {children}
        <TestModeLabel className="mt-8" />
      </main>
    </div>
  );
}
