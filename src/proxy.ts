import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

function matchesSecret(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

function isAuthorized(
  authorization: string | null,
  username: string,
  password: string,
) {
  const match = /^Basic\s+([A-Za-z0-9+/]+={0,2})$/i.exec(authorization ?? "");
  if (!match) return false;

  const credentials = Buffer.from(match[1], "base64").toString("utf8");
  const separator = credentials.indexOf(":");
  if (separator < 0) return false;

  return (
    matchesSecret(credentials.slice(0, separator), username) &&
    matchesSecret(credentials.slice(separator + 1), password)
  );
}

function unavailable() {
  return new NextResponse("Demo authentication is not configured.", {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}

export function proxy(request: NextRequest) {
  if (process.env.RENDER !== "true") return NextResponse.next();

  const renderHost = process.env.RENDER_EXTERNAL_HOSTNAME?.toLowerCase();
  if (!renderHost) return unavailable();

  const host = request.headers.get("host")?.toLowerCase();
  const forwardedHost = request.headers.get("x-forwarded-host")?.toLowerCase();
  if (host !== renderHost || (forwardedHost && forwardedHost !== renderHost))
    return new NextResponse("Not Found", { status: 404 });

  const username = process.env.DEMO_USERNAME;
  const password = process.env.DEMO_PASSWORD;
  if (!username || !password) return unavailable();

  if (!isAuthorized(request.headers.get("authorization"), username, password))
    return new NextResponse("Authentication required.", {
      status: 401,
      headers: {
        "Cache-Control": "no-store",
        "WWW-Authenticate": 'Basic realm="Merchant Data Intelligence"',
      },
    });

  return NextResponse.next();
}

export const config = {
  matcher: ["/:path*"],
};
