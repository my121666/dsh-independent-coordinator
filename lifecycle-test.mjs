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

const call = (f,name,args,coordinator='coordinator') => f.tools.get('independent_'+name).execute(args,{agent:{id:coordinator}}).then(JSON.parse)
const done = (f,t,status='completed') => {
 f.emit(t.sessionId,'turn/start',{turn:1},1)
 f.emit(t.sessionId,'user/message',{source:{rpcId:t.requestId}},2)
 f.emit(t.sessionId,'assistant/message',{turn:1,message:{content:[{type:'text',text:'RESULT'}]}},3)
 f.emit(t.sessionId,'turn/end',{turn:1,reason:{kind:status}},4)
}
const accepts = (f,t) => call(f,'review',{action:'accept',taskId:t.taskId,summary:'Verified output',checks:['node tests pass'],artifacts:['result.json']})
const memberPrompts = f => f.prompts.filter(p=>p.sessionId!=='coordinator')
try {
 const f=fixture()
 const a=await call(f,'task',{action:'create',member:'a',prompt:'upstream'})
 const b=await call(f,'plan',{member:'a',prompt:'downstream',dependsOn:[a.taskId],idempotencyKey:'b'})
 assert.equal(b.status,'waiting'); assert.equal(memberPrompts(f).length,1)
 assert.equal((await f.members()).members[0].waitingTasks.length,1)
 assert.equal((await call(f,'plan',{member:'a',prompt:'downstream',dependsOn:[a.taskId],idempotencyKey:'b'})).taskId,b.taskId)
 await assert.rejects(call(f,'plan',{member:'a',prompt:'changed',dependsOn:[a.taskId],idempotencyKey:'b'}),/different/)
 await assert.rejects(accepts(f,a),/completed/)
 done(f,a); await tick()
 assert.equal(memberPrompts(f).length,1)
 const wakes=f.prompts.filter(p=>p.sessionId==='coordinator'); assert.equal(wakes.length,1); assert.match(JSON.stringify(wakes[0]),/acceptance-required/)
 await call(f,'task',{action:'acknowledge',taskId:a.taskId}); assert.equal(memberPrompts(f).length,1)
 await call(f,'review',{action:'reject',taskId:a.taskId,summary:'fix needed',checks:[]}); assert.equal(memberPrompts(f).length,1)
 await assert.rejects(call(f,'review',{action:'accept',taskId:a.taskId,summary:'',checks:['pass']}),/requires/)
 await assert.rejects(call(f,'review',{action:'accept',taskId:a.taskId,summary:'ok',checks:[' ']}),/requires/)
 await accepts(f,a); assert.equal(memberPrompts(f).length,2)
 const bt=(await f.status({taskId:b.taskId}))[0]; assert.equal(bt.taskId,b.taskId); assert.equal(bt.status,'created')
 assert.match(memberPrompts(f).at(-1).content[0].text,/Verified output/); assert.match(memberPrompts(f).at(-1).content[0].text,/result.json/)
 const c=await call(f,'plan',{member:'a',prompt:'third',dependsOn:[b.taskId]})
 const d=await call(f,'plan',{member:'a',prompt:'fourth',dependsOn:[a.taskId]})
 assert.equal(c.status,'waiting'); assert.equal(d.status,'waiting')
 done(f,bt); await tick(); assert.equal(memberPrompts(f).length,3) // d ready, c awaits acceptance
 await accepts(f,bt); assert.equal(memberPrompts(f).length,3) // occupied by d
 const dt=(await f.status({taskId:d.taskId}))[0]; done(f,dt); await tick(); assert.equal(memberPrompts(f).length,4)
 const ct=(await f.status({taskId:c.taskId}))[0]; assert.equal(ct.status,'created')
 await accepts(f,a); assert.equal(memberPrompts(f).length,4)
 await assert.rejects(call(f,'plan',{member:'missing',prompt:'p',dependsOn:[]}),/bound/)
 await assert.rejects(call(f,'plan',{member:'a',prompt:'p',dependsOn:['unknown']}),/dependency/)
 const cross=fixture({tasks:[{taskId:'owned-upstream',coordinatorSessionId:'coordinator',status:'completed',review:{status:'accepted'}}],members:[{name:'foreign-member',sessionId:'f-member',coordinatorSessionId:'foreign'}]})
 await assert.rejects(call(cross,'plan',{member:'foreign-member',prompt:'p',dependsOn:['owned-upstream']},'foreign'),/dependency/)
 await assert.rejects(call(f,'review',{action:'accept',taskId:a.taskId,summary:'ok',checks:['ok']},'foreign'),/not found/)
 const multi=fixture()
 const root=await call(multi,'task',{action:'create',member:'serial',prompt:'root'})
 const child1=await call(multi,'plan',{member:'serial',prompt:'child one',dependsOn:[root.taskId]})
 const child2=await call(multi,'plan',{member:'serial',prompt:'child two',dependsOn:[root.taskId]})
 done(multi,root); await tick(); await accepts(multi,root)
 assert.equal(memberPrompts(multi).length,2)
 const runningChild=(await multi.status()).find(t=>[child1.taskId,child2.taskId].includes(t.taskId)&&t.status==='created')
 const waitingChild=[child1,child2].find(t=>t.taskId!==runningChild.taskId)
 assert.equal((await multi.status({taskId:waitingChild.taskId}))[0].status,'waiting')
 done(multi,runningChild); await tick(); assert.equal(memberPrompts(multi).length,3)
 multi.dispose()
 const retry=fixture({tasks:[],members:[]},{resolveError:true})
  const retryRoot=await call(retry,'task',{action:'create',member:'retry',prompt:'root'})
  const retryChild=await call(retry,'plan',{member:'retry',prompt:'child',dependsOn:[retryRoot.taskId]})
  done(retry,retryRoot); await tick(); await accepts(retry,retryRoot); await tick(); await tick()
  let childState=(await retry.status({taskId:retryChild.taskId}))[0]
  assert.equal(childState.status,'waiting'); assert.equal(childState.phase,'waiting'); assert.equal(childState.dispatchedAt,undefined)
  assert.equal(retry.resolves.length,1); assert.equal(memberPrompts(retry).length,1)
  retry.options.resolveError=false
  await accepts(retry,retryRoot)
  childState=(await retry.status({taskId:retryChild.taskId}))[0]
  assert.equal(childState.status,'created'); assert.equal(childState.phase,'prompt'); assert.ok(childState.dispatchedAt)
  assert.equal(memberPrompts(retry).length,2); retry.dispose()

  const committed=fixture({tasks:[],members:[]},{prompt:async (request,agents)=>{
    if(request.sessionId!=='coordinator') { agents.get(request.sessionId).inbox.nextTurn.push({id:'committed-input',source:{rpcId:request.requestId},content:[]}); throw Error('transport failed after commit') }
    return {accepted:true}
  }})
  await assert.rejects(call(committed,'task',{action:'create',member:'committed',prompt:'execute once'}),/failed/)
  const committedTask=committed.stored().tasks[0]
  assert.equal(committedTask.phase,'prompt'); assert.ok(committedTask.dispatchedAt); assert.equal(committedTask.admissionUnknown,undefined)
  assert.equal(memberPrompts(committed).length,1)
  const committedAgent=committed.agents.get(committedTask.sessionId)
  const resumed=fixture(committed.stored(),{agents:[[committedTask.sessionId,committedAgent]]})
  assert.equal((await resumed.status({taskId:committedTask.taskId}))[0].status,'created')
  await tick(); assert.equal(memberPrompts(resumed).length,0); assert.equal(memberPrompts(committed).length,1)
  resumed.dispose(); committed.dispose()
  console.log('PASS: setup resolve failure stays retryable; committed prompt transport failure is reconciled without resubmission')

  const persisted=f.stored(); f.dispose()
 const r=fixture(persisted,{agents:[[ct.sessionId,{status:'idle',inbox:{nextTurn:[{source:{rpcId:ct.requestId}}],nextStep:[]}}]]})
 await r.status(); await tick(); assert.equal(memberPrompts(r).length,0)
 const waiting={...c,taskId:'recover-wait',status:'waiting',dispatchedAt:undefined,dependsOn:[a.taskId],requestId:undefined}
 const recover=fixture({members:persisted.members,tasks:[persisted.tasks.find(t=>t.taskId===a.taskId),waiting]})
 await recover.status(); await tick(); assert.equal(memberPrompts(recover).length,1); assert.match(memberPrompts(recover)[0].content[0].text,/recover-wait/)
 const silent=fixture(); const st=await call(silent,'task',{action:'create',member:'test',prompt:'p',purpose:'test',notificationMode:'always'})
 await call(silent,'plan',{member:'test',prompt:'next',dependsOn:[st.taskId]}); done(silent,st); await tick()
 assert.equal(silent.prompts.filter(p=>p.sessionId==='coordinator').length,0)
 console.log('PASS: completion/ack/reject hold dependencies; acceptance releases original task with structured handoff; acceptance-required wake exactly once')
 console.log('PASS: idempotency, unknown/foreign isolation, same-member chains and multiple ready siblings serialize per member, restart without resend, waiting recovery, test silence')
} finally { for (const dir of roots) rmSync(dir,{recursive:true,force:true}) }
