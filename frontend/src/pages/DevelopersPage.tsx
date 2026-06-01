import { KeyRound, Plus, Webhook as WebhookIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import type { ApiKey, CreatedApiKey, Webhook, WebhookInfo } from '@/api/types';
import {
  BusyButton,
  CopyButton,
  EmptyState,
  Field,
  LoadFailed,
  Notice,
  PageHeader,
  Panel,
  ShortId,
  StatusBadge,
  When,
} from '@/components/basics';
import { CodeBlock } from '@/components/CodeBlock';
import { DataTable, TableSkeleton, type Columns } from '@/components/DataTable';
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
import { refreshDashboard, useRead } from '@/lib/query';
import { useSubmit } from '@/lib/useSubmit';

const WEBHOOK_COLUMNS: Columns<Webhook> = [
  { id: 'type', header: 'Event', cell: ({ row }) => <span className="font-mono text-xs">{row.original.type}</span> },
  {
    id: 'payment',
    header: 'Payment',
    cell: ({ row: { original: w } }) =>
      w.paymentId ? (
        <Link to={`/payments/${w.paymentId}`} className="rounded-sm text-primary underline-offset-4 hover:underline">
          <ShortId id={w.paymentId} />
        </Link>
      ) : (
        '–'
      ),
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
];

export function DevelopersPage() {
  return (
    <>
      <PageHeader title="Developers" description="Connect your own server to PayFlow." />
      <div className="grid gap-block">
        <ApiKeys />
        <Panel title="Create an order from your server">
          <div className="p-4">
            <CodeBlock />
          </div>
        </Panel>
        <Webhooks />
      </div>
    </>
  );
}

function ApiKeys() {
  const { data: keys, error, refetch } = useRead<ApiKey[]>('/dashboard/api-keys');
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey>();

  const columns: Columns<ApiKey> = [
    { id: 'name', header: 'Name', cell: ({ row }) => <span className="font-medium break-words">{row.original.name}</span> },
    { id: 'key', header: 'Key', cell: ({ row }) => <span className="font-mono text-xs">{row.original.prefix}…</span> },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.revokedAt ? 'REVOKED' : 'ACTIVE'} />,
    },
    { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
    {
      id: 'actions',
      header: '',
      meta: { alignRight: true },
      cell: ({ row: { original: key } }) =>
        key.revokedAt ? null : (
          <Button
            variant="link"
            className="h-7 px-0 text-bad"
            aria-label={`Revoke ${key.name}`}
            onClick={() => setRevoking(key)}
          >
            Revoke
          </Button>
        ),
    },
  ];

  return (
    <Panel
      title="API keys"
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          Create key
        </Button>
      }
    >
      {!keys ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <TableSkeleton rows={2} />
        )
      ) : keys.length === 0 ? (
        <EmptyState icon={KeyRound} title="No API keys yet">
          Your server needs one to create orders.
        </EmptyState>
      ) : (
        <DataTable label="API keys" rows={keys} columns={columns} />
      )}
      {creating && <CreateKey onClose={() => setCreating(false)} />}
      {revoking && <RevokeKey apiKey={revoking} onClose={() => setRevoking(undefined)} />}
    </Panel>
  );
}

/** The full key lives only in this component, so it is gone once the dialog closes. */
function CreateKey({ onClose }: { onClose: () => void }) {
  const [created, setCreated] = useState<CreatedApiKey>();
  const { busy, error, submit } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    void submit(async () => {
      setCreated(await api<CreatedApiKey>('/dashboard/api-keys', { method: 'POST', body: { name } }));
      void refreshDashboard();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        // A stray click must not throw away a key that can never be shown again
        onInteractOutside={(event) => created && event.preventDefault()}
        showCloseButton={!created}
      >
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Copy your key now</DialogTitle>
              <DialogDescription>
                This is the only time you can see it. If you lose it, revoke it and create a new one. Keep it on your
                server, never in a web page.
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-md bg-muted p-3 font-mono text-xs break-all">{created.key}</p>
            <CopyButton text={created.key} label="Copy key" className="sm:justify-self-start" />
            <DialogFooter>
              <Button onClick={onClose}>I have saved it</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Create API key</DialogTitle>
              <DialogDescription>Use a separate key for each server, so you can revoke them one by one.</DialogDescription>
            </DialogHeader>
            {error && <Notice kind="error">{error.message}</Notice>}
            <Field
              label="Name"
              name="name"
              autoComplete="off"
              hint="Where you will use it, such as “Website”"
              error={error?.fields['name']}
              maxLength={100}
              required
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <BusyButton type="submit" busy={busy}>
                Create key
              </BusyButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RevokeKey({ apiKey, onClose }: { apiKey: ApiKey; onClose: () => void }) {
  const { busy, error, submit } = useSubmit();
  const revoke = () =>
    submit(async () => {
      await api(`/dashboard/api-keys/${apiKey.id}`, { method: 'DELETE' });
      void refreshDashboard();
      onClose();
    });
  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke “{apiKey.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            Servers using the key {apiKey.prefix}… stop working immediately. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <Notice kind="error">{error.message}</Notice>}
        <AlertDialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Keep key
          </Button>
          <BusyButton variant="destructive" busy={busy} onClick={revoke}>
            Revoke key
          </BusyButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Webhooks() {
  const { data, error, refetch } = useRead<WebhookInfo>('/dashboard/webhooks');
  return (
    <Panel title="Webhooks">
      {!data ? (
        error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <TableSkeleton rows={3} />
        )
      ) : (
        <>
          <div className="grid gap-3 p-4 text-sm">
            <Notice kind="info">
              {data.publishing
                ? 'Events are being sent to Hookline, the webhook service that delivers them to your server.'
                : 'Sending is turned off on this server. Events are saved and will be sent once it is turned on.'}
            </Notice>
            <p>
              PayFlow creates an event when a payment or refund is finished:{' '}
              {data.eventTypes.map((type, i) => (
                <span key={type}>
                  {i > 0 && ', '}
                  <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-xs">{type}</code>
                </span>
              ))}
              .
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p>
                To receive them, create an endpoint in Hookline with this <strong>tenantId</strong>:{' '}
                <code className="font-mono text-xs break-all">{data.tenantId}</code>
              </p>
              <CopyButton text={data.tenantId} label="Copy tenantId" size="sm" />
            </div>
          </div>
          <div className="border-t">
            {data.recent.length > 0 ? (
              <DataTable label="Recent events" rows={data.recent} columns={WEBHOOK_COLUMNS} />
            ) : (
              <EmptyState icon={WebhookIcon} title="No events yet">
                The first finished payment creates one.
              </EmptyState>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
