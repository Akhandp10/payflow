/**
 * Gives one action one Idempotency-Key, however often it is sent. If the network fails we do not
 * know whether the server got the request, so trying again must use the same key.
 *
 * Usage: send with `keyFor(content)`, then call `finish()` once the server has answered.
 * Different content is a different action, so it gets a new key.
 */
export class IdempotencyKey {
  private current: { key: string; content: string } | null;
  private readonly storageName: string | undefined;

  /** @param storageName keeps the key in this tab, so it also survives a page reload */
  constructor(storageName?: string) {
    this.storageName = storageName;
    const saved = storageName ? sessionStorage.getItem(storageName) : null;
    this.current = saved ? JSON.parse(saved) : null;
  }

  keyFor(content: string): string {
    if (this.current?.content !== content) {
      this.current = { key: crypto.randomUUID(), content };
      if (this.storageName) {
        sessionStorage.setItem(this.storageName, JSON.stringify(this.current));
      }
    }
    return this.current.key;
  }

  finish(): void {
    this.current = null;
    if (this.storageName) {
      sessionStorage.removeItem(this.storageName);
    }
  }
}
