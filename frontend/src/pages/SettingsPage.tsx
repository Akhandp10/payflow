import { KeyRound } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { cn } from 'cn';
import { api } from '@/api/client';
import type { LoginMethods, Merchant } from '@/api/types';
import { BusyButton, Field, LoadFailed, Loading, Notice, PageHeader, Panel } from '@/components/basics';
import { GoogleLogo } from '@/components/GoogleButton';
import { THEMES } from '@/components/ThemeMenu';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorMessage } from '@/lib/messages';
import { refreshDashboard, useRead } from '@/lib/query';
import { setTheme, useTheme } from '@/lib/theme';
import { useSubmit } from '@/lib/useSubmit';

const PATH = '/dashboard/login-methods';

export function SettingsPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <div className="grid gap-block">
        <Profile />
        <Login />
        <Appearance />
      </div>
    </div>
  );
}

function Profile() {
  const { data: merchant, error, refetch } = useRead<Merchant>('/dashboard/me');
  const save = useSubmit();
  const [saved, setSaved] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const businessName = String(new FormData(event.currentTarget).get('businessName'));
    setSaved(false);
    void save.submit(async () => {
      await api('/dashboard/me', { method: 'PATCH', body: { businessName } });
      await refreshDashboard();
      setSaved(true);
    });
  }

  return (
    <Panel title="Business profile">
      {!merchant ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <Loading />
        )
      ) : (
        <form onSubmit={onSubmit} className="grid gap-4 p-4">
          {save.error && <Notice kind="error">{save.error.message}</Notice>}
          {saved && <Notice kind="success">Your business name is saved.</Notice>}
          <Field
            label="Business name"
            name="businessName"
            autoComplete="organization"
            defaultValue={merchant.businessName}
            hint="Your customers see this when they pay"
            error={save.error?.fields['businessName']}
            maxLength={200}
            required
          />
          <div className="text-sm">
            <p className="font-medium">Email</p>
            <p className="break-all text-muted-foreground">{merchant.email}</p>
          </div>
          <BusyButton type="submit" className="justify-self-start" busy={save.busy}>
            Save
          </BusyButton>
        </form>
      )}
    </Panel>
  );
}

function Login() {
  const { data: methods, error, refetch } = useRead<LoginMethods>(PATH);
  const [params] = useSearchParams();
  const [settingPassword, setSettingPassword] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const link = useSubmit();
  const problem = link.error?.message ?? errorMessage(params.get('error'));

  const linkGoogle = () =>
    link.submit(async () => {
      await api(`${PATH}/google`, { method: 'POST' });
      window.location.assign('/auth/start/google?next=/settings');
    });

  return (
    <Panel title="Ways to log in">
      {problem && (
        <Notice kind="error" className="m-4 mb-0">
          {problem}
        </Notice>
      )}
      {params.get('done') === 'google_linked' && !problem && (
        <Notice kind="success" className="m-4 mb-0">
          Google is linked. You can now log in with it.
        </Notice>
      )}
      {!methods ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <Loading />
        )
      ) : (
        <ul className="divide-y">
          <Method name="Password" icon={<KeyRound className="size-4.5" aria-hidden="true" />} state={methods.password ? 'Set' : 'Not set'}>
            {!methods.password && (
              <Button variant="outline" onClick={() => setSettingPassword(true)}>
                Set password
              </Button>
            )}
          </Method>
          {(methods.googleAvailable || methods.google) && (
            <Method name="Google" icon={<GoogleLogo />} state={methods.google ? 'Linked' : 'Not linked'}>
              {!methods.google ? (
                <BusyButton variant="outline" busy={link.busy} onClick={linkGoogle}>
                  Link Google
                </BusyButton>
              ) : methods.password ? (
                <Button variant="outline" onClick={() => setUnlinking(true)}>
                  Unlink Google
                </Button>
              ) : (
                <p className="max-w-52 text-right text-sm text-muted-foreground">
                  Your only way to log in. Set a password to unlink it.
                </p>
              )}
            </Method>
          )}
        </ul>
      )}
      {settingPassword && <SetPassword onClose={() => setSettingPassword(false)} />}
      {unlinking && <UnlinkGoogle onClose={() => setUnlinking(false)} />}
    </Panel>
  );
}

function Method({ name, state, icon, children }: { name: string; state: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
      <div className="flex items-center gap-3">
        {icon}
        <div>
          <p className="text-sm font-medium">{name}</p>
          <p className="text-sm text-muted-foreground">{state}</p>
        </div>
      </div>
      {children}
    </li>
  );
}

function Appearance() {
  const theme = useTheme();
  return (
    <Panel title="Theme">
      <fieldset className="grid gap-2 p-4 sm:grid-cols-3">
        <legend className="sr-only">Theme</legend>
        {THEMES.map(({ value, name, icon: Icon }) => (
          <label
            key={value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
              theme === value ? 'border-primary bg-accent font-medium text-accent-foreground' : 'hover:bg-muted',
            )}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={theme === value}
              onChange={() => setTheme(value)}
              className="accent-primary"
            />
            <Icon className="size-4" aria-hidden="true" />
            {name}
          </label>
        ))}
      </fieldset>
    </Panel>
  );
}

function SetPassword({ onClose }: { onClose: () => void }) {
  const { busy, error, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get('password'));
    void submit(async () => {
      await api(`${PATH}/password`, { method: 'POST', body: { password } });
      void refreshDashboard();
      onClose();
    });
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Set a password</DialogTitle>
            <DialogDescription>You can then log in with your email and this password too.</DialogDescription>
          </DialogHeader>
          {error && <Notice kind="error">{error.message}</Notice>}
          <Field
            label="New password"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="At least 10 characters"
            error={error?.fields['password']}
            minLength={10}
            maxLength={72}
            required
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <BusyButton type="submit" busy={busy}>
              Set password
            </BusyButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UnlinkGoogle({ onClose }: { onClose: () => void }) {
  const { busy, error, submit } = useSubmit();
  const unlink = () =>
    submit(async () => {
      await api(`${PATH}/google`, { method: 'DELETE' });
      void refreshDashboard();
      onClose();
    });
  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unlink Google?</AlertDialogTitle>
          <AlertDialogDescription>You will only be able to log in with your email and password.</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <Notice kind="error">{error.message}</Notice>}
        <AlertDialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Keep Google
          </Button>
          <BusyButton variant="destructive" busy={busy} onClick={unlink}>
            Unlink
          </BusyButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
