import vm from 'node:vm'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// Render the shipped panel factory with Host/React seams; this is not a browser check.
let module, Panel, effects=[], cursor=0, state=[], words, calls=[]
const React={createElement:(tag,props,...children)=>({tag,props,children}),useSyncExternalStore:()=>{},useState:init=>{const i=cursor++; if(!(i in state)) state[i]=init;return [state[i],v=>state[i]=v]},useRef:v=>({current:v}),useId:()=> 'panel-content',useEffect:fn=>effects.push(fn)}
const ctx={locale:{register:(_,v)=>words=v.zh,bind:()=>key=>words[key],subscribe:()=>{},getSnapshot:()=> 'zh'},effect:fn=>fn(),remote:{commands:{execute:async(...args)=>{calls.push(args);return {ok:true,value:{result:{kind:'success',text:JSON.stringify({coordinatorSessionId:'owner',members:[]})}}}}}},uiWorkspace:{openSession:()=>{}},slots:{inject:(_,fn)=>fn(),register:(_,component)=>Panel=component}}
vm.runInNewContext(readFileSync(new URL('./client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:{load:value=>module=value}},sessionStorage:{getItem:()=>null,setItem:()=>{}},Map,setTimeout,clearTimeout,Date,Error,JSON})
module.factory(()=>React).apply(ctx)
const props={sessionId:'owner',useSessionStatus:()=>new Map()}
const render=()=>{cursor=0;effects=[];return Panel(props)}
let tree=render(); assert.equal(tree.tag,'section');assert.equal(tree.props['aria-label'],'独立成员')
const toggle=tree.children[1].children[0];assert.equal(toggle.props['aria-controls'],undefined);toggle.props.onClick();tree=render()
assert.equal(tree.children[2].props.id,'panel-content')
const task={taskId:'test-task',status:'completed',review:{status:'accepted'},handoff:{summary:'交接内容',checks:['PASS'],artifacts:['artifact.md']},dependsOn:['upstream'],result:'结果'}
state[1]={members:[{sessionId:'member',name:'window-01',agentStatus:'idle',lastTask:task,waitingTasks:[{taskId:'waiting-task',status:'waiting',dependsOn:['test-task']}]}]}
tree=render();const text=JSON.stringify(tree)
for(const value of ['执行完成 · 验收通过','交接内容','PASS','artifact.md','等待依赖 / 席位','upstream']) assert(text.includes(value),value)
assert(!text.includes('✓'))
console.log('PASS panel factory: collapsed/expanded aria linkage, completed/review distinction, waiting/handoff fields; not browser validation')
