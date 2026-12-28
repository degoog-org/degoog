import net from "node:net";

export interface SocksSpy {
  port: number;
  asked: string[];
  close: () => void;
}

const V5_NO_AUTH = Buffer.from([5, 0]);
const V5_REFUSED = Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
const V4_REFUSED = Buffer.from([0, 0x5b, 0, 0, 0, 0, 0, 0]);

const _v4Target = (req: Buffer): string => {
  const ip = [...req.subarray(4, 8)];
  if (!(ip[0] === 0 && ip[1] === 0 && ip[2] === 0 && ip[3] !== 0)) return ip.join(".");
  const start = req.indexOf(0, 8) + 1;
  return req.subarray(start, req.indexOf(0, start)).toString();
};

const _v5Target = (req: Buffer): string =>
  req[3] === 3 ? req.subarray(5, 5 + req[4]).toString() : [...req.subarray(4, 8)].join(".");

export const socksSpy = async (): Promise<SocksSpy> => {
  const asked: string[] = [];
  const server = net.createServer((sock) => {
    sock.on("error", () => sock.destroy());
    sock.once("data", (hello: Buffer) => {
      if (hello[0] === 4) {
        asked.push(_v4Target(hello));
        sock.end(V4_REFUSED);
        return;
      }
      sock.once("data", (req: Buffer) => {
        asked.push(_v5Target(req));
        sock.end(V5_REFUSED);
      });
      sock.write(V5_NO_AUTH);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as net.AddressInfo).port,
    asked,
    close: () => server.close(),
  };
};
