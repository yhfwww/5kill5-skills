/**
 * Host configuration validation and route resolution (`src/host.js`).
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_HOST_CONFIG,
  HostConfigSchema,
  resolveHostConfig,
  resolveModelRoute,
} from '../src/host.js'

test('resolveHostConfig applies documented defaults', () => {
  const config = resolveHostConfig()
  assert.deepEqual({ ...config }, {
    maxInputBytes: 6000,
    maxOutputTokens: 4096,
    timeoutMs: 30000,
  })
  assert.deepEqual({ ...DEFAULT_HOST_CONFIG }, {
    maxInputBytes: 6000,
    maxOutputTokens: 4096,
    timeoutMs: 30000,
  })
  assert.equal(Object.isFrozen(config), true)
})

test('resolveHostConfig rejects unknown keys so typos cannot be ignored silently', () => {
  assert.throws(() => resolveHostConfig({ maxInputByte: 5000 }), /unknown config key "maxInputByte"/u)
  assert.throws(() => resolveHostConfig([]), /config must be an object/u)
  assert.throws(() => resolveHostConfig(null), /config must be an object/u)
})

test('resolveHostConfig requires positive integer limits', () => {
  for (const value of [0, -1, 1.5, '6000', Number.NaN]) {
    assert.throws(() => resolveHostConfig({ maxInputBytes: value }), /maxInputBytes must be a positive integer|config must be an object/u)
  }
  assert.throws(() => resolveHostConfig({ timeoutMs: 300_001 }), /timeoutMs must not exceed 300000/u)
})

test('resolveHostConfig keeps provider and model paired and trimmed', () => {
  assert.throws(() => resolveHostConfig({ provider: 'deepseek' }), /provider and model must be configured together/u)
  assert.throws(() => resolveHostConfig({ model: 'deepseek-flash' }), /provider and model must be configured together/u)
  assert.throws(() => resolveHostConfig({ provider: '  ', model: 'deepseek-flash' }), /non-empty strings/u)

  const config = resolveHostConfig({ provider: ' deepseek ', model: ' deepseek-flash ' })
  assert.equal(config.provider, 'deepseek')
  assert.equal(config.model, 'deepseek-flash')
})

test('HostConfigSchema exposes Standard Schema v1 validate()', () => {
  assert.equal(HostConfigSchema['~standard'].version, 1)
  const ok = HostConfigSchema['~standard'].validate({ timeoutMs: 5000 })
  assert.equal(ok.issues, undefined)
  assert.equal(ok.value.timeoutMs, 5000)

  const bad = HostConfigSchema['~standard'].validate({ timeoutMs: -1 })
  assert.equal(bad.value, undefined)
  assert.match(bad.issues[0].message, /timeoutMs must be a positive integer/u)
})

test('resolveModelRoute prefers the pinned route, then agent, header and default selection', () => {
  const config = resolveHostConfig({ provider: 'pinned', model: 'pinned-model' })
  const agent = {
    model: { current: () => ({ provider: 'agent-provider', model: 'agent-model' }) },
    session: { requestHeader: () => ({ config: { provider: 'header-provider', model: 'header-model' } }) },
  }
  assert.deepEqual(resolveModelRoute({}, agent, config), { provider: 'pinned', model: 'pinned-model' })

  const sessionConfig = resolveHostConfig()
  assert.deepEqual(resolveModelRoute({}, agent, sessionConfig), {
    provider: 'agent-provider',
    model: 'agent-model',
  })

  const headerOnly = {
    model: { current: () => null },
    session: { requestHeader: () => ({ config: { provider: 'header-provider', model: 'header-model' } }) },
  }
  assert.deepEqual(resolveModelRoute({}, headerOnly, sessionConfig), {
    provider: 'header-provider',
    model: 'header-model',
  })

  const defaultOnly = {}
  const ctx = { get: key => (key === 'agentDefaultModel' ? { currentSelection: () => ({ provider: 'default-provider', model: 'default-model' }) } : undefined) }
  assert.deepEqual(resolveModelRoute(ctx, defaultOnly, sessionConfig), {
    provider: 'default-provider',
    model: 'default-model',
  })

  assert.equal(resolveModelRoute({}, {}, sessionConfig), null)
})
