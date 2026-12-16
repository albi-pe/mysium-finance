import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/;

/** Cheap gate: no session cookie → sign in. Pages and routes still verify with auth(). */
export function proxy(request: NextRequest) {
  if (request.cookies.getAll().some(({ name }) => SESSION_COOKIE.test(name))) return NextResponse.next();
  return NextResponse.redirect(new URL("/signin", request.nextUrl), 307);
}

export const config = { matcher: ["/((?!api/auth|_next|signin|.*\\..*).*)"] };
