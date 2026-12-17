import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, SERVER_VERSION, type PypExpressApp, type ServerOptions } from './app.js';

export { createApp, SERVER_VERSION, type PypExpressApp, type ServerOptions } from './app.js';
export {
  POLYGON_METHOD_RE,
  SEMICOLON_ARRAY_PARAMS,
  buildContentDispositionHeader,
  coerceParamValue,
  decodeMultipartFilename,
  extractHostnameFromHostHeader,
  guessContentType,
  inferDownloadMeta,
  isAllowedCorsOrigin,
  isAllowedHostHeader,
  isPathInsideRoot,
  isValidPolygonMethod,
  resolveDefaultStaticDir,
  resolveSafeResourcePath,
  resolveRealPath,
  sanitizeFilename,
  toAsciiHeaderFilename,
} from './utils.js';

export interface StartedServer {
  app: PypExpressApp;
  server: http.Server;
  host: string;
  port: number;
  url: string;
  authToken: string;
  hasStaticUi: boolean;
  close: () => Promise<void>;
}

/**
 * Start the PYP HTTP server on the configured host and port (default `127.0.0.1:3847`).
 * Pass `port: 0` in tests to bind an ephemeral port automatically.
 */
export async function startServer(options: ServerOptions = {}): Promise<StartedServer> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 3847;
  const app = createApp(options);
  const server = http.createServer(app);

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });

  const addr = server.address() as AddressInfo | null;
  const actualPort = addr?.port ?? port;
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  const url = `http://${displayHost}:${actualPort}`;

  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

  return {
    app,
    server,
    host,
    port: actualPort,
    url,
    authToken: app.authToken,
    hasStaticUi: app.hasStaticUi,
    close,
  };
}
