/**
 * Honest Runtime & Connection Environment Descriptor for 安巡智查.
 *
 * Explicitly separates:
 * 1. Offline Fixture (`npm run dev:fixture` / `npm run dev`) — purely local simulated data, never contacts 18106.
 * 2. Live Dev Proxy (`npm run dev:live` on 127.0.0.1:5173) — explicitly proxies `/inspection/api/*` to fixed `127.0.0.1:18106`.
 * 3. Live Static Build (`dist/` mounted at `/work/`) — same-origin `/inspection/api/`; NEVER claims
 *    "confirmed real 18106 backend" solely because `capabilities.mode === 'live'` (test servers like 4176 also return `live`).
 * 4. Connection Failed — explicitly reports failure reason & retry action, NEVER falls back to mock data.
 */

export type RuntimeEnvKind =
  | 'fixture'
  | 'live-dev-loading'
  | 'live-dev-ready'
  | 'live-dev-degraded'
  | 'live-dev-offline'
  | 'live-static-loading'
  | 'live-static-ready'
  | 'live-static-degraded'
  | 'live-static-offline';

export interface RuntimeEnvInfo {
  kind: RuntimeEnvKind;
  shortBadge: string;
  statusLabel: string;
  endpointSummary: string;
  honestyNote?: string;
  tone: 'success' | 'warning' | 'danger' | 'accent';
}

export function describeSwaRuntime(params: {
  isLiveBuild: boolean;
  devProxyTarget: string;
  connectionPhase: 'loading' | 'ready' | 'degraded' | 'offline';
  capabilitiesMode?: 'live' | 'fixture' | null;
  currentOrigin?: string;
}): RuntimeEnvInfo {
  const origin = (params.currentOrigin || '').replace(/\/+$/, '');
  const proxyTarget = (params.devProxyTarget || '').trim();

  // 1. Offline fixture mode (never accesses 18106)
  if (!params.isLiveBuild) {
    return {
      kind: 'fixture',
      shortBadge: '离线演练',
      statusLabel: '离线演练（模拟数据）',
      endpointSummary: '本机模拟适配器（不会访问 18106 真实后端）',
      tone: 'accent',
    };
  }

  // 2. Live dev server proxying strictly to fixed local backend (5173 -> 18106)
  if (proxyTarget) {
    if (params.connectionPhase === 'offline') {
      return {
        kind: 'live-dev-offline',
        shortBadge: '联调断连',
        statusLabel: '真实联调连接失败',
        endpointSummary: `开发代理目标 ${proxyTarget} 不可达（绝不自动切换模拟数据）`,
        tone: 'danger',
      };
    }
    if (params.connectionPhase === 'loading') {
      return {
        kind: 'live-dev-loading',
        shortBadge: '联调连接中',
        statusLabel: '正在连接联调后端…',
        endpointSummary: `${origin || 'http://127.0.0.1:5173'}/inspection/api/ → ${proxyTarget}`,
        tone: 'warning',
      };
    }
    if (params.connectionPhase === 'degraded') {
      return {
        kind: 'live-dev-degraded',
        shortBadge: '联调·模型未就绪',
        statusLabel: '联调已连通，本机模型未就绪',
        endpointSummary: `开发代理目标：${proxyTarget}（仅转发 SWA-4.1 业务接口）`,
        tone: 'warning',
      };
    }
    return {
      kind: 'live-dev-ready',
      shortBadge: '真实联调',
      statusLabel: '真实联调已连接',
      endpointSummary: `开发代理目标：${proxyTarget}（仅转发 SWA-4.1 业务接口）`,
      honestyNote: '当前页面通过本机 Vite 安全代理访问固定后端，保存代码可热更新。',
      tone: 'success',
    };
  }

  // 3. Built static live bundle (`/work/`): same-origin `/inspection/api/`
  //    Do NOT equate `mode === 'live'` alone with confirmed real 18106!
  const apiSource = origin ? `${origin}/inspection/api/` : '/inspection/api/';
  if (params.connectionPhase === 'offline') {
    return {
      kind: 'live-static-offline',
      shortBadge: '连接失败',
      statusLabel: '同源服务连接失败',
      endpointSummary: `无法访问 ${apiSource}（不自动切换模拟数据）`,
      tone: 'danger',
    };
  }
  if (params.connectionPhase === 'loading') {
    return {
      kind: 'live-static-loading',
      shortBadge: '连接中',
      statusLabel: '正在连接同源服务…',
      endpointSummary: `接口地址：${apiSource}`,
      tone: 'warning',
    };
  }
  if (params.connectionPhase === 'degraded') {
    return {
      kind: 'live-static-degraded',
      shortBadge: '模型未就绪',
      statusLabel: '同源服务已连，模型未就绪',
      endpointSummary: `接口来源：${apiSource}`,
      tone: 'warning',
    };
  }
  return {
    kind: 'live-static-ready',
    shortBadge: '同源服务',
    statusLabel: '同源接口已连接',
    endpointSummary: `接口来源：${apiSource}（声明模式：${params.capabilitiesMode || 'live'}）`,
    honestyNote: '测试桩（如 4176）同样可能返回 mode=live，请结合当前访问站点确认真实运行环境。',
    tone: 'success',
  };
}
