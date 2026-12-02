import type { HttpHandler, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import type { Pool } from 'pg';
import { resolveSession, type Principal, type Role } from './access';


type Method = 'GET' | 'POST';

export function notFound(): HttpResponseInit {
  return error(404, 'not_found', 'Resource not found.');
}

function error(status: number, code: string, message: string): HttpResponseInit {
  return { status, jsonBody: { error: { code, message } } };
}

// Register the route for its method and OPTIONS so preflight reaches this handler.
export function withCors(method: Method, handler: HttpHandler): HttpHandler {
  return async (req, ctx) => {
    const pagesOrigin = process.env.CORS_ORIGIN ?? 'https://jminnovator25.github.io';
    const origin = req.headers.get('origin');
    const headers = new Headers({ Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers' });
    if (origin !== null && origin !== pagesOrigin) {
      return { ...error(403, 'origin_denied', 'Origin is not allowed.'), headers };
    }
    if (origin === pagesOrigin) headers.set('Access-Control-Allow-Origin', pagesOrigin);
    if (req.method === 'OPTIONS') {
      const requested = req.headers.get('access-control-request-headers');
      if (!origin || req.headers.get('access-control-request-method') !== method ||
          (requested && requested.split(',').some(h => !['authorization', 'content-type'].includes(h.trim().toLowerCase())))) {
        return { ...error(403, 'preflight_denied', 'Request is not allowed.'), headers };
      }
      headers.set('Access-Control-Allow-Methods', method);
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      return { status: 204, headers };
    }
    if (req.method !== method) {
      headers.set('Allow', method + ', OPTIONS');
      return { ...error(405, 'method_denied', 'Method is not allowed.'), headers };
    }
    const response = await handler(req, ctx);
    const merged = new Headers(response.headers);
    const vary = merged.get('vary');
    headers.forEach((value, key) => merged.set(key, key === 'vary' && vary ? vary + ', ' + value : value));
    return { ...response, headers: merged };
  };
}

type AuthorizedHandler = (req: HttpRequest, ctx: InvocationContext, user: Principal) =>
  HttpResponseInit | Promise<HttpResponseInit>;

export function withSession(db: Pool, method: Method, roles: readonly Role[], handler: AuthorizedHandler): HttpHandler {
  return withCors(method, async (req, ctx) => {
    const user = await resolveSession(db, req.headers.get('authorization'));
    if (!user) return {
      ...error(401, 'unauthorized', 'A valid session is required.'),
      headers: { 'WWW-Authenticate': 'Bearer' }
    };
    if (!roles.includes(user.role)) return error(403, 'forbidden', 'Permission denied.');
    return handler(req, ctx, user);
  });
}
