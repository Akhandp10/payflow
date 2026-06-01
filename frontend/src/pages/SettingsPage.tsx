import { useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import type { LoginMethods } from '../api/types';
import { PageHeader } from '../components/details';
import { Dialog } from '../components/Dialog';
import { GoogleLogo } from '../components/GoogleButton';
import { Panel } from '../components/Table';
import { Button, ErrorNote, Field, Loading, LoadFailed } from '../components/ui';
import { errorMessage } from '../lib/messages';
import { useApi } from '../lib/useApi';
import { useSubmit } from '../lib/useSubmit';

const PATH = '/dashboard/login-methods';

export function SettingsPage() {
  const { data: methods, error, loading, reload } = useApi<LoginMethods>(PATH);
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
    <>
      <PageHeader title="Settings" />
      {problem && (
        <div className="mb-4">
          <ErrorNote>{problem}</ErrorNote>
        </div>
      )}
      {params.get('done') === 'google_linked' && !problem && (
        <p role="status" className="mb-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
          Google is linked. You can now log in with it.
        </p>
      )}
      <h2 className="mb-2 font-semibold">Ways to log in</h2>
      <Panel>
        {!methods ? (
          error && !loading ? (
            <LoadFailed message={error.message} onRetry={reload} />
          ) : (
            <Loading />
          )
        ) : (
          <ul className="divide-y divide-stone-200">
            <Method name="Password" state={methods.password ? 'Set' : 'Not set'}>
              {!methods.password && (
                <Button look="secondary" onClick={() => setSettingPassword(true)}>
                  Set password
                </Button>
              )}
            </Method>
            {(methods.googleAvailable || methods.google) && (
              <Method name="Google" icon={<GoogleLogo />} state={methods.google ? 'Linked' : 'Not linked'}>
                {!methods.google ? (
                  <Button look="secondary" busy={link.busy} onClick={linkGoogle}>
                    Link Google
                  </Button>
                ) : methods.password ? (
                  <Button look="secondary" onClick={() => setUnlinking(true)}>
                    Unlink Google
                  </Button>
                ) : (
                  <p className="max-w-52 text-right text-sm text-stone-600">
                    Your only way to log in. Set a password to unlink it.
                  </p>
                )}
              </Method>
            )}
          </ul>
        )}
      </Panel>
      {settingPassword && <SetPassword onDone={reload} onClose={() => setSettingPassword(false)} />}
      {unlinking && <UnlinkGoogle onDone={reload} onClose={() => setUnlinking(false)} />}
    </>
  );
}

function Method({ name, state, icon, children }: { name: string; state: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
      <div>
        <p className="flex items-center gap-2 font-medium">
          {icon}
          {name}
        </p>
        <p className="text-sm text-stone-600">{state}</p>
      </div>
      {children}
    </li>
  );
}

interface DialogProps {
  onDone: () => void;
  onClose: () => void;
}

function SetPassword({ onDone, onClose }: DialogProps) {
  const { busy, error, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get('password'));
    void submit(async () => {
      await api(`${PATH}/password`, { method: 'POST', body: { password } });
      onDone();
      onClose();
    });
  }
  return (
    <Dialog title="Set a password" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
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
        <div className="flex justify-end gap-3">
          <Button look="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Set password
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function UnlinkGoogle({ onDone, onClose }: DialogProps) {
  const { busy, error, submit } = useSubmit();
  const unlink = () =>
    submit(async () => {
      await api(`${PATH}/google`, { method: 'DELETE' });
      onDone();
      onClose();
    });
  return (
    <Dialog title="Unlink Google?" onClose={onClose}>
      {error && <ErrorNote>{error.message}</ErrorNote>}
      <p>You will only be able to log in with your email and password.</p>
      <div className="mt-4 flex justify-end gap-3">
        <Button look="secondary" onClick={onClose}>
          Keep Google
        </Button>
        <Button look="danger" busy={busy} onClick={unlink}>
          Unlink
        </Button>
      </div>
    </Dialog>
  );
}
