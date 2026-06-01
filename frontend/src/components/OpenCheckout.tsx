import { ExternalLink } from 'lucide-react';
import type { Order } from '@/api/types';
import { CopyButton } from './basics';
import { Button } from './ui/button';

type WithToken = Pick<Order, 'checkoutToken'>;

export const checkoutLink = (order: WithToken) => `${window.location.origin}/pay/${order.checkoutToken}`;

export function CopyCheckoutLink({ order }: { order: WithToken }) {
  return <CopyButton text={checkoutLink(order)} label="Copy link" />;
}

export function OpenCheckout({ order }: { order: WithToken }) {
  return (
    <Button variant="outline" asChild>
      <a href={checkoutLink(order)} target="_blank" rel="noreferrer">
        Open checkout
        <ExternalLink aria-hidden="true" />
        <span className="sr-only">(new tab)</span>
      </a>
    </Button>
  );
}
