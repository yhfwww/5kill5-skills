/**
 * Host coordinator and HTTP routes (`src/host.js`): single-flight, caching, staleness and auth.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'

import {
  createConfigRouteHandler,
  createSuggestionCoordinator,
  createSuggestRouteHandler,
} from '../src/host.js'

const userMessage = text => ({
  type: 'user/message',
  data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
})
const assistantMessage = text => ({
  type: 'assistant/message',
  data: { interrupted: false, message: { content: [{ type: 'text', text }] } },
})
const completedTurn = (turn = 1) => [
  { type: 'turn/start', data: { turn } },
  userMessage('把构建脚本补上'),
  assistantMessage('已补上构建脚本。'),
  { type: 'turn/end', data: { turn, reason: { kind: 'completed' } } },
]

function makeAgent({ events, status = 'idle', origin = 'main', inbox = {} } = {}) {
  return {
    id: 's1',
    status,
    inbox: { nextTurn: [], nextStep: [], ...inbox },
    session: { header: { origin }, snapshotEvents: () => events },
    model: { current: () => ({ provider: 'deepseek', model: 'deepseek-flash' }) },
  }
}

function makeCtx({ events = completedTurn(), status, origin, inbox, llm, extra = {} } = {}) {
  const agent = makeAgent({ events, status, origin, inbox })
  return {
    agents: { get: id => (id === agent.id ? agent : undefined), list: () => [agent] },
    llm,
    connection: { requestRejection: () => undefined },
    ...extra,
  }
}

function streamingLlm(chunks, state = {}) {
  return {
    prepareCall: async (controls) => {
      state.calls = (state.calls ?? 0) + 1
      state.controls = controls
      return {
        config: controls,
        stream: () => (async function* generate() {
          for (const chunk of chunks) yield chunk
        })(),
      }
    },
  }
}

function deferredLlm() {
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  const llm = {
    prepareCall: async controls => ({
      config: controls,
      stream: () => (async function* generate() {
        await gate
        yield { type: 'text-delta', index: 0, text: '跑回归测试' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })(),
    }),
  }
  return { llm, release }
}

function makeReq({ method = 'POST', headers = {}, body } = {}) {
  const payload = body === undefined ? [] : [Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8')]
  const req = Readable.from(payload)
  req.method = method
  req.headers = headers
  return req
}

function makeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[String(name).toLowerCase()] = value
    },
    end(chunk) {
      if (chunk !== undefined) this.body += String(chunk)
    },
  }
}

const jsonBody = (value, method = 'POST') => makeReq({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
})

test('coordinator returns a ready suggestion for the completed turn', async () => {
  const state = {}
  const llm = streamingLlm([
    { type: 'text-delta', index: 0, text: '跑一遍回归测试' },
    { type: 'finish', reason: { kind: 'stop' } },
  ], state)
  const coordinator = createSuggestionCoordinator(makeCtx({ llm }))

  const outcome = await coordinator.suggest('s1')
  assert.deepEqual(outcome, { status: 'ready', turn: 1, suggestion: '跑一遍回归测试' })
  assert.equal(state.calls, 1)
  assert.equal(state.controls.provider, 'deepseek')
  assert.equal(state.controls.maxTokens, 4096)

  const cached = await coordinator.suggest('s1')
  assert.deepEqual(cached, { status: 'ready', turn: 1, suggestion: '跑一遍回归测试' })
  assert.equal(state.calls, 1, 'second request must be served from the cache')
  assert.deepEqual(coordinator.stats(), { settled: 1, inflight: 0, liveCompleted: 0, disposed: false })
})

test('coordinator reports ineligible sessions without calling the model', async () => {
  const state = {}
  const llm = streamingLlm([], state)

  const running = createSuggestionCoordinator(makeCtx({ llm, status: 'running' }))
  assert.equal((await running.suggest('s1')).reason, 'agent-running')

  const subagent = createSuggestionCoordinator(makeCtx({ llm, origin: 'subagent' }))
  assert.equal((await subagent.suggest('s1')).reason, 'subagent')

  const inbox = createSuggestionCoordinator(makeCtx({ llm, inbox: { nextTurn: ['排队中'] } }))
  assert.equal((await inbox.suggest('s1')).reason, 'inbox-pending')

  const unknown = createSuggestionCoordinator(makeCtx({ llm }))
  assert.equal((await unknown.suggest('missing')).reason, 'agent-not-found')

  const noTurn = createSuggestionCoordinator(makeCtx({ llm, events: [userMessage('只有一句话')] }))
  assert.equal((await noTurn.suggest('s1')).reason, 'no-turn')

  assert.equal(state.calls ?? 0, 0, 'the model must not be called for ineligible sessions')
})

test('coordinator rejects stale expectedTurn hints and non-completed turns', async () => {
  const llm = streamingLlm([{ type: 'text-delta', index: 0, text: '跑测试' }, { type: 'finish', reason: { kind: 'stop' } }])
  const coordinator = createSuggestionCoordinator(makeCtx({ llm }))
  assert.deepEqual(await coordinator.suggest('s1', 7), {
    status: 'stale',
    turn: 1,
    suggestion: null,
    reason: 'turn-mismatch',
  })

  const cancelled = createSuggestionCoordinator(makeCtx({
    llm,
    events: [
      { type: 'turn/start', data: { turn: 1 } },
      userMessage('改一下'),
      assistantMessage('改好了'),
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'cancelled' } } },
    ],
  }))
  assert.equal((await cancelled.suggest('s1')).reason, 'cancelled')
})

test('coordinator refuses a historical turn when live completion is required', async () => {
  const llm = streamingLlm([{ type: 'text-delta', index: 0, text: '跑测试' }, { type: 'finish', reason: { kind: 'stop' } }])
  const coordinator = createSuggestionCoordinator(makeCtx({ llm }))

  const historical = await coordinator.suggest('s1', undefined, { requireLiveCompletion: true })
  assert.deepEqual(historical, { status: 'ineligible', turn: 1, suggestion: null, reason: 'historical-turn' })

  coordinator.markLiveTurnCompleted('s1', 1)
  assert.equal((await coordinator.suggest('s1', undefined, { requireLiveCompletion: true })).status, 'ready')
})

test('coordinator returns none when the model emits a tool call, a fence or no text', async () => {
  const toolCall = createSuggestionCoordinator(makeCtx({
    llm: streamingLlm([{ type: 'block-start', blockType: 'tool-call' }, { type: 'finish', reason: { kind: 'stop' } }]),
  }))
  assert.deepEqual(await toolCall.suggest('s1'), { status: 'none', turn: 1, suggestion: null })

  const truncated = createSuggestionCoordinator(makeCtx({
    llm: streamingLlm([{ type: 'text-delta', index: 0, text: '跑测试' }, { type: 'finish', reason: { kind: 'max-tokens' } }]),
  }))
  assert.equal((await truncated.suggest('s1')).suggestion, null)

  const sentinel = createSuggestionCoordinator(makeCtx({
    llm: streamingLlm([{ type: 'text-delta', index: 0, text: 'NONE' }, { type: 'finish', reason: { kind: 'stop' } }]),
  }))
  assert.deepEqual(await sentinel.suggest('s1'), { status: 'none', turn: 1, suggestion: null })
})

test('coordinator caches "no route" so a missing model never retries in a loop', async () => {
  const ctx = makeCtx({ llm: undefined })
  ctx.agents.get('s1').model = { current: () => null }
  const coordinator = createSuggestionCoordinator(ctx)
  assert.deepEqual(await coordinator.suggest('s1'), { status: 'none', turn: 1, suggestion: null, reason: 'no-llm-route' })
  assert.equal((await coordinator.suggest('s1')).reason, undefined, 'the cached null suggestion is returned without a reason')
})

test('aborting a session invalidates the in-flight suggestion', async () => {
  const { llm, release } = deferredLlm()
  const coordinator = createSuggestionCoordinator(makeCtx({ llm }))
  const pending = coordinator.suggest('s1')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(coordinator.stats().inflight, 1)

  coordinator.abortSessionInflight('s1')
  release()
  assert.deepEqual(await pending, { status: 'stale', turn: 1, suggestion: null, reason: 'invalidated' })
})

test('a timed-out suggestion degrades to none without failing the caller', async () => {
  const llm = {
    prepareCall: async controls => ({
      config: controls,
      stream: () => (async function* generate() {
        await new Promise(resolve => setTimeout(resolve, 120))
        yield { type: 'text-delta', index: 0, text: '跑测试' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })(),
    }),
  }
  const coordinator = createSuggestionCoordinator(makeCtx({ llm }), { timeoutMs: 30 })
  const outcome = await coordinator.suggest('s1')
  assert.equal(outcome.suggestion, null)
  assert.equal(outcome.status, 'none')
})

test('suggest route enforces auth, method, media type, body shape and size', async () => {
  const coordinator = {
    suggest: async (sessionId, expectedTurn, options) => ({ status: 'ready', turn: 1, suggestion: `${sessionId}:${expectedTurn}:${options.requireLiveCompletion}` }),
  }

  const rejecting = createSuggestRouteHandler(
    { connection: { requestRejection: () => 401 } },
    coordinator,
  )
  const denied = makeRes()
  await rejecting(jsonBody({ sessionId: 's1' }), denied)
  assert.equal(denied.statusCode, 401)
  assert.equal(JSON.parse(denied.body).code, 'unauthorized')

  const handler = createSuggestRouteHandler({}, coordinator)

  const wrongMethod = makeRes()
  await handler(makeReq({ method: 'GET' }), wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'POST')

  const wrongType = makeRes()
  await handler(makeReq({ headers: { 'content-type': 'text/plain' }, body: '{}' }), wrongType)
  assert.equal(wrongType.statusCode, 415)

  const malformed = makeRes()
  await handler(makeReq({ headers: { 'content-type': 'application/json' }, body: '{oops' }), malformed)
  assert.equal(malformed.statusCode, 400)
  assert.equal(JSON.parse(malformed.body).code, 'malformed-json')

  const missing = makeRes()
  await handler(jsonBody({ expectedTurn: 1 }), missing)
  assert.equal(missing.statusCode, 400)

  const badTurn = makeRes()
  await handler(jsonBody({ sessionId: 's1', expectedTurn: -1 }), badTurn)
  assert.equal(badTurn.statusCode, 400)

  const fractionalTurn = makeRes()
  await handler(jsonBody({ sessionId: 's1', expectedTurn: 1.5 }), fractionalTurn)
  assert.equal(fractionalTurn.statusCode, 400)

  const tooLarge = makeRes()
  await handler(makeReq({ headers: { 'content-type': 'application/json' }, body: 'x'.repeat(20_000) }), tooLarge)
  assert.equal(tooLarge.statusCode, 413)

  const ok = makeRes()
  await handler(jsonBody({ sessionId: 's1', expectedTurn: 1, requireLiveCompletion: true }), ok)
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(JSON.parse(ok.body), { status: 'ready', turn: 1, suggestion: 's1:1:true' })
  assert.equal(ok.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(ok.headers['cache-control'], 'no-store')
})

test('config route reports defaults and read-only profiles', async () => {
  const coordinator = createSuggestionCoordinator(makeCtx({}))
  const handler = createConfigRouteHandler({}, coordinator)

  const res = makeRes()
  await handler(makeReq({ method: 'GET', headers: {} }), res)
  assert.equal(res.statusCode, 200)
  const body = JSON.parse(res.body)
  assert.deepEqual(body.config, {
    maxInputBytes: 6000,
    maxOutputTokens: 4096,
    timeoutMs: 30000,
    provider: null,
    model: null,
  })
  assert.deepEqual(body.defaults, { maxInputBytes: 6000, maxOutputTokens: 4096, timeoutMs: 30000 })
  assert.equal(body.maxTimeoutMs, 300000)
  assert.equal(body.editable, false)
  assert.deepEqual(body.providers, [])
  assert.equal(body.defaultRoute, null)
})

test('config route persists a valid update and applies it to the coordinator', async () => {
  const coordinator = createSuggestionCoordinator(makeCtx({}))
  const entry = { id: 'next-step-suggestion' }
  const edits = []
  const ctx = {
    fiber: { entry },
    configEditor: {
      entries: () => [entry],
      edit: async (target, updater) => {
        edits.push(updater(target))
      },
    },
  }
  const handler = createConfigRouteHandler(ctx, coordinator)

  const res = makeRes()
  await handler(jsonBody({
    maxInputBytes: 7000,
    maxOutputTokens: 2048,
    timeoutMs: 20000,
    provider: null,
    model: null,
  }), res)

  assert.equal(res.statusCode, 200)
  assert.deepEqual(edits, [{ maxInputBytes: 7000, maxOutputTokens: 2048, timeoutMs: 20000 }])
  assert.equal(coordinator.config.maxInputBytes, 7000)
  assert.equal(coordinator.config.timeoutMs, 20000)
  const body = JSON.parse(res.body)
  assert.equal(body.ok, true)
  assert.equal(body.config.maxInputBytes, 7000)
})

test('config route rejects invalid payloads and unsaveable profiles', async () => {
  const coordinator = createSuggestionCoordinator(makeCtx({}))

  const invalid = makeRes()
  await createConfigRouteHandler({}, coordinator)(jsonBody({ timeoutMs: 0 }), invalid)
  assert.equal(invalid.statusCode, 400)
  assert.equal(JSON.parse(invalid.body).code, 'invalid-config')

  const noEditor = makeRes()
  await createConfigRouteHandler({}, coordinator)(jsonBody({ timeoutMs: 5000 }), noEditor)
  assert.equal(noEditor.statusCode, 409)
  assert.equal(JSON.parse(noEditor.body).code, 'config-editor-unavailable')

  const readOnlyEditor = makeRes()
  await createConfigRouteHandler({
    fiber: { entry: { id: 'next-step-suggestion' } },
    configEditor: { entries: () => [], edit: async () => {} },
  }, coordinator)(jsonBody({ timeoutMs: 5000 }), readOnlyEditor)
  assert.equal(readOnlyEditor.statusCode, 200, 'a profile that lists the entry may still save')

  const wrongMethod = makeRes()
  await createConfigRouteHandler({}, coordinator)(makeReq({ method: 'PUT', headers: {} }), wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'GET, POST')

  const wrongType = makeRes()
  await createConfigRouteHandler({}, coordinator)(
    makeReq({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }),
    wrongType,
  )
  assert.equal(wrongType.statusCode, 415)
})

test('config route surfaces a rejected save as 409', async () => {
  const coordinator = createSuggestionCoordinator(makeCtx({}))
  const entry = { id: 'next-step-suggestion' }
  const handler = createConfigRouteHandler({
    fiber: { entry },
    configEditor: {
      entries: () => [entry],
      edit: async () => {
        throw new Error('locked profile')
      },
    },
  }, coordinator)

  const res = makeRes()
  await handler(jsonBody({ timeoutMs: 5000 }), res)
  assert.equal(res.statusCode, 409)
  assert.equal(JSON.parse(res.body).code, 'save-rejected')
  assert.match(JSON.parse(res.body).message, /locked profile/u)
})
