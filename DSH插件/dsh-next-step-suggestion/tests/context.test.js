/**
 * Bounded turn-context extraction and model-output sanitization (`src/context.js`).
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  clipHeadTail,
  extractTextBlocks,
  extractTurnContext,
  parseSuggestionOutput,
  SUGGESTION_SYSTEM_PROMPT,
  stripSystemReminders,
} from '../src/context.js'

const userMessage = (text, kind = 'user') => ({
  type: 'user/message',
  data: { source: { kind }, content: [{ type: 'text', text }] },
})
const assistantMessage = (text, interrupted = false) => ({
  type: 'assistant/message',
  data: { interrupted, message: { content: [{ type: 'text', text }] } },
})
const turnStart = turn => ({ type: 'turn/start', data: { turn } })
const turnEnd = (turn, kind = 'completed') => ({ type: 'turn/end', data: { turn, reason: { kind } } })

const envelopeOf = promptInput => JSON.parse(promptInput.slice(promptInput.indexOf('\n') + 1))

test('system prompt states the user-voice, single-line and NONE contract', () => {
  assert.match(SUGGESTION_SYSTEM_PROMPT, /USER perspective/u)
  assert.match(SUGGESTION_SYSTEM_PROMPT, /Output ONLY the exact token NONE/u)
})

test('stripSystemReminders removes injected reminder blocks only', () => {
  assert.equal(stripSystemReminders('你好<system-reminder>内部</system-reminder>世界'), '你好世界')
  assert.equal(stripSystemReminders('  <system-reminder>只此</system-reminder>  '), '')
  assert.equal(stripSystemReminders('保留这段'), '保留这段')
  assert.equal(stripSystemReminders(undefined), '')
})

test('extractTextBlocks keeps text blocks and ignores reasoning, images and tool calls', () => {
  const content = [
    { type: 'text', text: '第一段' },
    { type: 'reasoning', text: '不该出现' },
    { type: 'text', text: ' <system-reminder>x</system-reminder> 第二段 ' },
    { type: 'image', source: {} },
    { type: 'tool-call', name: 'bash' },
  ]
  assert.equal(extractTextBlocks(content), '第一段\n第二段')
  assert.equal(extractTextBlocks(undefined), '')
  assert.equal(extractTextBlocks([{ type: 'reasoning', text: 'x' }]), '')
})

test('clipHeadTail keeps both ends so the end-of-reply cue survives', () => {
  assert.equal(clipHeadTail('短文本', 10, 10), '短文本')
  const long = 'A'.repeat(40) + 'B'.repeat(40)
  const clipped = clipHeadTail(long, 10, 10)
  assert.equal(clipped, `${'A'.repeat(10)}\n…\n${'B'.repeat(10)}`)
  assert.equal(clipHeadTail(long, 0, 5), `…${'B'.repeat(5)}`)
  assert.equal(clipHeadTail(long, 5, 0), `${'A'.repeat(5)}…`)
})

test('extractTurnContext rejects sessions without a usable completed turn', () => {
  assert.deepEqual(extractTurnContext([], 6000), { eligible: false, turn: null, reason: 'empty-session' })
  assert.equal(extractTurnContext([userMessage('hi')], 6000).reason, 'no-turn')
  assert.equal(
    extractTurnContext([turnStart(1), userMessage('修一下'), assistantMessage('改好了')], 6000).reason,
    'turn-in-progress',
  )
  assert.equal(
    extractTurnContext([turnStart(1), userMessage('修一下'), assistantMessage('改好了'), turnEnd(1, 'cancelled')], 6000).reason,
    'cancelled',
  )
  assert.equal(
    extractTurnContext([turnStart(1), userMessage('修一下'), turnEnd(1)], 6000).reason,
    'no-final-assistant-text',
  )
  assert.equal(
    extractTurnContext([turnStart(1), assistantMessage('改好了'), turnEnd(1)], 6000).reason,
    'no-human-prompt',
  )
  const superseded = [turnStart(1), userMessage('修一下'), assistantMessage('改好了'), turnEnd(1), { type: 'step/start', data: {} }]
  assert.equal(extractTurnContext(superseded, 6000).reason, 'turn-superseded')
})

test('extractTurnContext only counts human-authored prompts', () => {
  const events = [turnStart(1), userMessage('系统注入', 'system'), assistantMessage('改好了'), turnEnd(1)]
  assert.equal(extractTurnContext(events, 6000).reason, 'no-human-prompt')
})

test('extractTurnContext builds a bounded summary without raw tool data', () => {
  const events = [
    turnStart(1),
    userMessage('把构建脚本补上'),
    {
      type: 'tool/call',
      data: { name: 'bash', arguments: JSON.stringify({ command: 'pnpm run test --filter secret' }) },
    },
    { type: 'tool/result', data: { message: { isError: true }, result: 'TOOL_OUTPUT_MUST_NOT_LEAK' } },
    assistantMessage('已补上构建脚本，建议再跑一遍测试。'),
    turnEnd(1),
  ]

  const extracted = extractTurnContext(events, 6000)
  assert.equal(extracted.eligible, true)
  assert.equal(extracted.turn, 1)
  assert.ok(extracted.promptInput.startsWith('Recent completed turn summary (JSON):\n'))

  const envelope = envelopeOf(extracted.promptInput)
  assert.equal(envelope.userPrompt, '把构建脚本补上')
  assert.match(envelope.assistantFinalReply, /已补上构建脚本/u)
  assert.deepEqual(envelope.toolsUsed, [{ tool: 'bash', count: 1 }])
  assert.equal(envelope.toolErrorsInTurn, 1)
  assert.deepEqual(envelope.toolFeatures, {
    ranTests: true,
    ranGitCommit: false,
    ranGitPush: false,
    editedFiles: false,
  })
  assert.equal(extracted.promptInput.includes('TOOL_OUTPUT_MUST_NOT_LEAK'), false)
  assert.equal(extracted.promptInput.includes('secret'), false)
})

test('extractTurnContext keeps only the two most recent human prompts', () => {
  const events = [
    turnStart(1),
    userMessage('第一条指令'),
    userMessage('第二条指令'),
    userMessage('第三条指令'),
    assistantMessage('都处理完了'),
    turnEnd(1),
  ]
  const envelope = envelopeOf(extractTurnContext(events, 6000).promptInput)
  assert.equal(envelope.userPrompt, '第三条指令')
  assert.equal(envelope.previousUserPrompt, '第二条指令')
})

test('extractTurnContext never exceeds the configured byte budget', () => {
  const events = [
    turnStart(1),
    userMessage('需求：'.repeat(500)),
    assistantMessage('回复：'.repeat(2000)),
    turnEnd(1),
  ]
  for (const budget of [6000, 1200, 400, 200]) {
    const extracted = extractTurnContext(events, budget)
    if (extracted.eligible) {
      assert.ok(
        Buffer.byteLength(extracted.promptInput, 'utf8') <= budget,
        `budget ${budget} exceeded: ${Buffer.byteLength(extracted.promptInput, 'utf8')}`,
      )
    } else {
      assert.equal(extracted.reason, 'context-budget-exceeded')
    }
  }
})

test('parseSuggestionOutput accepts plain, quoted, listed and emphasised suggestions', () => {
  assert.equal(parseSuggestionOutput('运行回归测试'), '运行回归测试')
  assert.equal(parseSuggestionOutput('"运行回归测试"'), '运行回归测试')
  assert.equal(parseSuggestionOutput('“运行回归测试”'), '运行回归测试')
  assert.equal(parseSuggestionOutput('「运行回归测试」'), '运行回归测试')
  assert.equal(parseSuggestionOutput('`运行回归测试`'), '运行回归测试')
  assert.equal(parseSuggestionOutput('**运行回归测试**'), '运行回归测试')
  assert.equal(parseSuggestionOutput('- 运行回归测试'), '运行回归测试')
  assert.equal(parseSuggestionOutput('2. 运行回归测试'), '运行回归测试')
  assert.equal(parseSuggestionOutput('\n\n  运行回归测试  \n第二行被忽略'), '运行回归测试')
  assert.equal(parseSuggestionOutput('Run the regression suite'), 'Run the regression suite')
})

test('parseSuggestionOutput rejects empty, sentinel and unsafe outputs', () => {
  for (const raw of ['', '   ', 'NONE', 'none', '无', '暂无', 'n/a', 'null']) {
    assert.equal(parseSuggestionOutput(raw), null, `expected null for ${JSON.stringify(raw)}`)
  }
  assert.equal(parseSuggestionOutput('/clear'), null)
  assert.equal(parseSuggestionOutput('x'), null)
  assert.equal(parseSuggestionOutput('长'.repeat(121)), null)
  assert.equal(parseSuggestionOutput('```js\n运行测试\n```'), null)
  assert.equal(parseSuggestionOutput('<b>运行测试</b>'), null)
  assert.equal(parseSuggestionOutput(undefined), null)
  assert.equal(parseSuggestionOutput(42), null)
})

test('parseSuggestionOutput refuses assistant-voice and waiting pseudo-prompts', () => {
  for (const raw of [
    'Would you like me to run the tests?',
    'Do you want me to commit?',
    'I can help with that',
    '需要我继续吗',
    '我可以帮你跑测试',
    '继续等待子代理完成',
    '等待后台任务结束',
    'wait for the background job',
  ]) {
    assert.equal(parseSuggestionOutput(raw), null, `expected null for ${JSON.stringify(raw)}`)
  }
})

test('parseSuggestionOutput refuses manual UI actions but keeps test-writing follow-ups', () => {
  for (const raw of [
    '请硬刷新页面',
    '刷新页面后确认效果',
    'Hard refresh the page',
    '切走再切回看看',
    '点击保存按钮',
    'Visually verify the banner',
  ]) {
    assert.equal(parseSuggestionOutput(raw), null, `expected null for ${JSON.stringify(raw)}`)
  }
  for (const raw of [
    '给切走再切回的场景补回归测试',
    'Write a Playwright test that can click the Save button',
  ]) {
    assert.equal(parseSuggestionOutput(raw), raw, `expected to keep ${JSON.stringify(raw)}`)
  }
})
