import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { hostedDevApi } from './hosted-dev';

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const hostedDev = env.DOIS_INGRESSOS_HOSTED_DEV === '1';
    if (hostedDev && new URL(request.url).pathname.startsWith('/api/')) {
      if (!env.DB) return new Response('DEV database unavailable', { status: 503 });
      return hostedDevApi(request, env.DB);
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    if (!hostedDev || new URL(request.url).pathname !== '/' || !response.headers.get('content-type')?.includes('text/html')) return response;
    const html = (await response.text()).replace('<title>', '<title>DEV · ').replace('<body class="auth-loading">', '<body class="auth-loading"><div style="position:relative;z-index:10000;padding:10px 16px;background:#ffe08a;color:#171717;font:600 14px system-ui;text-align:center" role="note">DEV · Dados de teste separados · Interface atual, antes da revisão</div>');
    const headers = new Headers(response.headers);
    headers.delete('Content-Length');
    headers.delete('ETag');
    headers.set('Cache-Control', 'no-store');
    return new Response(html, { status: response.status, headers });
  },
};

export default worker;
