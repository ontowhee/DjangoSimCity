import type { Connection } from './orm'

/**
 * Sessions and the lazy user. See SPEC.md §3.9.
 *
 * `AuthenticationMiddleware` sets `request.user` to a `SimpleLazyObject`: a
 * hollow shell that costs nothing until something touches it, at which point
 * a query fires. Templates touch it constantly, which is why pages that look
 * read-only still hit the database.
 */

export class ImproperlyConfigured extends Error {}

export interface SessionData {
  readonly userId: number | null
}

export interface Session {
  /** All the cookie carries: a key. The data is a row on the server. */
  readonly cookieValue: string
  readonly data: SessionData
}

export function createSession(data: Partial<SessionData> = {}): Session {
  return {
    cookieValue: 'sxk29fj20dks81mzq7',
    data: { userId: data.userId === undefined ? 1 : data.userId },
  }
}

export interface User {
  readonly username: string
  readonly isAuthenticated: boolean
}

export const ANONYMOUS_USER: User = { username: 'AnonymousUser', isAuthenticated: false }

/** A model of `SimpleLazyObject`: nothing happens until you look. */
export interface LazyUser {
  readonly evaluated: boolean
  get(): User
}

export interface Request {
  readonly session: Session | null
}

export interface AuthenticatedRequest extends Request {
  readonly user: LazyUser
}

/**
 * `AuthenticationMiddleware.process_request`.
 *
 * Raises when the session is not already attached — which is precisely what
 * happens if AuthenticationMiddleware is listed above SessionMiddleware.
 */
export function attachUser(
  request: Request,
  connection: Connection,
): AuthenticatedRequest {
  if (!request.session) {
    throw new ImproperlyConfigured(
      "The Django authentication middleware requires session middleware to be installed. Edit your MIDDLEWARE setting to insert 'django.contrib.sessions.middleware.SessionMiddleware' before 'django.contrib.auth.middleware.AuthenticationMiddleware'.",
    )
  }

  const session = request.session
  let cached: User | null = null

  return {
    session,
    user: {
      get evaluated() {
        return cached !== null
      },
      get() {
        if (cached) return cached

        const userId = session.data.userId
        if (userId === null) {
          // AnonymousUser is not a row. Nothing to fetch.
          cached = ANONYMOUS_USER
          return cached
        }

        // get_user(request) — this is the query nobody expects.
        connection.execute(
          {
            sql: 'SELECT "auth_user"."id", "auth_user"."username" FROM "auth_user" WHERE "auth_user"."id" = %s',
            params: [userId],
          },
          () => [{ id: userId, username: 'ada' }],
        )
        cached = { username: 'ada', isAuthenticated: true }
        return cached
      },
    },
  }
}
