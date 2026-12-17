import http from 'node:http';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

/**
 * Security-hardened Vite Live Dev Proxy for 安巡智查 (SWA-4.1).
 *
 * Security invariants enforced BEFORE proxying to fixed local backend `http://127.0.0.1:18106`:
 * 1. Dev server binds ONLY to `127.0.0.1:5173` (`strictPort: true`).
 * 2. Strict allowlist of SWA-4.1 business routes & methods under `/inspection/api/*`.
 *    Excludes management, version/status, stop-service, QwenPaw Console, model URLs, and arbitrary paths.
 * 3. Rejects path traversal (`..`, encoded `%2e`/`%2f`/`%5c`, `\\`, `//`, `%00`) before normalization.
 * 4. Validates RAW incoming `Host`, `Origin`, `Referer`, and `Sec-Fetch-Site` BEFORE adapting upstream headers:
 *    - `Host` MUST match `127.0.0.1:5173`.
 *    - `Sec-Fetch-Site` rejects `cross-site` and `same-site`; POST requires `same-origin` if present.
 *    - `Origin` if present MUST equal `http://127.0.0.1:5173`; POST REQUIRES `Origin: http://127.0.0.1:5173`.
 *    - `POST` REQUIRES `X-Inspection: 1`.
 *    - Never adds `Access-Control-Allow-*` CORS headers; keeps backend same-origin protection closed.
 * 5. Only AFTER passing every check adapts upstream `Host`/`Origin`/`Referer` to `127.0.0.1:18106`,
 *    preserving query string, multipart upload boundaries, and download response headers (`Content-Disposition`, etc.).
 */

export const LIVE_DEV_HOST = '127.0.0.1';
export const LIVE_DEV_PORT = 5173;
export const FIXTURE_DEV_PORT = 5174;
export const FIXED_UPSTREAM_TARGET = 'http://127.0.0.1:18106';

export const ALLOWED_SWA_API_ROUTES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['/inspection/api/capabilities', new Set(['GET'])],
  ['/inspection/api/state', new Set(['GET'])],
  ['/inspection/api/parts', new Set(['GET'])],
  ['/inspection/api/file', new Set(['GET'])],
  ['/inspection/api/new', new Set(['POST'])],
  ['/inspection/api/ask', new Set(['POST'])],
  ['/inspection/api/stop', new Set(['POST'])],
  ['/inspection/api/upload', new Set(['POST'])],
  ['/inspection/api/paste', new Set(['POST'])],
  ['/inspection/api/remove', new Set(['POST'])],
  ['/inspection/api/save', new Set(['POST'])],
  ['/inspection/api/decide', new Set(['POST'])],
  ['/inspection/api/restore', new Set(['POST'])],
  ['/inspection/api/export', new Set(['POST'])],
]);

export interface ProxyValidationOptions {
  allowedHost?: string;
  allowedOrigin?: string;
}

export type ProxyValidationResult =
  | {
      ok: true;
      method: 'GET' | 'POST';
      rawPath: string;
      rawQuery: string;
      upstreamPathWithQuery: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    };

