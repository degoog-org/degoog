import type { TransportWsSocket } from "../../types/extension";
import { logger } from "../../utils/logger";
import { SentinelBreach, THREAT_LEVEL } from "../../utils/security/sentinel";

const FETCH_TIMEOUT_MS = 30000;

interface Waiter {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class TransportWsSession {
  browser: TransportWsSocket | null = null;
  private seqid = 0;
  private pending = new Map<number, Waiter>();
  private domReady = new Map<number, Waiter>();

  constructor(private readonly name: string) {}

  private broken(what: string): SentinelBreach {
    return new SentinelBreach(THREAT_LEVEL.NETWORK, `${this.name}: ${what}`);
  }

  connected(): boolean {
    return this.browser !== null;
  }

  setBrowser(ws: TransportWsSocket | null): void {
    this.browser = ws;
  }

  dispatch(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      logger.warn("transports", `${this.name} sent a message that is not json length=${raw.length}`);
      return;
    }

    if (typeof msg.seqid === "number") {
      const entry = this.pending.get(msg.seqid);
      if (!entry) return;
      clearTimeout(entry.timer);
      this.pending.delete(msg.seqid);
      entry.resolve(msg);
      return;
    }

    if (msg.action !== "dom_ready" && msg.action !== "dom_load_fail") return;
    const tabId = (msg.data as { id?: number } | undefined)?.id;
    if (typeof tabId !== "number") return;
    const entry = this.domReady.get(tabId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.domReady.delete(tabId);
    if (msg.action === "dom_ready") entry.resolve(msg.data);
    else entry.reject(this.broken("page load failed"));
  }

  cmd(
    action: string,
    params: Record<string, unknown> = {},
    timeoutMs = FETCH_TIMEOUT_MS,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.browser) {
        reject(this.broken("no browser extension connected"));
        return;
      }
      const id = ++this.seqid;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(this.broken(`"${action}" timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.browser.send(JSON.stringify({ action, seqid: id, ...params }));
    });
  }

  awaitDom(tabid: number, timeoutMs: number): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.domReady.delete(tabid);
        reject(this.broken("dom_ready timed out"));
      }, timeoutMs);
      this.domReady.set(tabid, { resolve, reject, timer });
    });
  }
}

const _sessions = new Map<string, TransportWsSession>();

export const getTransportWsSession = (name: string): TransportWsSession => {
  let session = _sessions.get(name);
  if (!session) {
    session = new TransportWsSession(name);
    _sessions.set(name, session);
  }
  return session;
};
