import type { FormEvent, ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { cancelOnboarding, destination, finishOnboarding, logIn, register } from '../api/auth';
import { useSession } from '../api/session';
import { GoogleButton } from '../components/GoogleButton';
import { Button, ErrorNote, Field, Logo } from '../components/ui';
import { errorMessage } from '../lib/messages';
import { useSubmit } from '../lib/useSubmit';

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
        <div className="mb-4">
          <ErrorNote>{message}</ErrorNote>
        </div>
      )}
      <GoogleChoice />
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <Button type="submit" busy={busy} className="w-full">
          Log in
        </Button>
      </form>
      <p className="mt-4 text-sm">
        New here?{' '}
        <Link to="/register" className="text-brand-700 underline">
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
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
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
        <Button type="submit" busy={busy} className="w-full">
          Create account
        </Button>
      </form>
      <p className="mt-4 text-sm">
        Already have an account?{' '}
        <Link to="/login" className="text-brand-700 underline">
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
  if (status === 'LOGGED_IN') return <Navigate to="/orders" replace />;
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
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
        <BusinessNameField error={error?.fields['businessName']} />
        <Button type="submit" busy={busy} className="w-full">
          Create account
        </Button>
        <Button look="secondary" className="w-full" disabled={busy} onClick={() => submit(cancelOnboarding)}>
          Cancel
        </Button>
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
      <div className="my-5 flex items-center gap-3 text-sm text-stone-600">
        <span className="h-px flex-1 bg-stone-300" />
        or
        <span className="h-px flex-1 bg-stone-300" />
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
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-8">
      <Logo />
      <h1 className="mt-2 mb-6 text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
      <p className="mt-8 text-sm text-stone-600">
        A simulated payment gateway. No real money, and no real payment details.
      </p>
    </main>
  );
}
