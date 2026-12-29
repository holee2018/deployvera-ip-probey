const UPSTREAM_ORIGIN = "https://deployvera-ip-probe-d9f70a.apps.deployvera.com";
const UPSTREAM_HOST = new URL(UPSTREAM_ORIGIN).host;

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
]);

export default {
  async fetch(request) {
    const incomingUrl = new URL(request.url);
    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, UPSTREAM_ORIGIN);

    const headers = new Headers(request.headers);
    for (const h of HOP_BY_HOP_HEADERS) {
      headers.delete(h);
    }

    const clientIp = request.headers.get("cf-connecting-ip") || "";
    const prevXff = request.headers.get("x-forwarded-for");
    const nextXff = [clientIp, prevXff].filter(Boolean).join(", ");

    headers.set("Host", UPSTREAM_HOST);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", ""));
    if (nextXff) {
      headers.set("X-Forwarded-For", nextXff);
    }
    if (clientIp) {
      headers.set("X-Real-IP", clientIp);
    }

    const body =
      request.method === "GET" || request.method === "HEAD" ? undefined : request.body;

    const upstreamResp = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      redirect: "manual",
    });

    const outHeaders = new Headers(upstreamResp.headers);
    outHeaders.delete("content-security-policy");
    outHeaders.delete("content-security-policy-report-only");

    const location = outHeaders.get("location");
    if (location) {
      try {
        const locUrl = new URL(location, UPSTREAM_ORIGIN);
        if (locUrl.host === UPSTREAM_HOST) {
          locUrl.host = incomingUrl.host;
          locUrl.protocol = incomingUrl.protocol;
          outHeaders.set("location", locUrl.toString());
        }
      } catch {
        // 非标准 URL 保持原样
      }
    }

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      statusText: upstreamResp.statusText,
      headers: outHeaders,
    });
  },
};
