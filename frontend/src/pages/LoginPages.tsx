import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { cancelOnboarding, destination, finishOnboarding, logIn, register } from '@/api/auth';
import { useSession } from '@/api/session';
import { GoogleButton } from '@/components/GoogleButton';
import { BusyButton, Field, LINK, Logo, Notice, TestModeLabel } from '@/components/basics';
import { LoginPicture } from '@/components/LoginPicture';
import { ThemeMenu } from '@/components/ThemeMenu';
import { Button } from '@/components/ui/button';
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
    <LoggedOutPage title="Welcome back" description="Log in to manage your orders, payments and refunds.">
      {message && (
        <Notice kind="error" className="mb-4">
          {message}
        </Notice>
      )}
      <GoogleChoice />
      <form onSubmit={onSubmit} className="grid gap-5 [&_input]:h-13 [&_input]:text-base">
        <Field label="Email" name="email" type="email" autoComplete="username" placeholder="you@example.com" required />
        <PasswordField autoComplete="current-password" placeholder="Enter your password" />
        <BusyButton type="submit" size="lg" busy={busy} className="mt-1 h-13 w-full text-base">
          Log in
        </BusyButton>
      </form>
      <p className="mt-7 text-center text-muted-foreground">
        New to PayFlow?{' '}
        <Link to="/register" className={LINK}>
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
    <LoggedOutPage title="Create your account" description="Take test payments and follow them through the ledger.">
      <GoogleChoice />
      <form onSubmit={onSubmit} className="grid gap-5 [&_input]:h-13 [&_input]:text-base">
        {error && <Notice kind="error">{error.message}</Notice>}
        <BusinessNameField error={error?.fields['businessName']} />
        <Field
          label="Email"
          name="email"
          placeholder="you@example.com"
          type="email"
          autoComplete="username"
          error={error?.fields['email']}
          required
        />
        <PasswordField
          autoComplete="new-password"
          hint="At least 10 characters"
          error={error?.fields['password']}
          minLength={10}
          maxLength={72}
        />
        <BusyButton type="submit" size="lg" busy={busy} className="mt-1 h-13 w-full text-base">
          Create account
        </BusyButton>
      </form>
      <p className="mt-7 text-center text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className={LINK}>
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
    <Page
      title="Welcome to PayFlow"
      description={
        <>
          One last step. Your account will use <strong className="font-semibold break-all text-foreground">{googleEmail}</strong>.
        </>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-5 [&_input]:h-13 [&_input]:text-base">
        {error && <Notice kind="error">{error.message}</Notice>}
        <BusinessNameField error={error?.fields['businessName']} />
        <BusyButton type="submit" size="lg" busy={busy} className="mt-1 h-13 w-full text-base">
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
      <div className="my-5 flex items-center gap-3.5 text-[0.9375rem] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}

/** Letting people see what they type prevents mistakes, especially on phones. */
function PasswordField(props: Omit<ComponentProps<typeof Field>, 'label' | 'name' | 'type' | 'action'>) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      label="Password"
      name="password"
      type={visible ? 'text' : 'password'}
      required
      action={
        <Button
          type="button"
          variant="link"
          className="h-9 px-2.5"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible(!visible)}
        >
          {visible ? 'Hide' : 'Show'}
        </Button>
      }
      {...props}
    />
  );
}

interface PageProps {
  title: string;
  description: ReactNode;
  children: ReactNode;
}

/** Someone who is logged in goes straight to the dashboard, also right after logging in here. */
function LoggedOutPage(props: PageProps) {
  const { status } = useSession();
  const [params] = useSearchParams();
  if (status === 'LOGGED_IN') return <Navigate to={destination(params.get('next'))} replace />;
  return <Page {...props} />;
}

/** The form on the left and a picture on the right. Narrow screens show only the form. */
function Page({ title, description, children }: PageProps) {
  return (
    <div className="min-h-dvh bg-form-bg wide:grid wide:grid-cols-[43.5fr_56.5fr]">
      <div className="flex min-h-dvh flex-col px-page py-6 sm:px-10 wide:px-14 wide:py-8.5">
        <header className="flex items-center justify-between gap-3">
          <Link to="/" className="rounded-md" aria-label="PayFlow, home">
            <Logo />
          </Link>
          <TestModeLabel long />
        </header>
        <main className="mx-auto flex w-full max-w-[25.5rem] flex-1 flex-col justify-center py-10">
          <h1 className="text-[2.375rem] leading-tight tracking-tighter">{title}</h1>
          <p className="mt-1 mb-6 text-muted-foreground">{description}</p>
          {children}
        </main>
        <footer>
          <ThemeMenu className="text-muted-foreground" />
        </footer>
      </div>
      <LoginPicture />
    </div>
  );
}