function firstHeader(headers: IncomingHttpHeaders, key: string): string {
  const val = headers[key.toLowerCase()];
  if (Array.isArray(val)) return (val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function hasUnsafePathToken(rawPath: string): boolean {
  if (!rawPath.startsWith('/')) return true;
  if (rawPath.includes('..') || rawPath.includes('\\') || rawPath.includes('//')) return true;
  if (/%(?:2e|2f|5c|00)/i.test(rawPath)) return true;
  return false;
}

/**
 * Pure validation function executed on raw incoming request headers BEFORE upstream adaptation.
 */
export function validateIncomingProxyRequest(
  req: { method?: string; url?: string; headers: IncomingHttpHeaders },
  opts: ProxyValidationOptions = {},
): ProxyValidationResult {
  const allowedHost = (opts.allowedHost || `${LIVE_DEV_HOST}:${LIVE_DEV_PORT}`).toLowerCase();
  const allowedOrigin = (opts.allowedOrigin || `http://${allowedHost}`).toLowerCase();

  // 1. Validate raw Host header strictly (prevents DNS rebinding & external host forwarding)
  const rawHost = firstHeader(req.headers, 'host').toLowerCase();
  if (!rawHost || rawHost !== allowedHost) {
    return {
      ok: false,
      status: 403,
      code: 'PROXY_HOST_REJECTED',
      error: '开发代理仅接受本机 127.0.0.1 宿主访问，已拒绝异常 Host 请求。',
    };
  }

  // 2. Validate raw URL path against strict business route allowlist (no traversal, no admin/stop/console paths)
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const rawQuery = qIdx >= 0 ? rawUrl.slice(qIdx) : '';

  if (hasUnsafePathToken(rawPath)) {
    return {
      ok: false,
      status: 403,
      code: 'PROXY_PATH_REJECTED',
      error: '请求路径包含非法字符或越界片段，开发代理已拒绝转发。',
    };
  }

  const allowedMethods = ALLOWED_SWA_API_ROUTES.get(rawPath);
  if (!allowedMethods) {
    return {
      ok: false,
      status: 404,
      code: 'PROXY_ROUTE_NOT_ALLOWED',
      error: '开发代理仅允许转发 SWA-4.1 业务接口路径，已拒绝非白名单路径。',
    };
  }

  // 3. Validate HTTP method strictly (blocks OPTIONS CORS preflight, PUT, DELETE, etc.)
  const method = (req.method || '').toUpperCase();
  if (!allowedMethods.has(method)) {
    return {
      ok: false,
      status: 405,
      code: 'PROXY_METHOD_NOT_ALLOWED',
      error: `接口 ${rawPath} 不允许使用 ${method || '未知'} 方法。`,
    };
  }

  // 4. Validate raw Sec-Fetch-Site (rejects cross-site / same-site browser requests)
  const secFetchSite = firstHeader(req.headers, 'sec-fetch-site').toLowerCase();
  if (secFetchSite) {
    if (method === 'POST') {
      if (secFetchSite !== 'same-origin') {
        return {
          ok: false,
          status: 403,
          code: 'PROXY_CROSS_SITE_REJECTED',
          error: '已拒绝非同源跨站写入请求（Sec-Fetch-Site 校验未通过）。',
        };
      }
    } else if (secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
      return {
        ok: false,
        status: 403,
        code: 'PROXY_CROSS_SITE_REJECTED',
        error: '已拒绝跨站请求（Sec-Fetch-Site 校验未通过）。',
      };
    }
  }

  // 5. Validate raw Origin (rejects any external or mismatched Origin; REQUIRED on POST)
  const rawOrigin = firstHeader(req.headers, 'origin').toLowerCase();
  if (rawOrigin) {
    if (rawOrigin !== allowedOrigin) {
      return {
        ok: false,
        status: 403,
        code: 'PROXY_ORIGIN_REJECTED',
        error: '已拒绝外站或非本机同源 Origin 请求。',
      };
    }
  } else if (method === 'POST') {
    return {
      ok: false,
      status: 403,
      code: 'PROXY_ORIGIN_REQUIRED',
      error: 'POST 业务请求必须携带本机同源 Origin 头。',
    };
  }

  // 6. Validate Referer if present (defense-in-depth against external origin leakage)
  const rawReferer = firstHeader(req.headers, 'referer').toLowerCase();
  if (rawReferer && rawReferer !== allowedOrigin && !rawReferer.startsWith(`${allowedOrigin}/`)) {
    return {
      ok: false,
      status: 403,
      code: 'PROXY_REFERER_REJECTED',
      error: '已拒绝外部来源 Referer 请求。',
    };
  }

  // 7. Require X-Inspection: 1 strictly on POST mutations
  if (method === 'POST') {
    const xInspection = firstHeader(req.headers, 'x-inspection');
    if (xInspection !== '1') {
      return {
        ok: false,
        status: 403,
        code: 'PROXY_INSPECTION_HEADER_REQUIRED',
        error: 'POST 业务请求必须携带 X-Inspection: 1 请求头。',
      };
    }
  }

  return {
    ok: true,
    method: method as 'GET' | 'POST',
    rawPath,
    rawQuery,
    upstreamPathWithQuery: `${rawPath}${rawQuery}`,
  };
}

/**
 * Builds adapted upstream headers ONLY AFTER `validateIncomingProxyRequest` succeeds.
 * Preserves Content-Type (including multipart boundary), Content-Length, X-Inspection, and Accept,
 * while rewriting Host / Origin / Referer strictly to the fixed upstream origin.
 */
export function buildUpstreamForwardHeaders(
  incomingHeaders: IncomingHttpHeaders,
  upstreamTarget: string = FIXED_UPSTREAM_TARGET,
  allowedOrigin: string = `http://${LIVE_DEV_HOST}:${LIVE_DEV_PORT}`,
): Record<string, string> {
  const upstreamUrl = new URL(upstreamTarget);
  const upstreamHost = upstreamUrl.host;
  const upstreamOrigin = upstreamUrl.origin;

  const out: Record<string, string> = {
    host: upstreamHost,
  };

  const passThroughKeys = [
    'accept',
    'accept-encoding',
    'accept-language',
    'cache-control',
    'content-type',
    'content-length',
    'pragma',
    'x-inspection',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-dest',
  ];

  for (const k of passThroughKeys) {
    const v = firstHeader(incomingHeaders, k);
    if (v) out[k] = v;
  }

  const incomingOrigin = firstHeader(incomingHeaders, 'origin');
  if (incomingOrigin) {
    out.origin = upstreamOrigin;
  }

  const incomingReferer = firstHeader(incomingHeaders, 'referer');
  if (incomingReferer) {
    const lowerAllowed = allowedOrigin.toLowerCase();
    if (incomingReferer.toLowerCase().startsWith(lowerAllowed)) {
      out.referer = upstreamOrigin + incomingReferer.slice(allowedOrigin.length);
    }
  }

  return out;
}

const STRIP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  // Never propagate or open CORS headers
  'access-control-allow-origin',
  'access-control-allow-credentials',
  'access-control-allow-methods',
  'access-control-allow-headers',
]);

