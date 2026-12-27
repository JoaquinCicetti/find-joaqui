import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createTwoFactor } from './two-factor.ts'

// RFC 6238, appendix B: the key "12345678901234567890" and the last six digits of its SHA-1 codes.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const AT_2005 = { time: '2005-03-18T01:58:29Z', code: '081804', after: '050471' }
const TWO_STEPS_MS = 60_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(AT_2005.time))
})

afterEach(() => {
  vi.useRealTimers()
})

test.each([
  ['1970-01-01T00:00:59Z', '287082'],
  ['2005-03-18T01:58:29Z', '081804'],
  ['2009-02-13T23:31:30Z', '005924'],
  ['2033-05-18T03:33:20Z', '279037'],
  ['2603-10-11T11:33:20Z', '353130'],
])('at %s it accepts the code of the RFC', (time, code) => {
  vi.setSystemTime(new Date(time))
  expect(createTwoFactor(SECRET).accepts(code)).toBe(true)
})

test('a code works once', () => {
  const twoFactor = createTwoFactor(SECRET)
  expect(twoFactor.accepts(AT_2005.code)).toBe(true)
  expect(twoFactor.accepts(AT_2005.code)).toBe(false)
})

test('the next code works for a phone that runs ahead', () => {
  expect(createTwoFactor(SECRET).accepts(AT_2005.after)).toBe(true)
})

test('a code older than the last one used is refused', () => {
  const twoFactor = createTwoFactor(SECRET)
  twoFactor.accepts(AT_2005.after)
  expect(twoFactor.accepts(AT_2005.code)).toBe(false)
})

test('a code stops working two steps later', () => {
  vi.advanceTimersByTime(TWO_STEPS_MS)
  expect(createTwoFactor(SECRET).accepts(AT_2005.code)).toBe(false)
})

test('a code typed with a space works', () => {
  expect(createTwoFactor(SECRET).accepts('081 804')).toBe(true)
})

test.each([[undefined], [null], [81804], [''], ['81804'], ['0081804'], ['000000']])(
  'it refuses %s',
  (candidate) => {
    expect(createTwoFactor(SECRET).accepts(candidate)).toBe(false)
  },
)

test('with no secret it is off and asks for nothing', () => {
  const twoFactor = createTwoFactor('')
  expect(twoFactor.enabled).toBe(false)
  expect(twoFactor.accepts(undefined)).toBe(true)
})

test.each([
  ['GEZDGNBV'],
  ['gezdgnbvgy3tqojqgezdgnbvgy3tqojq'],
  ['1EZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'],
])('the server refuses to start with the secret %s', (secret) => {
  expect(() => createTwoFactor(secret)).toThrow('ADMIN_TOTP_SECRET')
})
