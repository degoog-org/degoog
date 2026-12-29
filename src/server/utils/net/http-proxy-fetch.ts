import net from "node:net";
import tls from "node:tls";
import type { TransportFetchOptions } from "../../types/extension";
import { fetchOverSocket } from "./raw-http";
import { asProxyConnectError } from "./proxy-error";
import { parseProxy } from "./proxy-url";
import { TimeoutError } from "./timeout-error";

const CONNECT_TIMEOUT_MS = 8_000;
const HTTPS_PROXY_FAILED =
  "HTTPS proxy connection failed, if this proxy doesn't use encryption write http:// instead";

function parseProxyUrl(proxyUrl: string): {
  host: string;
  port: number;
  auth: string | undefined;
  secure: boolean;
} {
  const url = parseProxy(proxyUrl);
  const username = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const auth =
    username || password
      ? `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`
      : undefined;

  return {
    host: url.hostname,
    port: Number(url.port) || (url.protocol === "http:" ? 80 : 443),
    auth,
    secure: url.protocol === "https:",
  };
}

const _dialProxy = (host: string, port: number, secure: boolean): net.Socket => {
  if (!secure) return net.connect(port, host);
  const name = host.replace(/^\[|\]$/g, "");
  return tls.connect({ host: name, port, ...(net.isIP(name) ? {} : { servername: name }) });
};

const _openConnectTunnel = (
  proxyHost: string,
  proxyPort: number,
  targetHost: string,
  targetPort: number,
  proxyAuth: string | undefined,
  secure: boolean,
  timeoutMs: number = CONNECT_TIMEOUT_MS,
): Promise<net.Socket> =>
  new Promise((resolve, reject) => {
    const sock = _dialProxy(proxyHost, proxyPort, secure);
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new TimeoutError("CONNECT tunnel timeout"));
    }, timeoutMs);

    sock.once(secure ? "secureConnect" : "connect", () => {
      const authHeader = proxyAuth ? `Proxy-Authorization: ${proxyAuth}\r\n` : "";
      sock.write(
        `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n${authHeader}\r\n`,
      );
    });

    let buf = "";
    const onData = (chunk: Buffer): void => {
      buf += chunk.toString("latin1");
      const endOfHeaders = buf.indexOf("\r\n\r\n");
      if (endOfHeaders === -1) return;
      clearTimeout(timer);
      sock.removeListener("data", onData);
      const statusLine = buf.split("\r\n")[0];
      const statusMatch = statusLine.match(/^HTTP\/[\d.]+ (\d{3})/);
      const code = statusMatch ? Number(statusMatch[1]) : 0;
      if (code === 200) {
        resolve(sock);
      } else {
        sock.destroy();
        reject(new Error(`CONNECT tunnel failed with status ${code}`));
      }
    };

    sock.on("data", onData);
    sock.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    sock.once("close", () => {
      clearTimeout(timer);
      reject(new Error("the proxy hung up without an answer"));
    });
  });

export async function fetchViaHttpProxy(
  url: string,
  proxyUrl: string,
  options: TransportFetchOptions = {},
  timeoutMs?: number,
  reuseKey?: string,
): Promise<Response> {
  const { host: proxyHost, port: proxyPort, auth: proxyAuth, secure } = parseProxyUrl(proxyUrl);
  return fetchOverSocket(
    url,
    options,
    (host, port) =>
      _openConnectTunnel(proxyHost, proxyPort, host, port, proxyAuth, secure, timeoutMs).catch(
        (err: unknown) => {
          throw asProxyConnectError(err, secure ? HTTPS_PROXY_FAILED : "HTTP proxy connection failed");
        },
      ),
    reuseKey,
  );
}
