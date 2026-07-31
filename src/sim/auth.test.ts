import { describe, expect, it } from 'vitest'
import { ImproperlyConfigured, attachUser, createSession } from './auth'
import { createConnection } from './orm'

describe('AuthenticationMiddleware', () => {
  it('attaches a user that is hollow until something touches it', () => {
    // request.user = SimpleLazyObject(lambda: get_user(request)). Attaching
    // it costs nothing at all.
    const connection = createConnection()
    const request = attachUser({ session: createSession() }, connection)

    expect(request.user.evaluated).toBe(false)
    expect(connection.queries).toEqual([])
  })

  it('fires a query the first time the user is read', () => {
    // The exit test: touching request.user from a template is what turns a
    // hollow object into a database query, and people do not expect it.
    const connection = createConnection()
    const request = attachUser({ session: createSession() }, connection)

    request.user.get()

    expect(request.user.evaluated).toBe(true)
    expect(connection.queries).toHaveLength(1)
    expect(connection.queries[0]?.sql).toContain('auth_user')
  })

  it('costs nothing the second time', () => {
    const connection = createConnection()
    const request = attachUser({ session: createSession() }, connection)

    request.user.get()
    request.user.get()

    expect(connection.queries).toHaveLength(1)
  })

  it('needs the session to already be there', () => {
    // AuthenticationMiddleware raises if request.session is missing, which is
    // exactly what happens when it is listed above SessionMiddleware.
    const connection = createConnection()
    expect(() => attachUser({ session: null }, connection)).toThrow(
      ImproperlyConfigured,
    )
  })

  it("says why, in Django's own words", () => {
    const connection = createConnection()
    expect(() => attachUser({ session: null }, connection)).toThrow(
      /SessionMiddleware/,
    )
  })

  it('is anonymous when the session holds no user', () => {
    const connection = createConnection()
    const request = attachUser({ session: createSession({ userId: null }) }, connection)

    expect(request.user.get().isAuthenticated).toBe(false)
    // AnonymousUser is not a row, so there is nothing to fetch.
    expect(connection.queries).toEqual([])
  })
})

describe('the session', () => {
  it('keeps only a key in the cookie', () => {
    const session = createSession()
    expect(session.cookieValue.length).toBeGreaterThan(8)
    expect(session.cookieValue).not.toContain('Ada')
  })

  it('holds the data server-side, as a row', () => {
    const session = createSession()
    expect(session.data.userId).toBe(1)
  })
})
