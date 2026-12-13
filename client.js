window.__ModuleLoader__.load({
  id: '@local/dsh-independent-coordinator',
  factory(require) {
    const React = require('react'), h = React.createElement;
    return {
      inject: ['slots', 'remote', 'remote.commands', 'uiWorkspace', 'locale'],
      apply(ctx) {
        const copy = {
          zh: { title: '独立成员', refresh: '刷新任务', loading: '读取中…', empty: '当前总控还没有独立成员', open: '打开会话', back: '返回总控', task: '最近任务', current: '当前任务', idle: '空闲', running: '运行中', unknown: '未加载', error: '读取失败', snapshot: '任务快照', hint: '运行变化时自动更新任务快照，也可手动刷新。上游验收通过后放行下游；确认回执单独记录。', count: '成员数', taskId: '任务编号', prompt: '任务内容', result: '最新结果', taskError: '任务错误', acknowledged: '回执已确认', pending: '待验收', waiting: '等待依赖 / 席位', accepted: '验收通过', rejected: '验收未通过', executing: '执行中', completed: '执行完成', interrupted: '执行中断', blocked: '执行阻塞', failed: '执行失败', uncertain: '执行状态待核对', dependencies: '依赖任务', handoff: '交接摘要', checks: '验证记录', artifacts: '产物', recovering: '恢复核对中', noTask: '暂无任务回执' },
          en: { title: 'Independent members', refresh: 'Refresh tasks', loading: 'Loading…', empty: 'No independent members for this coordinator', open: 'Open session', back: 'Back to coordinator', task: 'Latest task', current: 'Current task', idle: 'Idle', running: 'Running', unknown: 'Not loaded', error: 'Read failed', snapshot: 'Task snapshot', hint: 'Task snapshots refresh on running-state changes or manually. Accepted upstream work releases dependents; receipt acknowledgement is separate.', count: 'Members', taskId: 'Task ID', prompt: 'Prompt', result: 'Latest result', taskError: 'Task error', acknowledged: 'Receipt acknowledged', pending: 'Awaiting review', waiting: 'Waiting for dependencies / seat', accepted: 'Accepted', rejected: 'Review rejected', executing: 'Executing', completed: 'Execution completed', interrupted: 'Interrupted', blocked: 'Blocked', failed: 'Execution failed', uncertain: 'Execution needs reconciliation', dependencies: 'Dependencies', handoff: 'Handoff summary', checks: 'Checks', artifacts: 'Artifacts', recovering: 'Reconciling recovery', noTask: 'No task receipt yet' },
        };
        ctx.effect(() => ctx.locale.register('independent-team', copy));
        const t = ctx.locale.bind('independent-team');
        const owners = new Map();
        try { for (const [id, owner] of JSON.parse(sessionStorage.getItem('independent-team-owners') ?? '[]')) owners.set(id, owner); } catch {}
        function Panel(props) {
          React.useSyncExternalStore(cb => ctx.locale.subscribe(cb), () => ctx.locale.getSnapshot());
          const statuses = props.useSessionStatus(value => value);
          const [expanded, setExpanded] = React.useState(false);
          const [data, setData] = React.useState(null), [error, setError] = React.useState(''), [loading, setLoading] = React.useState(false), [stamp, setStamp] = React.useState('');
          const owner = React.useRef(props.sessionId), generation = React.useRef(0);
          const contentId = React.useId();
          React.useEffect(() => { generation.current++; setData(null); setError(''); setStamp(''); setLoading(false); owner.current = owners.get(props.sessionId) ?? props.sessionId; return () => { generation.current++; }; }, [props.sessionId]);
          async function refresh() {
            const seq = ++generation.current; setLoading(true); setError('');
            try {
              const response = await ctx.remote.commands.execute(owner.current, '/independent-members', []);
              if (seq !== generation.current) return;
              if (!response.ok) throw Error(`${response.error.code}: ${response.error.message}`);
              if (!response.value) throw Error('Command not registered');
              const result = response.value.result;
              if (result.kind !== 'success') throw Error(result.text);
              const value = JSON.parse(result.text);
              for (const m of value.members) owners.set(m.sessionId, value.coordinatorSessionId);
              try { sessionStorage.setItem('independent-team-owners', JSON.stringify([...owners])); } catch {}
              setData(value); setStamp(new Date().toLocaleTimeString());
            } catch (e) { if (seq === generation.current) setError(String(e)); }
            finally { if (seq === generation.current) setLoading(false); }
          }
          React.useEffect(() => { if (expanded) void refresh(); else { generation.current++; setLoading(false); } return () => { generation.current++; }; }, [expanded, props.sessionId]);
          const runningKey = data?.members.map(m => `${m.sessionId}:${statuses.get(m.sessionId)?.running ?? m.agentStatus}`).join('|') ?? '';
          React.useEffect(() => {
            if (!expanded || !runningKey) return;
            const timer = setTimeout(() => void refresh(), 300);
            return () => clearTimeout(timer);
          }, [expanded, runningKey]);
          function taskView(task, label) {
            const review = task.review?.status;
            const fields = [[t('taskId'), task.taskId], [t('prompt'), task.prompt], [t('dependencies'), task.dependsOn?.join(', ')], [t('result'), task.result], [t('handoff'), task.handoff?.summary], [t('checks'), task.handoff?.checks?.join('; ')], [t('artifacts'), task.handoff?.artifacts?.join(', ')], [t('taskError'), task.error], [t('acknowledged'), task.acknowledgedAt]].filter(([, value]) => value); 
            const execution = task.recovering ? t('recovering') : task.status === 'waiting' ? t('waiting') : ['created', 'running'].includes(task.status) ? t('executing') : task.status === 'completed' ? t('completed') : task.status === 'interrupted' ? t('interrupted') : task.status === 'blocked' ? t('blocked') : ['error', 'dispatch-failed'].includes(task.status) ? t('failed') : task.status === 'unknown' ? t('uncertain') : task.status ?? t('unknown');
            const phase = `${execution}${review === 'accepted' ? ` · ${t('accepted')}` : review === 'rejected' ? ` · ${t('rejected')}` : task.status === 'completed' ? ` · ${t('pending')}` : ''}`;
            return h('details', { key: task.taskId, className: 'it-task' },
              h('summary', null, `${label}: ${phase} · ${task.taskId?.slice(0, 8) ?? '—'}`),
              h('dl', null, ...fields.flatMap(([key, value]) => [h('dt', {key: key+'-label'}, key), h('dd', {key}, value)])));
          }
          const button = (label, action, disabled = false) => h('button', { type: 'button', onClick: action, disabled }, label);
          function open(id) { try { ctx.uiWorkspace.openSession(id); } catch (e) { setError(String(e)); } }
          return h('section', { className: 'independent-team', 'aria-label': t('title') },
            h('style', null, `.independent-team{font-size:13px;color:var(--dsw-alias-label-primary);padding:6px 0}.independent-team button{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 8px;cursor:pointer}.independent-team button:disabled{opacity:.5;cursor:default}.independent-team button:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:2px}.independent-team .it-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.independent-team .it-list{max-height:260px;overflow:auto;margin-top:8px}.independent-team article{border-top:1px solid var(--dsw-alias-border-l2);padding:8px 2px;display:grid;gap:5px}.independent-team code{overflow-wrap:anywhere;font-size:11px}.independent-team .it-muted{color:var(--dsw-alias-label-secondary)}.independent-team .it-task{white-space:pre-wrap;overflow-wrap:anywhere;padding:4px 0}.independent-team dt{font-weight:600;margin-top:6px}.independent-team dd{margin:2px 0 0}.independent-team summary:focus-visible{outline:2px solid currentColor}.independent-team summary{cursor:pointer;line-height:1.6}`),
            h('div', { className: 'it-head' }, h('button', { type: 'button', 'aria-expanded': expanded, 'aria-controls': expanded ? contentId : undefined, onClick: () => setExpanded(!expanded) }, `${expanded ? '▾' : '▸'} ${t('title')}${data ? ` · ${data.members.length}` : ''}`), expanded && button(loading ? t('loading') : t('refresh'), refresh, loading), owners.has(props.sessionId) && button(t('back'), () => open(owners.get(props.sessionId)))),
            expanded && h('div', { id: contentId },
              h('p', { className: 'it-muted' }, t('hint')), h('span', { role: 'status', 'aria-live': 'polite', className: 'it-muted' }, loading ? t('loading') : stamp && `${t('snapshot')}: ${stamp}`),
              error && h('p', { role: 'alert' }, `${t('error')}: ${error}`),
              h('div', { className: 'it-list', 'aria-busy': loading }, data && data.members.length === 0 && h('p', null, t('empty')),
                data?.members.slice().sort((a, b) => {
                   const rank = name => { const match = /^window-(0[1-6])$/.exec(name ?? ''); return match ? Number(match[1]) : 99; };
                   return rank(a.name) - rank(b.name) || String(a.name).localeCompare(String(b.name));
                 }).map(m => {
                  const live = statuses.get(m.sessionId), task = m.currentTask ?? m.lastTask;
                  const state = live?.running === true ? t('running') : live?.running === false ? t('idle') : m.agentStatus === 'idle' ? t('idle') : m.agentStatus === 'not-loaded' ? t('unknown') : m.agentStatus;
                  return h('article', { key: m.sessionId }, h('div', { className: 'it-head' }, h('strong', null, m.name), h('span', null, state), button(t('open'), () => open(m.sessionId))), h('code', null, m.sessionId), task && taskView(task, t(m.currentTask ? 'current' : 'task')), ...(m.waitingTasks ?? []).filter(w => w.taskId !== task?.taskId).map(w => taskView(w, t('task'))));
                })),
              null));
        }
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'independent-team-members', order: 10 }, Panel));
      },
    };
  },
});
