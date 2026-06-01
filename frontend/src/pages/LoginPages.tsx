import type { FormEvent, ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../api/client';
import { session, useToken } from '../api/session';
import { Button, ErrorNote, Field, Logo } from '../components/ui';
import { useSubmit } from '../lib/useSubmit';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

async function logIn(email: string, password: string) {
  const { accessToken } = await api<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  session.set(accessToken);
}

export function LoginPage() {
  const { busy, error, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(() => logIn(text(form, 'email'), text(form, 'password')));
  }
  return (
    <LoggedOutPage title="Log in">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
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
    const [businessName, email, password] = [text(form, 'businessName'), text(form, 'email'), text(form, 'password')];
    void submit(async () => {
      await api('/auth/register', { method: 'POST', body: { businessName, email, password } });
      await logIn(email, password);
    });
  }
  return (
    <LoggedOutPage title="Create an account">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
        <Field
          label="Business name"
          name="businessName"
          autoComplete="organization"
          hint="Your customers see this when they pay"
          error={error?.fields['businessName']}
          maxLength={200}
          required
        />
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

/** Someone who is logged in goes straight to the dashboard, also right after logging in here. */
function LoggedOutPage({ title, children }: { title: string; children: ReactNode }) {
  if (useToken()) return <Navigate to="/orders" replace />;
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
