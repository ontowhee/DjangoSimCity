/**
 * The default MIDDLEWARE, in `startproject` order.
 *
 * Every flag here was read off the Django 6.0 source rather than remembered.
 * The asymmetries are the interesting part: AuthenticationMiddleware defines
 * no `process_response`, XFrameOptionsMiddleware defines no `process_request`,
 * and only CsrfViewMiddleware implements `process_view`.
 *
 * Note that a middleware without `process_response` is still *traversed* on
 * the way out — `MiddlewareMixin.__call__` returns the response back through
 * it. It simply does nothing. Traversal and effect are different things.
 */
export interface MiddlewareEntry {
  /** The dotted path as written in settings.MIDDLEWARE. */
  readonly path: string
  readonly name: string
  /** Short label for the arch. */
  readonly label: string
  readonly processRequest: boolean
  readonly processView: boolean
  readonly processResponse: boolean
  /** What it does on the way in, in one line. Empty when it does nothing. */
  readonly inbound: string
  /** What it does on the way out. Empty when it does nothing. */
  readonly outbound: string
}

export const MIDDLEWARE: readonly MiddlewareEntry[] = [
  {
    path: 'django.middleware.security.SecurityMiddleware',
    name: 'SecurityMiddleware',
    label: 'Security',
    processRequest: true,
    processView: false,
    processResponse: true,
    inbound: 'Redirects to HTTPS when SECURE_SSL_REDIRECT is set.',
    outbound:
      'Sets Strict-Transport-Security, X-Content-Type-Options, Referrer-Policy, Cross-Origin-Opener-Policy.',
  },
  {
    path: 'django.contrib.sessions.middleware.SessionMiddleware',
    name: 'SessionMiddleware',
    label: 'Sessions',
    processRequest: true,
    processView: false,
    processResponse: true,
    inbound:
      'Reads the session cookie and attaches request.session as a SessionStore. The cookie holds only a key; the data is a row.',
    outbound: 'Writes the session cookie if modified, and varies on Cookie.',
  },
  {
    path: 'django.middleware.common.CommonMiddleware',
    name: 'CommonMiddleware',
    label: 'Common',
    processRequest: true,
    processView: false,
    processResponse: true,
    inbound: 'Applies DISALLOWED_USER_AGENTS, PREPEND_WWW and APPEND_SLASH.',
    outbound: 'Sets Content-Length.',
  },
  {
    path: 'django.middleware.csrf.CsrfViewMiddleware',
    name: 'CsrfViewMiddleware',
    label: 'CSRF',
    processRequest: true,
    processView: true,
    processResponse: true,
    inbound: 'Reads the CSRF cookie onto the request.',
    outbound: 'Sets the CSRF cookie if it was used.',
  },
  {
    path: 'django.contrib.auth.middleware.AuthenticationMiddleware',
    name: 'AuthenticationMiddleware',
    label: 'Authentication',
    processRequest: true,
    processView: false,
    // No process_response. The response passes through and nothing happens.
    processResponse: false,
    inbound:
      'Sets request.user = SimpleLazyObject(lambda: get_user(request)) — a hollow shell until something touches it. Raises ImproperlyConfigured if request.session is missing.',
    outbound: '',
  },
  {
    path: 'django.contrib.messages.middleware.MessageMiddleware',
    name: 'MessageMiddleware',
    label: 'Messages',
    processRequest: true,
    processView: false,
    processResponse: true,
    inbound: 'Sets request._messages = default_storage(request).',
    outbound: 'Saves the messages via request._messages.update(response).',
  },
  {
    path: 'django.middleware.clickjacking.XFrameOptionsMiddleware',
    name: 'XFrameOptionsMiddleware',
    label: 'Clickjacking',
    // No process_request. Nothing happens on the way in.
    processRequest: false,
    processView: false,
    processResponse: true,
    inbound: '',
    outbound: 'Sets the X-Frame-Options header, DENY by default.',
  },
]

/**
 * Django 6.0 ships this but `startproject` does not enable it. Modelled as an
 * unbuilt eighth arch the city can switch on.
 */
export const AVAILABLE_MIDDLEWARE: readonly MiddlewareEntry[] = [
  {
    path: 'django.middleware.csp.ContentSecurityPolicyMiddleware',
    name: 'ContentSecurityPolicyMiddleware',
    label: 'CSP',
    processRequest: false,
    processView: false,
    processResponse: true,
    inbound: '',
    outbound: 'Sets Content-Security-Policy from SECURE_CSP. New in Django 6.0.',
  },
]
