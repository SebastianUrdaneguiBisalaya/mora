/**
 * Runs the app in development with a made-up new version, to see the dialog
 * and its states. Nothing is installed: in development that step is skipped.
 *
 *   make try-update            # a download that is correct
 *   make try-update bad=1      # a download that Mora did not sign
 */
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { $ } from "bun";

const VERSION = "99.0.0";
const SIZE = 14_000_000;
/** Slow enough to see the progress. */
const CHUNK = 140_000;
const PAUSE = 60;

const tauri = join(import.meta.dir, "../node_modules/.bin/tauri");
const desktop = join(import.meta.dir, "../apps/desktop");
const folder = await mkdtemp(join(tmpdir(), "mora-update-"));

/** Made for this run and deleted with the folder. It is not Mora's key. */
const sign = async (content: Uint8Array) => {
  const key = join(folder, "test.key");
  const file = join(folder, "update.bin");
  await Bun.write(file, content);
  await $`${tauri} signer generate --ci -p test -w ${key}`.quiet();
  await $`${tauri} signer sign -f ${key} -p test --app-version ${VERSION} ${file}`.quiet();
  return {
    pubkey: await Bun.file(`${key}.pub`).text(),
    signature: await Bun.file(`${file}.sig`).text(),
  };
};

const content = crypto.getRandomValues(new Uint8Array(65_536));
const update = Buffer.alloc(SIZE, content);
const { pubkey, signature } = await sign(update);
await rm(folder, { recursive: true });
if (process.argv.includes("--bad")) update.writeUInt8(update[0] === 0 ? 1 : 0);

const portOf = (server: Server) => {
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("The server has no port");
  return address.port;
};

const server = createServer((request, response) => {
  if (request.url === "/latest.json") {
    const url = `http://127.0.0.1:${portOf(server)}/update`;
    const os = process.platform === "win32" ? "windows" : "darwin";
    const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({
        version: VERSION,
        notes:
          "## English\n- Maps of Peru by department\n- Faster PDF export\n\n## Español\n- Mapas por departamento del Perú\n- Exportación a PDF más rápida",
        platforms: { [`${os}-${arch}`]: { url, signature } },
      }),
    );
    return;
  }
  response.setHeader("content-length", SIZE);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  let sent = 0;
  const timer = setInterval(() => {
    response.write(update.subarray(sent, sent + CHUNK));
    sent += CHUNK;
    if (sent < SIZE) return;
    clearInterval(timer);
    response.end();
  }, PAUSE);
  response.on("close", () => clearInterval(timer));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

const config = JSON.stringify({
  plugins: {
    updater: {
      pubkey,
      endpoints: [`http://127.0.0.1:${portOf(server)}/latest.json`],
    },
  },
});
const app = Bun.spawn(
  [
    tauri,
    "dev",
    "--config",
    "src-tauri/tauri.dev.conf.json",
    "--config",
    config,
  ],
  { cwd: desktop, stdio: ["inherit", "inherit", "inherit"] },
);
process.exit(await app.exited);
