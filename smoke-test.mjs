import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from './index.js'
const roots = []
const tick = () => new Promise(resolve => setImmediate(resolve))
function fixture(initial = { tasks: [], members: [] }, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'independent-team-')); roots.push(dir)
  const file = join(dir, 'tasks.json'); writeFileSync(file, JSON.stringify(initial))
  const tools = new Map(), commands = new Map(), listeners = new Map(), prompts = [], creates = [], resolves = [], logs = new Map(), effects = []
  const agent = id => ({ id, session: { id }, status: 'idle', model: { current: () => ({ provider: 'fixture', model: 'test' }), select() {} }, inbox: { nextTurn: [], nextStep: [] } })
  const agents = new Map([['coordinator', agent('coordinator')]])
  if (options.agents) for (const [id, value] of options.agents) agents.set(id, value)
  let n = 0
  const ctx = { commands: { register(command) { commands.set(command.name, command); return () => commands.delete(command.name) } }, tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name) } }, agents: { get: id => agents.get(id) }, workingDirectory: { get: () => 'CURRENT_CWD' }, effect: f => effects.push(f), on(name, cb) { listeners.set(name, cb); return () => listeners.delete(name) }, logger: console,
    sessionController: {
      async create(r) { creates.push(r); if (options.createError) throw Error('create failed'); const sessionId = `member-${++n}`; agents.set(sessionId, agent(sessionId)); return { sessionId } },
      async rename() { if (options.renameError) throw Error('rename failed') },
      async resolveAgent(id) { resolves.push(id); if (options.resolveError) return { error: { code: 'session/writer-held', message: 'held' } }; if (!agents.has(id)) agents.set(id, agent(id)); return { agent: agents.get(id) } },
      async events(r) { if (options.events) return options.events(r, emit); return { records: (logs.get(r.address.sessionId) ?? []).map(event => ({ type: 'event', event })), cursor: 100, hasMore: false } },
      async prompt(r) { prompts.push(r); if (options.prompt) return options.prompt(r, agents); return { accepted: true } },
    } }
  function emit(sessionId, type, data, seq) { const event = { type, data, seq }; const log = logs.get(sessionId) ?? []; log.push(event); logs.set(sessionId, log); listeners.get('session/event')?.({ id: sessionId }, event) }
  apply(ctx, { stateFile: file, cwd: 'CONFIG_CWD' })
  const exec = { agent: { id: 'coordinator' } }
  return { preStep: (...args) => listeners.get('agent/pre-step')(...args), ctx, agents, tools, commands, prompts, creates, resolves, logs, emit, exec, options, file,
    members: (args = {}) => tools.get('independent_members').execute(args, exec).then(JSON.parse),
    command: (rawInput = '', agent = exec.agent) => commands.get('independent-members').handler({ agent, rawInput }),
    dispatch: args => tools.get('independent_dispatch').execute({ notificationMode: 'always', ...args }, exec).then(JSON.parse),
    status: (args = {}) => tools.get('independent_status').execute(args, exec).then(JSON.parse),
    stored: () => JSON.parse(readFileSync(file)),
    dispose: () => { for (const f of effects) f()() },
  }
}
const base = (id = 't') => ({ taskId: id, coordinatorSessionId: 'coordinator', sessionId: 'old', marker: `independent-task:${id}`, requestId: `req-${id}`, status: 'created', notificationMode: 'always' })
const event = (type, data, seq) => ({ type, data, seq })
try {
  const f = fixture()
  for (const args of [{ member: '', prompt: 'x' }, { member: 'm', prompt: ' ' }, { member: 'm', prompt: 'x', cwd: '' }]) await assert.rejects(f.dispatch(args), /non-empty/)
  const task = await f.dispatch({ member: 'reader', prompt: 'Read only' })
  assert.equal(f.creates[0].cwd, 'CURRENT_CWD'); assert.equal(f.prompts.length, 1)
  await assert.rejects(f.dispatch({ member: 'm', prompt: 'x', sessionId: task.sessionId }), /outstanding/)
  const emit = (type, data, seq) => f.emit(task.sessionId, type, data, seq)
  emit('turn/start', { turn: 7 }, 1)
  emit('user/message', { id: 'input', content: [{ type: 'text', text: task.marker }] }, 2)
  emit('assistant/message', { turn: 7, message: { content: [{ type: 'text', text: 'RESULT_OK' }] } }, 3)
  emit('turn/end', { turn: 6, reason: { kind: 'completed' } }, 4)
  assert.equal(f.prompts.length, 1)
  emit('turn/end', { turn: 7, reason: { kind: 'completed' } }, 5); await tick()
  const row = (await f.status())[0]
  assert.equal(row.status, 'completed'); assert.equal(row.result, 'RESULT_OK'); assert.equal(row.notified, true); assert.equal(row.notificationStatus, 'delivered')
  await f.dispatch({ member: 'reader', sessionId: task.sessionId, prompt: 'again' })
  assert.equal(f.creates.length, 1)
  const second = await f.dispatch({ member: 'second', prompt: 'read', cwd: 'EXPLICIT' })
  assert.notEqual(second.sessionId, task.sessionId); assert.equal(f.creates[1].cwd, 'EXPLICIT')
  assert.equal((await f.status({ taskId: task.taskId })).length, 1)
  assert.equal((await f.status({ offset: 1, limit: 1 })).length, 1)
  await assert.rejects(f.status({ limit: 0 }), /positive/)
  await assert.rejects(f.dispatch({ member: 'x', prompt: 'x', sessionId: 'foreign' }), /belong/)
  // A claimed task can end before user/message is committed.
  const g = fixture(); const blocked = await g.dispatch({ member: 'm', prompt: 'p' })
  g.emit(blocked.sessionId, 'agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [{ id: 'blocked', content: [{ type: 'text', text: blocked.marker }] }] }, 1)
  g.emit(blocked.sessionId, 'turn/start', { turn: 1 }, 2)
  g.emit(blocked.sessionId, 'agent/inbox/spliced', { target: 'next-turn', start: 0, removedCount: 1, inserted: [] }, 3)
  g.emit(blocked.sessionId, 'turn/end', { turn: 1, reason: { kind: 'blocked' } }, 4)
  assert.equal((await g.status())[0].status, 'blocked')
  // Creation/setup failures retain inspectable receipts.
  for (const kind of ['createError', 'renameError']) {
    const h = fixture(undefined, { [kind]: true })
    await assert.rejects(h.dispatch({ member: 'm', prompt: 'p' }), /Independent task .* failed/)
    assert.equal((await h.status())[0].status, 'dispatch-failed')
  }
  // Concurrent continuation admits one task, even across the asynchronous resume.
  const c = fixture({ tasks: [], members: [{ sessionId: 'old', coordinatorSessionId: 'coordinator' }] })
  const results = await Promise.allSettled([c.dispatch({ sessionId: 'old', member: 'm', prompt: 'one' }), c.dispatch({ sessionId: 'old', member: 'm', prompt: 'two' })])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  // Unknown historical work cannot be continued over actual running/pending work.
  c.agents.get('old').status = 'running'
  c.emit('old', 'user/message', { content: [{ type: 'text', text: c.stored().tasks[0].marker }] }, 1)
  // Committed completion is reconstructed without re-sending the member prompt.
  const old = base()
  const r = fixture({ tasks: [old], members: [{ sessionId: 'old', coordinatorSessionId: 'coordinator' }] }, { events: async () => ({ cursor: 4, hasMore: false, records: [event('turn/start', { turn: 2 }, 1), event('user/message', { id: 'a', source: { rpcId: old.requestId } }, 2), event('assistant/message', { turn: 2, message: { content: [{ type: 'text', text: 'RECOVERED' }] } }, 3), event('turn/end', { turn: 2, reason: { kind: 'completed' } }, 4)].map(event => ({ type: 'event', event })) }) })
  assert.equal((await r.status())[0].result, 'RECOVERED'); assert.ok(r.prompts.every(p => p.sessionId === 'coordinator'))
  // Snapshot race: a committed end after the snapshot is buffered and replayed.
  const race = fixture({ tasks: [base()], members: [] }, { events: async (_r, emit) => {
    emit('old', 'turn/end', { turn: 3, reason: { kind: 'error' } }, 3)
    return { cursor: 2, hasMore: false, records: [event('turn/start', { turn: 3 }, 1), event('user/message', { source: { rpcId: 'req-t' } }, 2)].map(event => ({ type: 'event', event })) }
  } })
  assert.equal((await race.status())[0].status, 'error')
  // Accepted but queued old input is preserved, not re-submitted or canceled.
  const q = fixture({ tasks: [base()], members: [] }, { agents: [['old', { status: 'idle', inbox: { nextTurn: [{ id: 'q', source: { rpcId: 'req-t' } }], nextStep: [] } }]] })
  assert.equal((await q.status())[0].status, 'created'); assert.equal(q.agents.get('old').inbox.nextTurn.length, 1); assert.equal(q.prompts.length, 0)
  const missing = fixture({ tasks: [{ ...base(), sessionId: undefined }], members: [] })
  assert.equal((await missing.status())[0].status, 'unknown')
  const unknown = fixture({ tasks: [base()], members: [{ sessionId: 'old', coordinatorSessionId: 'coordinator' }] }, { resolveError: true })
  assert.equal((await unknown.status())[0].status, 'unknown')
  unknown.options.resolveError = false
  unknown.agents.set('old', { status: 'running', inbox: { nextTurn: [], nextStep: [] } })
  await assert.rejects(unknown.dispatch({ sessionId: 'old', member: 'm', prompt: 'p' }), /outstanding/)
  // Prompt failure after an inbox commit must retain busy accounting.
  const admitted = fixture(undefined, { prompt: async (r, agents) => { if (r.sessionId !== 'coordinator') { agents.get(r.sessionId).inbox.nextTurn.push({ id: 'pending', source: { rpcId: r.requestId } }); throw Error('transport failed') } return { accepted: true } } })
  await assert.rejects(admitted.dispatch({ member: 'm', prompt: 'p' }), /transport failed/)
  assert.equal((await admitted.status())[0].status, 'created')
  // Notification failure retries with a stable requestId.
  const retry = fixture(undefined, { prompt: async r => { if (r.sessionId === 'coordinator') throw Error('offline'); return { accepted: true } } })
  const rt = await retry.dispatch({ member: 'm', prompt: 'p' })
  retry.emit(rt.sessionId, 'turn/start', { turn: 1 }, 1); retry.emit(rt.sessionId, 'user/message', { source: { rpcId: rt.requestId } }, 2); retry.emit(rt.sessionId, 'turn/end', { turn: 1, reason: { kind: 'completed' } }, 3)
  await tick(); assert.equal(retry.stored().tasks[0].notificationStatus, 'failed')
  const notificationId = retry.prompts.at(-1).requestId
  retry.options.prompt = async () => ({ accepted: true }); await retry.status()
  assert.equal(retry.prompts.at(-1).requestId, notificationId); assert.equal(retry.stored().tasks[0].notified, true)
  retry.dispose(); assert.equal(retry.tools.size, 0); assert.equal(retry.ctx.agents.get('coordinator').status, 'idle')
  // Persisted inbox cancellation is terminal even without a user/message or turn.
  const cancelTask = await g.dispatch({ member: 'cancel', prompt: 'p' })
  g.emit(cancelTask.sessionId, 'agent/inbox/spliced', { target: 'next-turn', start: 0, inserted: [{ id: 'cancel', source: { rpcId: cancelTask.requestId } }] }, 1)
  g.emit(cancelTask.sessionId, 'agent/inbox/spliced', { target: 'next-turn', start: 0, removedCount: 1, inserted: [], outcome: 'canceled' }, 2)
  assert.equal((await g.status({ taskId: cancelTask.taskId }))[0].status, 'interrupted')
  // Backward paging fixes its inclusive cut and folds the pages chronologically.
  let pages = 0
  const paged = fixture({ tasks: [base()], members: [] }, { events: async request => {
    pages++
    if (request.beforeSeq === undefined) return { cursor: 4, hasMore: true, records: [{ type: 'event', event: event('turn/end', { turn: 9, reason: { kind: 'completed' } }, 4) }] }
    assert.equal(request.beforeSeq, 4); assert.equal(request.throughSeq, 4)
    return { cursor: 3, hasMore: false, records: [event('turn/start', { turn: 9 }, 1), event('user/message', { source: { rpcId: 'req-t' } }, 2)].map(event => ({ type: 'event', event })) }
  } })
  assert.equal((await paged.status())[0].status, 'completed'); assert.equal(pages, 2)
  // Foreign coordinators cannot inspect or continue another coordinator member.
  const foreign = { agent: { id: 'foreign' } }
  assert.deepEqual(JSON.parse(await f.tools.get('independent_status').execute({}, foreign)), [])
  await assert.rejects(f.tools.get('independent_dispatch').execute({ sessionId: task.sessionId, member: 'm', prompt: 'p' }, foreign), /belong/)
  // Tool and human command share a directory view, with stable creation metadata.
  const directory = await f.members({ sessionId: task.sessionId })
  const member = directory.members[0]
  assert.equal(directory.coordinatorSessionId, 'coordinator')
  assert.equal(member.name, 'reader'); assert.equal(member.createdAt, task.createdAt)
  assert.deepEqual(f.stored().members[0], { sessionId: task.sessionId, coordinatorSessionId: 'coordinator', name: 'reader', createdAt: task.createdAt })
  assert.equal(member.agentStatus, 'idle'); assert.equal(member.queuedInputs, 0)
  assert.equal(member.currentTask.status, 'created'); assert.equal(member.lastTask.taskId, member.currentTask.taskId)
  assert.deepEqual(Object.keys(member.lastTask).sort(), ['taskId', 'member', 'prompt', 'status', 'createdAt', 'purpose', 'notificationMode'].sort())
  assert.deepEqual(JSON.parse((await f.command(`  ${task.sessionId}  `)).text), directory)
  assert.deepEqual(JSON.parse((await f.command()).text), await f.members())
  assert.deepEqual(JSON.parse(await f.tools.get('independent_members').execute({}, foreign)), { coordinatorSessionId: 'foreign', members: [] })
  assert.deepEqual(JSON.parse(await f.tools.get('independent_members').execute({ sessionId: task.sessionId }, foreign)).members, [])
  assert.deepEqual(JSON.parse((await f.command(task.sessionId, foreign.agent)).text).members, [])
  assert.deepEqual((await f.members({ sessionId: 'missing' })).members, [])
  await assert.rejects(f.members({ sessionId: ' ' }), /non-empty/)
  assert.equal((await f.command('', {})).kind, 'error')
  // Migration sorts receipts by creation time, persists metadata, and ignores task-only ownership.
  const receipt = (taskId, sessionId, member, createdAt) => ({ taskId, sessionId, member, createdAt, coordinatorSessionId: 'coordinator', status: 'completed', notified: true, result: 'LARGE_RESULT', error: 'INTERNAL_ERROR' })
  const legacy = fixture({ members: [{ sessionId: 'legacy', coordinatorSessionId: 'coordinator' }, { sessionId: 'empty', coordinatorSessionId: 'coordinator' }], tasks: [
    receipt('newer', 'legacy', 'renamed', '2026-12-02T00:00:00Z'),
    receipt('earliest', 'legacy', 'original', '2026-12-01T00:00:00Z'),
    receipt('unowned', 'task-only', 'impostor', '2026-12-01T00:00:00Z'),
    { ...receipt('foreign', 'legacy', 'foreign-name', '2026-11-01T00:00:00Z'), coordinatorSessionId: 'foreign' },
  ] })
  const migrated = await legacy.members()
  assert.equal(migrated.members.length, 2)
  assert.deepEqual(migrated.members[0], {
    sessionId: 'legacy', coordinatorSessionId: 'coordinator', name: 'original', createdAt: '2026-12-01T00:00:00Z', agentStatus: 'not-loaded', queuedInputs: null, currentTask: null,
    lastTask: { taskId: 'newer', member: 'renamed', status: 'completed', createdAt: '2026-12-02T00:00:00Z', result: 'LARGE_RESULT', error: 'INTERNAL_ERROR' },
  })
  assert.equal(migrated.members[1].name, 'empty'); assert.equal(migrated.members[1].lastTask, null)
  assert.equal(legacy.stored().members[0].name, 'original')
  assert.equal(legacy.stored().members[0].createdAt, '2026-12-01T00:00:00Z')
  assert.deepEqual((await legacy.members({ sessionId: 'task-only' })).members, [])
  await assert.rejects(legacy.dispatch({ sessionId: 'task-only', member: 'x', prompt: 'x' }), /belong/)
  await legacy.command(); assert.deepEqual(legacy.resolves, []); assert.equal(legacy.creates.length, 0); assert.equal(legacy.prompts.length, 0)
  const persisted = legacy.stored(); legacy.dispose()
  const reload = fixture(persisted)
  assert.equal((await reload.members()).members[0].name, 'original')
  const renamedTask = await reload.dispatch({ sessionId: 'legacy', member: 'another-name', prompt: 'new task' })
  assert.equal((await reload.members()).members[0].name, 'original')
  reload.agents.get('legacy').status = 'running'
  reload.agents.get('legacy').inbox.nextTurn.push({}, {})
  reload.agents.get('legacy').inbox.nextStep.push({})
  const live = (await reload.members()).members[0]
  assert.equal(live.agentStatus, 'running'); assert.equal(live.queuedInputs, 3); assert.equal(live.currentTask.taskId, renamedTask.taskId)
  reload.emit('legacy', 'turn/start', { turn: 1 }, 1)
  reload.emit('legacy', 'user/message', { source: { rpcId: renamedTask.requestId } }, 2)
  reload.emit('legacy', 'turn/end', { turn: 1, reason: { kind: 'completed' } }, 3)
  await tick()
  const finished = (await reload.members()).members[0]
  assert.equal(finished.currentTask, null); assert.equal(finished.agentStatus, 'running'); assert.equal(finished.lastTask.status, 'completed')
  reload.agents.set('legacy', { status: 'idle' })
  assert.equal((await reload.members()).members[0].queuedInputs, null)
  const heldCommand = reload.commands.get('independent-members')
  const heldTool = reload.tools.get('independent_members')
  reload.dispose(); assert.equal(reload.commands.size, 0); assert.equal(reload.tools.size, 0)
  await assert.rejects(heldTool.execute({}, reload.exec), /disposed/)
  assert.equal((await heldCommand.handler({ agent: reload.exec.agent, rawInput: '' })).kind, 'error')
  // v0.4 fixed binding, explicit lifecycle and stable request identity.
  const v = fixture()
  const op = args => v.tools.get('independent_task').execute({ notificationMode: 'always', ...args }, v.exec).then(JSON.parse)
  const request = { action: 'create', member: 'window-01', prompt: 'first', idempotencyKey: 'create-1' }
  const vt = await op(request)
  assert.equal((await op(request)).taskId, vt.taskId)
  assert.equal(v.creates.length, 1); assert.equal(v.prompts.length, 1)
  await assert.rejects(op({ ...request, prompt: 'changed' }), /different arguments/)
  await assert.rejects(op({ action: 'create', member: 'window-01', prompt: 'duplicate' }), /already bound/)
  await assert.rejects(op({ action: 'acknowledge', taskId: vt.taskId }), /outstanding/)
  await assert.rejects(op({ action: 'continue', member: 'missing', prompt: 'p' }), /not found/)
  v.emit(vt.sessionId, 'turn/start', { turn: 1 }, 1)
  v.emit(vt.sessionId, 'user/message', { source: { rpcId: vt.requestId } }, 2)
  v.emit(vt.sessionId, 'turn/end', { turn: 1, reason: { kind: 'completed' } }, 3)
  await tick()
  const acknowledged = await op({ action: 'acknowledge', taskId: vt.taskId })
  assert.equal((await op({ action: 'acknowledge', taskId: vt.taskId })).acknowledgedAt, acknowledged.acknowledgedAt)
  const continued = await v.dispatch({ member: 'window-01', prompt: 'second', idempotencyKey: 'second' })
  assert.equal(continued.sessionId, vt.sessionId); assert.equal(v.creates.length, 1)
  assert.equal((await v.dispatch({ member: 'window-01', prompt: 'second', idempotencyKey: 'second' })).taskId, continued.taskId)
  await assert.rejects(op({ action: 'create', member: 'other', sessionId: vt.sessionId, prompt: 'p' }), /does not accept/)
  const names = fixture()
  const same = await Promise.allSettled([names.dispatch({ member: 'same', prompt: '1' }), names.dispatch({ member: 'same', prompt: '2' })])
  assert.equal(same.filter(x => x.status === 'fulfilled').length, 1); assert.equal(names.creates.length, 1)
  const duplicate = fixture({ tasks: [], members: [{name:'same',sessionId:'a',coordinatorSessionId:'coordinator'}, {name:'same',sessionId:'b',coordinatorSessionId:'coordinator'}] })
  await assert.rejects(duplicate.dispatch({member:'same',prompt:'p'}), /Ambiguous/)
  const ackFail = fixture(undefined, { prompt: async r => { if (r.sessionId === 'coordinator') throw Error('offline'); return {} } })
  const aft = await ackFail.dispatch({member:'m',prompt:'p'})
  ackFail.emit(aft.sessionId, 'turn/start', {turn:1}, 1); ackFail.emit(aft.sessionId, 'user/message', {source:{rpcId:aft.requestId}},2); ackFail.emit(aft.sessionId,'turn/end',{turn:1,reason:{kind:'completed'}},3)
  await tick()
  await ackFail.tools.get('independent_task').execute({action:'acknowledge',taskId:aft.taskId},ackFail.exec)
  const count = ackFail.prompts.length; await ackFail.status(); assert.equal(ackFail.prompts.length,count)
  const restart = fixture(ackFail.stored()); await restart.status(); assert.equal(restart.prompts.length,0)

  // v0.4.1 silent tests, errors-only default and trusted consume-time filtering.
  const nt = fixture()
  const run = args => nt.tools.get('independent_task').execute(args, nt.exec).then(JSON.parse)
  const complete = (task, status = 'completed') => {
    nt.emit(task.sessionId, 'turn/start', { turn: 1 }, 1)
    nt.emit(task.sessionId, 'user/message', { source: {rpcId: task.requestId} }, 2)
    nt.emit(task.sessionId, 'turn/end', { turn: 1, reason: {kind: status} }, 3)
  }
  const silent = await run({action:'create',member:'test',prompt:'PRIVATE_PROMPT',purpose:'test',notificationMode:'always'})
  complete(silent, 'error'); await tick()
  assert.equal(nt.prompts.filter(p => p.sessionId === 'coordinator').length, 0)
  assert.equal((await nt.status({taskId:silent.taskId}))[0].notificationStatus, 'suppressed')
  const normal = await run({action:'create',member:'normal',prompt:'PRIVATE_PROMPT'})
  complete(normal); await tick()
  assert.equal(nt.prompts.filter(p => p.sessionId === 'coordinator').length, 0)
  const fault = await run({action:'create',member:'fault',prompt:'PRIVATE_PROMPT'})
  complete(fault, 'error'); await tick()
  const notification = nt.prompts.at(-1)
  assert.equal(notification.sessionId, 'coordinator')
  assert.ok(!JSON.stringify(notification.content).includes('PRIVATE_PROMPT'))
  const msg = {id:'event-message',source:{rpcId:notification.requestId},content:notification.content}
  const decision = {kind:'enter',messages:[msg],startsRequestSeries:true}
  const invoke = (messages, agentId='coordinator') => nt.preStep({agent:{id:agentId}}, async()=>({...decision,messages}))
  const first = await invoke([msg,msg]); assert.equal(first.messages.length,1); assert.equal(first.startsRequestSeries,true)
  // Pre-step retries before durable admission must retain the notification.
  assert.equal((await invoke([msg])).messages.length,1)
  nt.emit('coordinator','user/message',msg,10)
  assert.equal((await invoke([msg])).kind, 'reject')
  assert.equal((await invoke([msg,{source:{kind:'runtime-context'},content:[]}])).kind, 'reject')
  const user = {id:'human',source:{rpcId:'human-request'},content:notification.content}
  assert.deepEqual((await invoke([msg,user])).messages,[user])
  assert.deepEqual((await invoke([msg],'other')).messages,[msg])
  const acked = await run({action:'create',member:'acked',prompt:'p',notificationMode:'always'})
  complete(acked); await tick()
  const oldNotification = nt.prompts.at(-1)
  await run({action:'acknowledge',taskId:acked.taskId})
  assert.equal((await invoke([{source:{rpcId:oldNotification.requestId},content:oldNotification.content}])).kind,'reject')
  const restarted = fixture(nt.stored())
  assert.equal((await restarted.preStep({agent:{id:'coordinator'}},async()=>decision)).kind,'reject')
  await assert.rejects(run({action:'create',member:'bad',prompt:'p',purpose:'unknown'}), /purpose/)
  const sig = await run({action:'create',member:'sig',prompt:'p',purpose:'test',idempotencyKey:'sig'})
  await assert.rejects(run({action:'create',member:'sig',prompt:'p',purpose:'task',idempotencyKey:'sig'}), /different arguments/)
  console.log('PASS: v0.4.1 silent tests, errors-only default, compact events, RPC source matching, late/duplicate filtering, mixed human input, persisted consumption')
  console.log('PASS: v0.4 binding, name locks, idempotency, explicit create/continue, persistent acknowledgment, no retry after acknowledgment')
  console.log('PASS: original core smoke; member metadata migration/persistence; stable names; ownership isolation; shared command/tool; unloaded directory without wake; independent live/busy status; queued counts; short receipts; disposal')
} finally { for (const dir of roots) rmSync(dir, { recursive: true, force: true }) }
