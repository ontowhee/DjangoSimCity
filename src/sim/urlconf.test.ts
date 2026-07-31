import { describe, expect, it } from 'vitest'
import { Resolver404, URLPATTERNS, resolve } from './urlconf'

describe('resolve', () => {
  it('matches the product detail route', () => {
    const match = resolve('/p/aeron-chair/')
    expect(match.func).toBe('product_detail')
    expect(match.url_name).toBe('product-detail')
    expect(match.route).toBe('p/<slug:slug>/')
  })

  it('turns a URL segment into a view argument', () => {
    // This is the moment a URL becomes a function argument.
    expect(resolve('/p/aeron-chair/').kwargs).toEqual({ slug: 'aeron-chair' })
    expect(resolve('/p/aeron-chair/').captured_kwargs).toEqual({
      slug: 'aeron-chair',
    })
  })

  it('rejects earlier patterns in urlpatterns order before matching', () => {
    // URLResolver walks urlpatterns top to bottom and the first match wins.
    // `tried` is what the 404 debug page shows you.
    expect(resolve('/p/aeron-chair/').tried).toEqual([
      '',
      'c/<slug:slug>/',
      'p/<slug:slug>/',
    ])
  })

  it('matches the empty route only for the site root', () => {
    const match = resolve('/')
    expect(match.url_name).toBe('storefront')
    expect(match.tried).toEqual([''])
  })

  it('converts an int argument to a number, not a string', () => {
    const match = resolve('/orders/12/')
    expect(match.kwargs).toEqual({ pk: 12 })
    expect(typeof match.kwargs.pk).toBe('number')
  })

  it('refuses to let a slug swallow a slash', () => {
    // <slug:...> is [-a-zA-Z0-9_]+, so it cannot cross a path separator.
    expect(() => resolve('/p/aeron/chair/')).toThrow(Resolver404)
  })

  it('reports everything it tried when nothing matches', () => {
    try {
      resolve('/nope/')
      expect.unreachable('should have raised Resolver404')
    } catch (error) {
      expect(error).toBeInstanceOf(Resolver404)
      expect((error as Resolver404).tried).toEqual(
        URLPATTERNS.map((pattern) => pattern.route),
      )
    }
  })

  it('names the view the way reverse() and {% url %} see it', () => {
    expect(resolve('/checkout/').view_name).toBe('checkout')
  })
})
