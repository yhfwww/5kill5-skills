/**
 * Client state machine and key arbitration (`src/client-core.js`).
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createClientSuggestionMachine,
  isComposerInteractive,
  isSessionDraftClean,
  isSnapshotCleanForSuggestion,
} from '../src/client-core.js'

const tick = () => new Promise(resolve => setImmediate(resolve))

function env(overrides = {}) {
  return {
    sessionId: 's1',
    foreground: true,
    promptAllowed: true,
    editorEditable: true,
    composerTakenOver: false,
    planActive: false,
    goalActive: false,
    backgroundWorkRunning: false,
    running: false,
    hasError: false,
    submissionPending: false,
    draft: '',
    draftRev: 0,
    hasAttachments: false,
    hasInlineDecorators: false,
    phase: 'plain',
    popupOpen: false,
    composing: false,
    turnHint: 1,
    ...overrides,
  }
}

function fetchSpy(result = { status: 'ready', turn: 1, suggestion: '跑回归测试' }) {
  const calls = []
  return {
    calls,
    fetchSuggestion: (sessionId, turnHint, signal, options) => {
      calls.push({ sessionId, turnHint, options, signal })
      return Promise.resolve(result)
    },
  }
}

test('isSessionDraftClean requires an idle, empty, plain composer', () => {
  assert.equal(isSessionDraftClean(env()), true)
  assert.equal(isSessionDraftClean(null), false)
  assert.equal(isSessionDraftClean(env({ sessionId: '' })), false)
  for (const blocker of [
    { running: true },
    { hasError: true },
    { submissionPending: true },
    { phase: 'quote' },
    { draft: '草稿' },
    { hasAttachments: true },
    { hasInlineDecorators: true },
    { composing: true },
  ]) {
    assert.equal(isSessionDraftClean(env(blocker)), false, `expected blocked by ${JSON.stringify(blocker)}`)
  }
})

test('isComposerInteractive requires a foreground, editable, non-takeover composer', () => {
  assert.equal(isSnapshotCleanForSuggestion(env()), true)
  for (const blocker of [
    { foreground: false },
    { editorEditable: false },
    { promptAllowed: false },
    { composerTakenOver: true },
    { planActive: true },
    { goalActive: true },
    { backgroundWorkRunning: true },
  ]) {
    assert.equal(isComposerInteractive(env(blocker)), false, `expected blocked by ${JSON.stringify(blocker)}`)
  }
})

test('a completed turn arms one suggestion and shows it in an empty composer', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })

  machine.sync(env({ running: true }))
  assert.equal(spy.calls.length, 0)

  machine.sync(env({ running: false }))
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].options.requireLiveCompletion, false)

  await tick()
  assert.equal(machine.isPreviewVisible(), true)
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')

  machine.sync(env({ running: false }))
  assert.equal(spy.calls.length, 1, 'the same turn must never be requested twice')
})

test('typing hides the preview and clearing it restores the same suggestion', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()

  machine.sync(env({ draft: '我正在输入' }))
  assert.equal(machine.getVisibleSuggestion(), null)

  machine.sync(env({ draft: '' }))
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')
  assert.equal(spy.calls.length, 1, 'restoring must not re-request the model')
})

test('open popups hide the preview without dropping the cached suggestion', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()

  machine.sync(env({ popupOpen: true }))
  assert.equal(machine.isPreviewVisible(), false)
  machine.sync(env({ popupOpen: false }))
  assert.equal(machine.isPreviewVisible(), true)
})

test('suggestions never leak across sessions and are restored on return', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })

  machine.sync(env({ sessionId: 's1', running: true }))
  machine.sync(env({ sessionId: 's1', running: false }))
  await tick()
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')

  machine.sync(env({ sessionId: 's2', running: true }))
  assert.equal(machine.getVisibleSuggestion(), null, 'a switch must hide the previous session preview')

  machine.sync(env({ sessionId: 's1', running: false }))
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')
  assert.equal(spy.calls.length, 1)
})

test('switching back into a session without a cached suggestion backfills once', async () => {
  const spy = fetchSpy({ status: 'ready', turn: 2, suggestion: '跑回归测试' })
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })

  machine.noteSessionRunning('s1')
  machine.sync(env({ sessionId: 's1', running: true, turnHint: 2 }))
  machine.sync(env({ sessionId: 's2', running: true }))
  machine.sync(env({ sessionId: 's1', running: false, turnHint: 2 }))

  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].options.requireLiveCompletion, false, 'observed running lets the backfill skip the live-completion gate')
  await tick()
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')
})

test('a cold idle session asks the host with the live-completion gate', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: false }))
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].options.requireLiveCompletion, true)
})

test('results that arrive after an intervening turn are discarded', async () => {
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  const machine = createClientSuggestionMachine({
    fetchSuggestion: async () => {
      await gate
      return { status: 'ready', turn: 1, suggestion: '过期建议' }
    },
  })

  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  machine.sync(env({ running: true }))
  release()
  await tick()

  assert.equal(machine.getVisibleSuggestion(), null)
})

test('accepting a suggestion writes a draft and never submits', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()

  const accepted = []
  let focused = false
  const ok = machine.acceptSuggestion({
    acceptDraft: text => accepted.push(text),
    focusEditor: () => {
      focused = true
    },
  })
  assert.equal(ok, true)
  assert.deepEqual(accepted, ['跑回归测试'])
  assert.equal(focused, true)
})

test('Tab and ArrowRight are consumed only in the documented situations', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()

  const keydown = (key, extra = {}) => {
    let prevented = false
    return {
      key,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...extra,
      preventDefault() {
        prevented = true
        this.defaultPrevented = true
      },
      stopPropagation() {},
      get prevented() {
        return prevented
      },
    }
  }
  const accept = () => {
    const accepted = []
    return { accepted, context: { isEditorFocused: true, acceptDraft: text => accepted.push(text) } }
  }

  const tab = keydown('Tab')
  const tabAccept = accept()
  assert.equal(machine.handleKeyDown(tab, tabAccept.context), true)
  assert.deepEqual(tabAccept.accepted, ['跑回归测试'])
  assert.equal(tab.prevented, true)

  const shiftTab = keydown('Tab', { shiftKey: true })
  assert.equal(machine.handleKeyDown(shiftTab, accept().context), false, 'Shift+Tab keeps native focus traversal')
  assert.equal(shiftTab.prevented, false)

  const arrow = keydown('ArrowRight')
  assert.equal(machine.handleKeyDown(arrow, accept().context), true)

  const blend = keydown('Tab', { metaKey: true })
  assert.equal(machine.handleKeyDown(blend, accept().context), false, 'modifier chords belong to the host')

  const composing = keydown('Tab', { isComposing: true })
  assert.equal(machine.handleKeyDown(composing, accept().context), false, 'IME composition is never intercepted')

  const unfocused = accept()
  unfocused.context.isEditorFocused = false
  assert.equal(machine.handleKeyDown(keydown('Tab'), unfocused.context), false)

  const other = keydown('Escape')
  assert.equal(machine.handleKeyDown(other, accept().context), false)
})

test('ArrowRight is not stolen while a draft exists', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()

  const accepted = []
  const result = machine.handleKeyDown(
    { key: 'ArrowRight', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false },
    { isEditorFocused: true, acceptDraft: text => accepted.push(text), liveEnv: env({ draft: '已有内容' }) },
  )
  assert.equal(result, false)
  assert.deepEqual(accepted, [])
})

test('noteSessionRunning clears the cached suggestion for that session', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()
  assert.equal(machine.getVisibleSuggestion(), '跑回归测试')

  machine.noteSessionRunning('s1')
  assert.equal(machine.getVisibleSuggestion(), null)
})

test('subscribers are notified and dispose stops all work', async () => {
  const spy = fetchSpy()
  const machine = createClientSuggestionMachine({ fetchSuggestion: spy.fetchSuggestion })
  let notifications = 0
  machine.subscribe(() => {
    notifications += 1
  })

  machine.sync(env({ running: true }))
  machine.sync(env({ running: false }))
  await tick()
  assert.ok(notifications > 0, 'the overlay re-renders through the subscription')

  machine.dispose()
  const before = notifications
  machine.sync(env({ running: false }))
  assert.equal(notifications, before)
  assert.equal(machine.isPreviewVisible(), false)
  assert.equal(machine.getVisibleSuggestion(), null)
  assert.equal(machine.acceptSuggestion({ acceptDraft: () => {} }), false)
})
