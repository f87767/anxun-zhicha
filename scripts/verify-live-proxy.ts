import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildUpstreamForwardHeaders,
  createLiveApiProxyMiddleware,
  validateIncomingProxyRequest,
} from '../config/liveApiProxy.ts';
import { describeSwaRuntime } from '../src/utils/runtimeEnv.ts';
import { classifyOperationError } from '../src/utils/errorRecovery.ts';
import { createSwaDomainApi, createSwaHttpTransport } from '../src/services/swaClient.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('=== 安巡智查：Vite Live 安全代理、流式透传与环境识别自动化校验 ===\n');

// ---------------------------------------------------------------------------
// 1. Pure Proxy Guard Unit Tests
// ---------------------------------------------------------------------------
await test('Proxy Guard: 拒绝非法 Host、外站 Origin、跨站 Sec-Fetch-Site 与外部 Referer', () => {
  // Evil host
  const rHost = validateIncomingProxyRequest({
    method: 'GET',
    url: '/inspection/api/capabilities',
    headers: { host: 'evil.example:5173' },
  });
  assert.equal(rHost.ok, false);
  if (!rHost.ok) assert.equal(rHost.status, 403);

  // localhost instead of 127.0.0.1
  const rLocalhost = validateIncomingProxyRequest({
    method: 'GET',
    url: '/inspection/api/capabilities',
    headers: { host: 'localhost:5173' },
  });
  assert.equal(rLocalhost.ok, false);

  // External Origin on GET
  const rOrigin = validateIncomingProxyRequest({
    method: 'GET',
    url: '/inspection/api/state',
    headers: { host: '127.0.0.1:5173', origin: 'https://evil.example' },
  });
  assert.equal(rOrigin.ok, false);
  if (!rOrigin.ok) assert.equal(rOrigin.code, 'PROXY_ORIGIN_REJECTED');

  // Cross-site Sec-Fetch-Site
  const rCross = validateIncomingProxyRequest({
    method: 'GET',
    url: '/inspection/api/state',
    headers: { host: '127.0.0.1:5173', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(rCross.ok, false);
  if (!rCross.ok) assert.equal(rCross.code, 'PROXY_CROSS_SITE_REJECTED');

  // External Referer
  const rRef = validateIncomingProxyRequest({
    method: 'GET',
    url: '/inspection/api/state',
    headers: { host: '127.0.0.1:5173', referer: 'https://attacker.invalid/page' },
  });
  assert.equal(rRef.ok, false);
  if (!rRef.ok) assert.equal(rRef.code, 'PROXY_REFERER_REJECTED');
});

await test('Proxy Guard: POST 强制要求同源 Origin、same-origin 与 X-Inspection: 1', () => {
  const baseHeaders = {
    host: '127.0.0.1:5173',
    origin: 'http://127.0.0.1:5173',
    'sec-fetch-site': 'same-origin',
    'x-inspection': '1',
  };

  // Valid POST passes
  const ok = validateIncomingProxyRequest({
    method: 'POST',
    url: '/inspection/api/ask',
    headers: baseHeaders,
  });
  assert.equal(ok.ok, true);

  // Missing Origin on POST -> 403
  const noOrigin = validateIncomingProxyRequest({
    method: 'POST',
    url: '/inspection/api/ask',
    headers: { host: '127.0.0.1:5173', 'x-inspection': '1' },
  });
  assert.equal(noOrigin.ok, false);
  if (!noOrigin.ok) assert.equal(noOrigin.code, 'PROXY_ORIGIN_REQUIRED');

  // Missing X-Inspection -> 403
  const noHeader = validateIncomingProxyRequest({
    method: 'POST',
    url: '/inspection/api/ask',
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' },
  });
  assert.equal(noHeader.ok, false);
  if (!noHeader.ok) assert.equal(noHeader.code, 'PROXY_INSPECTION_HEADER_REQUIRED');

  // Wrong X-Inspection -> 403
  const badHeader = validateIncomingProxyRequest({
    method: 'POST',
    url: '/inspection/api/ask',
    headers: { ...baseHeaders, 'x-inspection': '0' },
  });
  assert.equal(badHeader.ok, false);

  // Sec-Fetch-Site: none on POST -> 403
  const badSec = validateIncomingProxyRequest({
    method: 'POST',
    url: '/inspection/api/ask',
    headers: { ...baseHeaders, 'sec-fetch-site': 'none' },
  });
  assert.equal(badSec.ok, false);
});

await test('Proxy Guard: 严格路由与方法白名单（排除管理/停服/版本/Console/路径穿越/OPTIONS）', () => {
  const disallowedPaths = [
    '/inspection/r51-version',
    '/inspection/admin/status',
    '/inspection/stop',
    '/inspection/api/shutdown',
    '/api/console/chat',
    '/inspection/api/../r51-version',
    '/inspection/api/%2e%2e/r51-version',
    '/inspection/api//state',
  ];
  for (const url of disallowedPaths) {
    const res = validateIncomingProxyRequest({
      method: 'GET',
      url,
      headers: { host: '127.0.0.1:5173' },
    });
    assert.equal(res.ok, false, `Expected rejected path: ${url}`);
  }

  // Disallowed methods (OPTIONS CORS preflight, DELETE, wrong verb)
  for (const [method, url] of [
    ['OPTIONS', '/inspection/api/ask'],
    ['DELETE', '/inspection/api/state'],
    ['POST', '/inspection/api/state'],
    ['GET', '/inspection/api/ask'],
  ] as const) {
    const res = validateIncomingProxyRequest({
      method,
      url,
      headers: {
        host: '127.0.0.1:5173',
        origin: 'http://127.0.0.1:5173',
        'x-inspection': '1',
      },
    });
    assert.equal(res.ok, false, `Expected rejected ${method} ${url}`);
    if (!res.ok) assert.equal(res.status, 405);
  }
});

await test('Proxy Guard: 校验通过后才适配上游 Host/Origin/Referer，并保留 multipart 边界', () => {
  const adapted = buildUpstreamForwardHeaders({
    host: '127.0.0.1:5173',
    origin: 'http://127.0.0.1:5173',
    referer: 'http://127.0.0.1:5173/work/?task=t1',
    'content-type': 'multipart/form-data; boundary=----WebKitFormBoundary12345',
    'x-inspection': '1',
  });
  assert.equal(adapted.host, '127.0.0.1:18106');
  assert.equal(adapted.origin, 'http://127.0.0.1:18106');
  assert.equal(adapted.referer, 'http://127.0.0.1:18106/work/?task=t1');
  assert.equal(adapted['content-type'], 'multipart/form-data; boundary=----WebKitFormBoundary12345');
  assert.equal(adapted['x-inspection'], '1');
});

// ---------------------------------------------------------------------------
// 2. Real Local HTTP Proxy Integration Tests (Isolated Ephemeral Ports)
// ---------------------------------------------------------------------------
await test('Proxy Streaming Integration: 隔离验证 GET 查询参数、POST 写入、multipart 上传、DOCX 下载头、外站拦截与上游离线 502', async () => {
  let upstreamHits = 0;
  let lastUpstreamCapture: {
    method?: string;
    url?: string;
    host?: string;
    origin?: string;
    contentType?: string;
    xInspection?: string;
    body?: string;
  } = {};

  // Isolated ephemeral upstream simulating 18106
  const upstreamServer = http.createServer((req, res) => {
    upstreamHits += 1;
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.from(c)));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      lastUpstreamCapture = {
        method: req.method,
        url: req.url,
        host: req.headers.host,
        origin: req.headers.origin as string | undefined,
        contentType: req.headers['content-type'] as string | undefined,
        xInspection: req.headers['x-inspection'] as string | undefined,
        body: bodyStr,
      };

      if (req.url?.startsWith('/inspection/api/file')) {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': "attachment; filename*=UTF-8''%E6%B5%8B%E8%AF%95%E8%8D%89%E7%A8%BF_v1.docx",
          'Cache-Control': 'no-store',
        });
        res.end(Buffer.from('PK\x03\x04MOCK-DOCX-BYTES', 'binary'));
        return;
      }

      if (req.url === '/inspection/api/save') {
        res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ code: 'REV_CONFLICT', error: '模拟版本冲突' }));
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ ok: true, path: req.url, receivedBytes: bodyStr.length }));
    });
  });

  await new Promise<void>((resolve) => upstreamServer.listen(0, '127.0.0.1', () => resolve()));
  const upstreamPort = (upstreamServer.address() as { port: number }).port;
  const upstreamTarget = `http://127.0.0.1:${upstreamPort}`;

  // Ephemeral proxy server mounting our exact Vite middleware
  let proxyPort = 0;
  const proxyServer = http.createServer((req, res) => {
    const mw = createLiveApiProxyMiddleware({
      upstreamTarget,
      allowedHost: `127.0.0.1:${proxyPort}`,
      allowedOrigin: `http://127.0.0.1:${proxyPort}`,
    });
    mw(req, res, () => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('SPA_FALLBACK');
    });
  });

  await new Promise<void>((resolve) => proxyServer.listen(0, '127.0.0.1', () => resolve()));
  proxyPort = (proxyServer.address() as { port: number }).port;

  function rawReq(opts: {
    method: string;
    path: string;
    headers?: Record<string, string>;
    body?: string | Buffer;
  }): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
    return new Promise((resolve, reject) => {
      const r = http.request(
        {
          hostname: '127.0.0.1',
          port: proxyPort,
          method: opts.method,
          path: opts.path,
          headers: { host: `127.0.0.1:${proxyPort}`, ...(opts.headers || {}) },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.from(c)));
          res.on('end', () =>
            resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }),
          );
        },
      );
      r.on('error', reject);
      if (opts.body) r.write(opts.body);
      r.end();
    });
  }

  try {
    // A. Cross-site / Evil Origin rejected BEFORE touching upstream!
    const beforeHits = upstreamHits;
    const evilRes = await rawReq({
      method: 'POST',
      path: '/inspection/api/ask',
      headers: {
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
        'x-inspection': '1',
      },
      body: '{"question":"hack"}',
    });
    assert.equal(evilRes.status, 403);
    assert.equal(evilRes.headers['access-control-allow-origin'], undefined);
    assert.equal(upstreamHits, beforeHits, 'Rejected request MUST NEVER reach upstream');

    // B. Non-allowlisted /inspection/r51-version blocked by proxy
    const verRes = await rawReq({ method: 'GET', path: '/inspection/r51-version' });
    assert.equal(verRes.status, 404);
    assert.equal(upstreamHits, beforeHits);

    // C. GET /state preserves query params & rewrites Host
    const stateRes = await rawReq({
      method: 'GET',
      path: '/inspection/api/state?task=task-isolated-01',
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    assert.equal(stateRes.status, 200);
    assert.equal(lastUpstreamCapture.url, '/inspection/api/state?task=task-isolated-01');
    assert.equal(lastUpstreamCapture.host, `127.0.0.1:${upstreamPort}`);
    assert.equal(stateRes.headers['access-control-allow-origin'], undefined);

    // D. POST /ask adapts Origin to upstream & preserves X-Inspection: 1
    const askRes = await rawReq({
      method: 'POST',
      path: '/inspection/api/ask',
      headers: {
        origin: `http://127.0.0.1:${proxyPort}`,
        'sec-fetch-site': 'same-origin',
        'x-inspection': '1',
        'content-type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ task: 't-iso', rev: 1, question: '测试隔离写入' }),
    });
    assert.equal(askRes.status, 200);
    assert.equal(lastUpstreamCapture.origin, upstreamTarget);
    assert.equal(lastUpstreamCapture.xInspection, '1');
    assert.ok(lastUpstreamCapture.body?.includes('测试隔离写入'));

    // E. POST /upload preserves multipart boundary & payload bytes
    const boundary = '----SwaBoundaryTest999';
    const mpBody =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="files"; filename="iso.txt"\r\n` +
      `Content-Type: text/plain\r\n\r\n` +
      `隔离测试上传文本内容\r\n` +
      `--${boundary}--\r\n`;
    const upRes = await rawReq({
      method: 'POST',
      path: '/inspection/api/upload',
      headers: {
        origin: `http://127.0.0.1:${proxyPort}`,
        'sec-fetch-site': 'same-origin',
        'x-inspection': '1',
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'content-length': String(Buffer.byteLength(mpBody)),
      },
      body: mpBody,
    });
    assert.equal(upRes.status, 200);
    assert.equal(lastUpstreamCapture.contentType, `multipart/form-data; boundary=${boundary}`);
    assert.ok(lastUpstreamCapture.body?.includes('隔离测试上传文本内容'));

    // F. GET /file preserves Content-Disposition & binary bytes
    const fileRes = await rawReq({
      method: 'GET',
      path: '/inspection/api/file?task=t-iso&number=1',
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    assert.equal(fileRes.status, 200);
    assert.ok(String(fileRes.headers['content-disposition']).includes('filename*=UTF-8'));
    assert.ok(String(fileRes.headers['content-type']).includes('wordprocessingml.document'));
    assert.equal(fileRes.body.toString('binary'), 'PK\x03\x04MOCK-DOCX-BYTES');

    // G. 409 error passes through verbatim for frontend recovery
    const conflictRes = await rawReq({
      method: 'POST',
      path: '/inspection/api/save',
      headers: {
        origin: `http://127.0.0.1:${proxyPort}`,
        'sec-fetch-site': 'same-origin',
        'x-inspection': '1',
        'content-type': 'application/json',
      },
      body: '{}',
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(JSON.parse(conflictRes.body.toString('utf8')).code, 'REV_CONFLICT');

    // H. Close upstream -> proxy returns honest 502 UPSTREAM_UNREACHABLE (ZERO mock fallback!)
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
    const downRes = await rawReq({
      method: 'GET',
      path: '/inspection/api/capabilities',
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    assert.equal(downRes.status, 502);
    const downJson = JSON.parse(downRes.body.toString('utf8'));
    assert.equal(downJson.code, 'UPSTREAM_UNREACHABLE');
  } finally {
    await new Promise<void>((resolve) => proxyServer.close(() => resolve()));
    try {
      upstreamServer.close();
    } catch {
      /* already closed */
    }
  }
});

// ---------------------------------------------------------------------------
// 3. Runtime Environment Honesty & Domain API Facade Tests
// ---------------------------------------------------------------------------
await test('Runtime Env: 明确区分真实联调代理、离线演练、连接失败与同源测试桩（不单凭 mode=live 误判）', () => {
  const fx = describeSwaRuntime({
    isLiveBuild: false,
    devProxyTarget: '',
    connectionPhase: 'ready',
    capabilitiesMode: 'fixture',
    currentOrigin: 'http://127.0.0.1:5174',
  });
  assert.equal(fx.kind, 'fixture');
  assert.equal(fx.shortBadge, '离线演练');

  const devOk = describeSwaRuntime({
    isLiveBuild: true,
    devProxyTarget: 'http://127.0.0.1:18106',
    connectionPhase: 'ready',
    capabilitiesMode: 'live',
    currentOrigin: 'http://127.0.0.1:5173',
  });
  assert.equal(devOk.kind, 'live-dev-ready');
  assert.equal(devOk.shortBadge, '真实联调');
  assert.ok(devOk.endpointSummary.includes('127.0.0.1:18106'));

  const devDown = describeSwaRuntime({
    isLiveBuild: true,
    devProxyTarget: 'http://127.0.0.1:18106',
    connectionPhase: 'offline',
    capabilitiesMode: null,
    currentOrigin: 'http://127.0.0.1:5173',
  });
  assert.equal(devDown.kind, 'live-dev-offline');
  assert.ok(devDown.endpointSummary.includes('绝不自动切换模拟数据'));

  // Built static served on 4176 returning mode=live MUST NOT falsely claim confirmed 18106
  const staticMock4176 = describeSwaRuntime({
    isLiveBuild: true,
    devProxyTarget: '',
    connectionPhase: 'ready',
    capabilitiesMode: 'live',
    currentOrigin: 'http://127.0.0.1:4176',
  });
  assert.equal(staticMock4176.kind, 'live-static-ready');
  assert.ok(staticMock4176.endpointSummary.includes('http://127.0.0.1:4176/inspection/api/'));
  assert.ok(staticMock4176.honestyNote?.includes('4176'));

  // Proxy 502 error classification
  const err502 = classifyOperationError({
    operation: 'connect',
    status: 502,
    code: 'UPSTREAM_UNREACHABLE',
    message: '开发代理无法连接本机后端服务',
  });
  assert.equal(err502.badgeLabel, '后端不可达');
  assert.equal(err502.recommendedAction, 'reconnect');
  assert.ok(err502.title.includes('未自动切换模拟数据'));

  // Domain API facade wraps unified SwaTransport cleanly
  const domainApi = createSwaDomainApi(createSwaHttpTransport());
  assert.equal(typeof domainApi.system.getCapabilities, 'function');
  assert.equal(typeof domainApi.conversation.ask, 'function');
  assert.equal(typeof domainApi.evidence.getState, 'function');
  assert.equal(typeof domainApi.materials.upload, 'function');
  assert.equal(typeof domainApi.draft.save, 'function');
  assert.equal(typeof domainApi.exports.downloadFile, 'function');
});

console.log(`\n全部通过：${passed} / ${passed} 项 Vite Live 代理安全、流式透传与环境识别校验。`);
