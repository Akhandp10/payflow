import { useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type { ApiKey, CreatedApiKey } from '../api/types';
import { PageHeader, When } from '../components/details';
import { Dialog } from '../components/Dialog';
import { Panel, Table, type Column } from '../components/Table';
import { Button, CopyButton, ErrorNote, Field, Loading, LoadFailed, StatusBadge } from '../components/ui';
import { useApi } from '../lib/useApi';
import { useSubmit } from '../lib/useSubmit';

export function ApiKeysPage() {
  const { data: keys, error, loading, reload } = useApi<ApiKey[]>('/dashboard/api-keys');
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey>();

  const columns: Column<ApiKey>[] = [
    { label: 'Name', cell: (k) => <span className="break-words">{k.name}</span> },
    { label: 'Key', cell: (k) => <span className="font-mono text-xs">{k.prefix}…</span> },
    { label: 'Status', cell: (k) => <StatusBadge status={k.revokedAt ? 'REVOKED' : 'ACTIVE'} /> },
    { label: 'Created', cell: (k) => <When time={k.createdAt} /> },
    {
      label: '',
      alignRight: true,
      cell: (k) =>
        !k.revokedAt && (
          <Button look="link" aria-label={`Revoke ${k.name}`} onClick={() => setRevoking(k)}>
            Revoke
          </Button>
        ),
    },
  ];

  return (
    <>
      <PageHeader title="API keys">
        <Button onClick={() => setCreating(true)}>Create key</Button>
      </PageHeader>
      <Panel>
        {!keys ? (
          error && !loading ? (
            <LoadFailed message={error.message} onRetry={reload} />
          ) : (
            <Loading />
          )
        ) : keys.length === 0 ? (
          <p className="px-4 py-10 text-center text-stone-600">
            No API keys yet. Your server needs one to create orders.
          </p>
        ) : (
          <Table rows={keys} columns={columns} />
        )}
      </Panel>
      {creating && <CreateKey onCreated={reload} onClose={() => setCreating(false)} />}
      {revoking && <RevokeKey apiKey={revoking} onRevoked={reload} onClose={() => setRevoking(undefined)} />}
    </>
  );
}

/** The full key lives only in this component, so it is gone once the dialog closes. */
function CreateKey({ onCreated, onClose }: { onCreated: () => void; onClose: () => void }) {
  const [created, setCreated] = useState<CreatedApiKey>();
  const { busy, error, submit } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    void submit(async () => {
      setCreated(await api<CreatedApiKey>('/dashboard/api-keys', { method: 'POST', body: { name } }));
      onCreated();
    });
  }

  if (created) {
    return (
      <Dialog title="Copy your key now" onClose={onClose}>
        <p className="text-sm">
          This is the only time you can see it. If you lose it, revoke it and create a new one. Keep it on your server,
          never in a web page.
        </p>
        <p className="my-3 rounded-md bg-stone-100 p-3 font-mono text-xs break-all">{created.key}</p>
        <div className="flex justify-between gap-3">
          <CopyButton text={created.key} label="Copy key" />
          <Button onClick={onClose}>I have saved it</Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Create API key" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
        <Field
          label="Name"
          name="name"
          autoComplete="off"
          hint="Where you will use it, such as “Website”"
          error={error?.fields['name']}
          maxLength={100}
          required
        />
        <div className="flex justify-end gap-3">
          <Button look="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Create key
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RevokeKey({ apiKey, onRevoked, onClose }: { apiKey: ApiKey; onRevoked: () => void; onClose: () => void }) {
  const { busy, error, submit } = useSubmit();
  const revoke = () =>
    submit(async () => {
      await api(`/dashboard/api-keys/${apiKey.id}`, { method: 'DELETE' });
      onRevoked();
      onClose();
    });
  return (
    <Dialog title={`Revoke “${apiKey.name}”?`} onClose={onClose}>
      {error && <ErrorNote>{error.message}</ErrorNote>}
      <p>Servers using this key stop working immediately. This cannot be undone.</p>
      <div className="mt-4 flex justify-end gap-3">
        <Button look="secondary" onClick={onClose}>
          Keep key
        </Button>
        <Button look="danger" busy={busy} onClick={revoke}>
          Revoke key
        </Button>
      </div>
    </Dialog>
  );
}
