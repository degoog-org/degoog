import { existsSync, readFileSync } from "fs";
import type { Subprocess, Server } from "bun";
import { logger } from "../logger";
import { closeAllDbs } from "../../indexer/db/lifecycle";
import { closeFaviconStore } from "../../indexer/store/favicons";
import { stopQueue } from "../../indexer/queue/queue";
import { clearRestartPending } from "../extension-support/restart-state";
import { flushHosts } from "../../extensions/engines/engine-hosts";
import { envTruthy } from "./env";

const RESTART_EXIT_DELAY_MS = 250;

let _serverHandle: Server<unknown> | undefined;

export const registerServerHandle = (server: Server<unknown>): void => {
  _serverHandle = server;
};

export const letItTakeItsTime = (request: Request): void => {
  _serverHandle?.timeout(request, 0);
};

export const isDockerRuntime = (): boolean =>
  envTruthy("DEGOOG_DOCKER") || existsSync("/.dockerenv");

const isLXCRuntime = (): boolean => {
  try {
    return readFileSync("/run/systemd/container", "utf8").trim() === "lxc";
  } catch {
    return false;
  }
};

const hasControllingTerminal = (): boolean => Boolean(process.stdout.isTTY);

/**
 * @fccview here hack time!
 * Restarting in docker is piss easy, you just kill the app and pray the user has a restart policy set up.
 *
 * On native runs, proxmox or whatever shit you all run this stuff on, I'm gonna spawn a new process to replace the
 * current one as you exit to give the illusion it's restarting.
 */
const spawnReplacementProcess = (): Subprocess | undefined => {
  if (isDockerRuntime() || isLXCRuntime()) return undefined;

  try {
    const child = Bun.spawn({
      cmd: [...process.argv],
      cwd: process.cwd(),
      env: process.env,
      stdio: ["inherit", "inherit", "inherit"],
      detached: !hasControllingTerminal(),
    });

    if (!hasControllingTerminal()) child.unref();
    return child;
  } catch (err) {
    logger.warn("server", "failed to spawn replacement process for restart", err);
    return undefined;
  }
};

const becomeSignalForwarder = (child: Subprocess): void => {
  process.removeAllListeners("SIGINT");
  process.removeAllListeners("SIGTERM");
  process.once("SIGINT", () => child.kill("SIGINT"));
  process.once("SIGTERM", () => child.kill("SIGTERM"));
  child.exited.then((code) => process.exit(code ?? 0));
};

export const drainServer = async (): Promise<void> => {
  await stopQueue().catch((err: unknown) =>
    logger.error("server", "indexer queue did not drain", err),
  );
  await Promise.allSettled([closeAllDbs(), closeFaviconStore(), flushHosts()]);
};

export const requestRestart = (reason: string): void => {
  logger.info("server", `restart requested: ${reason}`);
  clearRestartPending();
  setTimeout(() => {
    _serverHandle?.stop(true);
    const exitCode = isLXCRuntime() ? 1 : 0;
    const child = spawnReplacementProcess();
    void drainServer().then(() => {
      if (child && hasControllingTerminal()) {
        becomeSignalForwarder(child);
      } else {
        process.exit(exitCode);
      }
    });
  }, RESTART_EXIT_DELAY_MS);
};