function sendJsonError(
  res: ServerResponse,
  status: number,
  payload: { code: string; error: string },
): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export interface LiveApiProxyMiddlewareOptions {
  /** Fixed upstream target — defaults to `http://127.0.0.1:18106`; overrideable ONLY in isolated unit tests */
  upstreamTarget?: string;
  allowedHost?: string;
  allowedOrigin?: string;
  upstreamTimeoutMs?: number;
}

/**
 * Connect/Node middleware that intercepts `/inspection/*` (and `/api/console/*`) on the live dev server:
 * - Validates raw Host/Origin/Referer/Sec-Fetch-Site/X-Inspection and strict route allowlist.
 * - Streams allowed business requests to `upstreamTarget` preserving query strings, multipart boundaries,
 *   and download response headers (`Content-Disposition`, `Content-Type`, `Cache-Control`, etc.).
 * - Rejects non-allowlisted `/inspection/*` or `/api/console/*` routes cleanly (never forwards management/stop/console paths!).
 */
export function createLiveApiProxyMiddleware(opts: LiveApiProxyMiddlewareOptions = {}) {
  const upstreamTarget = opts.upstreamTarget || FIXED_UPSTREAM_TARGET;
  const upstreamUrl = new URL(upstreamTarget);
  const allowedHost = opts.allowedHost || `${LIVE_DEV_HOST}:${LIVE_DEV_PORT}`;
  const allowedOrigin = opts.allowedOrigin || `http://${allowedHost}`;
  const upstreamTimeoutMs = opts.upstreamTimeoutMs ?? 60000;

  return function liveApiProxyMiddleware(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ): void {
    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;

    // Convenience redirect `/` or `/work` -> `/work/` in live dev mode
    if (req.method === 'GET' && (rawPath === '/' || rawPath === '/work')) {
      const qs = qIdx >= 0 ? rawUrl.slice(qIdx) : '';
      res.writeHead(302, { Location: `/work/${qs}`, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    // Intercept ALL `/inspection/` and `/api/` paths so non-allowlisted paths NEVER fall through to SPA HTML!
    if (!rawPath.startsWith('/inspection/') && !rawPath.startsWith('/api/')) {
      next();
      return;
    }

    const check = validateIncomingProxyRequest(req, { allowedHost, allowedOrigin });
    if (!check.ok) {
      sendJsonError(res, check.status, { code: check.code, error: check.error });
      return;
    }

    const forwardHeaders = buildUpstreamForwardHeaders(req.headers, upstreamTarget, allowedOrigin);
    const upstreamReq = http.request(
      {
        protocol: upstreamUrl.protocol,
        hostname: upstreamUrl.hostname,
        port: Number(upstreamUrl.port || (upstreamUrl.protocol === 'https:' ? 443 : 80)),
        method: check.method,
        path: check.upstreamPathWithQuery,
        headers: forwardHeaders,
        timeout: upstreamTimeoutMs,
      },
      (upstreamRes) => {
        const outHeaders: Record<string, string | string[]> = {};
        for (const [k, v] of Object.entries(upstreamRes.headers)) {
          if (!v) continue;
          if (STRIP_RESPONSE_HEADERS.has(k.toLowerCase())) continue;
          outHeaders[k] = v;
        }
        res.writeHead(upstreamRes.statusCode || 502, outHeaders);
        upstreamRes.pipe(res);
      },
    );

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('UPSTREAM_TIMEOUT'));
    });

    upstreamReq.on('error', (err) => {
      const isTimeout = err.message === 'UPSTREAM_TIMEOUT';
      sendJsonError(res, isTimeout ? 504 : 502, {
        code: isTimeout ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
        error: isTimeout
          ? `开发代理等待本机后端响应超时（${upstreamTarget}），请先核对服务端状态后再决定是否重试。`
          : `开发代理无法连接本机后端服务（${upstreamTarget}），请确认 R5.1 服务已启动后重试。`,
      });
    });

    req.on('aborted', () => {
      upstreamReq.destroy();
    });

    if (check.method === 'POST') {
      req.pipe(upstreamReq);
    } else {
      upstreamReq.end();
    }
  };
}
