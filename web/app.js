const $ = id=>document.getElementById(id)
const root=$('root'), modal=$('modal')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const brand=`<div class="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#175d49"/><path d="M8 29V11Q14 10 19 15V31Q14 27 8 29" fill="#fbf8df"/><path d="M22 31V15Q26 10 32 11V29Q27 27 22 31" fill="#a9dbb0"/></svg>NoteBridge <small>AI</small></div>`
const btn=(action,text,cls='',id='')=>`<button type="button" data-action="${action}" data-id="${esc(id)}" class="${cls}">${text}</button>`
const field=(name,label,value='',attrs='')=>`<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`
const pick=(name,label,items,current)=>`<label>${label}<select name="${name}">${items.map(([v,t])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`
const submit=text=>`<button class="primary">${text}</button>`
const templates=['General','Language','Technical'].map(x=>[x,x])
let home,sid='',view='All notes',current,rows=[],dirty=false,saving,timer,poll,notification,seq=0
const space=id=>home.spaces.find(s=>s.id===id)
const spaces=()=>home.spaces.map(s=>[s.id,s.name])
const label=n=>n?.lesson?'Day '+n.lesson+' · ':''
document.documentElement.classList.toggle('dark',localStorage.theme==='dark')

function toast(text){
  clearTimeout(notification)
  const box=modal.open?$('notice'):$('toast')
  box.hidden=false
  box.textContent=text
  notification=setTimeout(()=>box.hidden=true,5500)
}
window.addEventListener('unhandledrejection',e=>toast(e.reason.message))
window.onbeforeunload=e=>{if(dirty||saving){e.preventDefault();e.returnValue=true}}
async function api(path,method='GET',data){
  const res=await fetch('/api/v1/'+path,{method,headers:{'Content-Type':'application/json','X-NoteBridge':'1'},body:JSON.stringify(data)})
  const payload=await res.json().catch(()=>({}))
  if(!res.ok){
    const msg=payload.detail
    const err=new Error(Array.isArray(msg)?msg[0].loc.at(-1)+' · '+msg[0].msg:msg||'Server unavailable')
    err.status=res.status
    throw err
  }
  return payload
}
function form(id,fn){
  $(id).onsubmit=async e=>{
    e.preventDefault()
    const b=e.target.querySelector('button:not([type])')
    b.disabled=true
    try{await fn(Object.fromEntries(new FormData(e.target)))}
    finally{b.disabled=false}
  }
}
function dialog(title,content){
  modal.innerHTML=`<div class="row between"><h2>${title}</h2>${btn('close','Close')}</div><p id="notice" class="danger" role="alert" hidden></p>${content}`
  if(!modal.open)modal.showModal()
}
function landing(signup=true){
  root.innerHTML=`<header class="row between">${brand}${btn('theme','◐ Theme','outline')}</header>
  <div class="landing"><section class="hero"><span class="kicker">Your personal learning journal</span>
  <h1>Keep the lesson.<br><em>Skip the scroll.</em></h1>
  <p>Turn a long AI conversation into notes you can find again. Build your German journal, follow a coding project or pick up yesterday’s ideas.</p></section>
  <form class="card" id="auth"><h2>${signup?'Create your account':'Welcome back'}</h2>
  <p class="muted">${signup?'Start with a private workspace.':'Sign in to your journal.'}</p>
  ${signup?field('invite','Invitation code · if required','','type="password" autocomplete="off"'):''}
  ${field('email','Email','','type="email" autocomplete="email" required')}
  ${field('password','Password · 10 or more characters','',`type="password" minlength="10" required autocomplete="${signup?'new':'current'}-password"`)}
  ${submit(signup?'Get started →':'Sign in')}${btn('switch',signup?'Already registered? Sign in':'Create an account','',signup?'login':'signup')}</form></div>
  <section class="strip"><div><b>01 &nbsp; Bring your own text</b><p>Paste from Gemini, Claude or ChatGPT. No background access to chats or calls.</p></div>
  <div><b>02 &nbsp; Organize by day</b><p>Keep the original wording or request an AI draft when configured. Revise it anytime.</p></div>
  <div><b>03 &nbsp; Control what you share</b><p>Export Markdown or JSON. Grant a compatible MCP client access to one workspace at a time.</p></div></section>`
  form('auth',async data=>{
    await api('auth','POST',{...data,signup,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})
    await start()
  })
}
async function start(){
  home=await api('home')
  root.innerHTML=`<div class="shell" id="shell"><aside id="side"></aside>
    <section class="list"><div class="row between">${btn('menu','☰ Menu','mobile outline')}${btn('new','＋ New note','mobile primary')}</div>
    <div id="heading"></div><input id="query" type="search" placeholder="Search notes and tags" aria-label="Search">
    <details><summary>Filters and sort</summary><div class="row">
    <input id="provider" placeholder="Source provider" aria-label="Source provider"><input type="date" id="date" aria-label="Date">
    <select id="sort" aria-label="Sort"><option>Newest day</option><option>Oldest day</option><option>Recently edited</option></select>
    ${btn('reset','Clear')}</div></details><div id="entries"></div></section>
    <article id="detail"></article></div>`
  let debounce
  $('query').oninput=()=>{clearTimeout(debounce);debounce=setTimeout(list,250)}
  for(const id of ['provider','date','sort'])$(id).oninput=render
  sidebar()
  await list()
  const hash=location.hash
  empty()
  if(hash.startsWith('#authorize?'))return consent(hash)
  if(/^#[a-f0-9]{32}$/.test(hash))await openNote(hash.slice(1))
}
function sidebar(){
  $('side').innerHTML=`${brand}${btn('menu','Close menu','mobile')}${btn('new','＋ New note / Import','primary')}
    ${['All notes','Favorites','Archive','Trash'].map(x=>btn('view',x,!sid&&view===x?'selected':'',x)).join('')}
    <span class="kicker">Workspaces</span>
    ${home.spaces.map(s=>btn('space',`<small>${s.total}</small>${esc(s.name)}`,sid===s.id?'selected':'',s.id)).join('')}
    ${btn('add','＋ Workspace')}
    <span class="kicker">Learning</span>
    ${btn('study','Study desk')}${btn('tutor','Practice studio')}${btn('ask','Ask your notes')}
    <a class="local" href="/offline.html">Offline drafts</a>
    <div class="foot">${btn('jobs','AI jobs · '+home.jobs.filter(j=>j.state!=='completed').length)}
    ${btn('connect','MCP access · '+home.grants.length)}${btn('settings','Settings & data')}
    ${btn('theme','◐ Theme')}${btn('logout','Sign out')}</div>`
  $('heading').innerHTML=`<div class="row between"><h2>${esc(space(sid)?.name||view)}</h2>${sid?btn('rename','Edit workspace'):''}</div>`
  clearTimeout(poll)
  if(home.jobs.some(j=>['queued','processing'].includes(j.state)))poll=setTimeout(async()=>{
    await refresh()
    if($('jobList')&&modal.open)jobs()
  },4500)
}
async function refresh(){
  home=await api('home')
  sidebar()
  await list()
}
async function list(){
  const ticket=++seq
  const status=({Trash:'trash',Archive:'archive'})[view]||'active'
  const result=await api('search?'+new URLSearchParams({q:$('query').value,status,...(sid?{sid}:{})}))
  if(ticket!==seq)return
  rows=result.filter(n=>view!=='Favorites'||n.favorite)
  render()
}
function render(){
  const shown=rows.filter(n=>n.provider.toLowerCase().includes($('provider').value.toLowerCase())&&(!$('date').value||n.day===$('date').value))
  if($('sort').selectedIndex===1)shown.reverse()
  if($('sort').selectedIndex===2)shown.sort((a,b)=>b.updated.localeCompare(a.updated))
  $('entries').innerHTML=`<small>${shown.length} notes</small>`+shown.map(n=>btn('open',`<small>${label(n)}${n.day} · ${esc(n.provider)}</small><b>${n.favorite?'★ ':''}${esc(n.title)}</b><span>${esc(n.snippet)}</span>`,'entry '+(current?.id===n.id?'selected':''),n.id)).join('')+
    (shown.length?'':`<p>No notes here yet.</p>${btn('new',home.spaces.length?'Add a note':'Create workspace','outline')}`)
}
function empty(){
  current=null
  $('shell').classList.remove('open')
  history.replaceState(null,'','/')
  $('detail').innerHTML=`<div class="empty">${brand}<h2>${home.spaces.length?'Pick a note to read':'Start your first workspace'}</h2>
    <p class="muted">${home.spaces.length?'Select a title or bring in a conversation.':'Choose Language to number lessons automatically, or keep general and technical notes.'}</p>
    ${btn('new',home.spaces.length?'New note / Import':'Create workspace','primary')}</div>`
}
function reset(){
  for(const id of ['query','date','provider'])$(id).value=''
  $('sort').selectedIndex=0
}
function spaceForm(s){
  dialog(s?'Edit workspace':'New workspace',`<form id="spaceForm">
    ${field('name','Name',s?.name,'required maxlength="80" placeholder="German Learning"')}
    ${pick('template','Default template',templates,s?.template||'Language')}
    ${pick('policy','Lesson numbering',[['session','One day per session'],['calendar','Group by calendar date']],s?.policy)}
    <p class="muted">Backdating or changing this rule renumbers lessons in chronological order.</p>${submit('Save workspace')}</form>`)
  form('spaceForm',async data=>{
    const result=await api(s?'workspaces/'+s.id:'workspaces',s?'PATCH':'POST',data)
    sid=s?.id||result.id
    view='All notes'
    modal.close()
    reset()
    empty()
    await refresh()
  })
}
function compose(){
  if(!home.spaces.length)return spaceForm()
  const chosen=space(sid)||home.spaces[0]
  dialog('New note',`<form id="compose">
    <div class="row">${pick('space','Workspace',spaces(),chosen.id)}${pick('template','Template',templates,chosen.template)}</div>
    ${field('title','Title','','required maxlength="200"')}
    <div class="row">${field('provider','Source','Manual','required list="sources" maxlength="60"')}<datalist id="sources"><option>Gemini</option><option>ChatGPT</option><option>Claude</option></datalist>
    ${field('day','Date · defaults to today','','type="date"')}</div>
    <details><summary>Tags and source link</summary>${field('tags','Tags')}${field('url','Original URL','','type="url"')}</details>
    <label>Import .txt or .md to preview<input type="file" id="file" accept=".txt,.md"></label>
    <label>Markdown or transcript · review before saving<textarea rows="7" name="body" required maxlength="80000"></textarea></label>
    <p class="muted">Plain save keeps this text as the editable note.</p>
    ${home.ai?`<label><input type="checkbox" name="ai"> Generate with selected model · sends your text and language. API fees may apply. Failed jobs keep input until discarded.</label>
    ${pick('engine','AI processor',engines())}
    ${pick('depth','AI detail',[['brief','Brief'],['detailed','Detailed']])}
    <label><input type="checkbox" name="retain" ${home.profile.retain?'checked':''}> Keep a separate transcript after AI processing</label>`:'<p class="muted">AI generation is off. Configure a server key and model to enable it.</p>'}
    ${submit('Save note')}</form>`)
  const fields=$('compose').elements
  fields.space.onchange=()=>fields.template.value=space(fields.space.value).template
  $('file').onchange=async e=>{
    const file=e.target.files[0]
    if(!file)return
    if(!/\.(md|txt)$/i.test(file.name)||file.size>320000)return toast('Use .txt or .md up to 320 KB')
    const text=await file.text()
    if(text.length>80000||text.includes('\0'))return toast('Use plain text up to 80,000 characters')
    if(fields.body.value&&!confirm('Replace the current draft?'))return
    fields.body.value=text
    fields.title.value ||= file.name.replace(/\.\w+$/,'')
  }
  form('compose',async data=>{
    data.day ||= null
    data.url ||= null
    data.ai=!!data.ai
    data.retain=data.ai&&!!data.retain
    const result=await api('ingestions','POST',data)
    sid=data.space
    view='All notes'
    modal.close()
    empty()
    reset()
    await refresh()
    if(result.job)return jobs()
    await openNote(result.id)
    toast(result.duplicate?'Already saved · '+result.status:'Note saved')
  })
}
let opening=0
async function openNote(id){
  const ticket=++opening
  const n=await api('notes/'+id)
  if(ticket!==opening)return
  if(current?.id===id&&(dirty||saving))return
  await flush()
  if(ticket!==opening||dirty||saving)return
  current=n
  history.replaceState(null,'','#'+id)
  $('shell').classList.add('open')
  $('detail').innerHTML=`<div class="row between">${btn('back','← Notes','mobile')}
    <span class="kicker">${esc(space(n.space)?.name)} · ${n.template}</span><small id="state" role="status">Saved</small></div>
    <input id="title" class="noteTitle" value="${esc(n.title)}" aria-label="Title" maxlength="200">
    <div class="row"><span class="pill">${label(rows.find(x=>x.id===id))}${n.day}</span><small>${esc(n.provider)} · ${n.status} ${n.model?'· AI draft '+esc(n.model):''}</small>
    ${n.url?`<a rel="noreferrer" target="_blank" href="${esc(n.url)}">Source ↗</a>`:''}</div>
    <hr><input aria-label="Tags" id="tags" placeholder="Add tags" value="${esc(n.tags)}" maxlength="300">
    <textarea class="body" id="body" maxlength="80000" aria-label="Markdown editor">${esc(n.body)}</textarea>
    <div class="row">${btn('save','Save','outline') }${btn('favorite',n.favorite?'★ Favorite':'☆ Favorite')}
    ${btn('md','Export .md') }${btn('print','Print / PDF')}${btn('docx','DOCX')}${btn('offline','Keep offline')}${btn('history','History')}
    ${n.source?btn('source','Transcript'):''}
    ${n.status==='active'?btn('archive','Archive'):btn('active','Restore')}
    ${n.status==='trash'?btn('purge','Delete forever','danger'):btn('trash','Trash','danger')}</div>`
  $('body').value=n.body
  for(const id of ['body','title','tags'])$(id).oninput=changed
  render()
}
function changed(){
  dirty=true
  $('state').textContent='Unsaved'
  clearTimeout(timer)
  timer=setTimeout(flush,850)
}
async function flush(){
  clearTimeout(timer)
  if(saving)await saving
  if(!dirty)return
  const n=current
  const patch={title:$('title').value,body:$('body').value,tags:$('tags').value,version:n.version,status:n.status,favorite:!!n.favorite}
  dirty=false
  $('state').textContent='Saving…'
  saving=api('notes/'+n.id,'PATCH',patch).then(result=>{
    Object.assign(n,patch,result)
    $('state').textContent=dirty?'Unsaved':'Saved'
    list()
  }).catch(e=>{
    dirty=true
    $('state').textContent='Save failed · retry'
    throw e
  }).finally(()=>saving=null)
  await saving
  if(dirty)await flush()
}
function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function settings(){
  const p=home.profile
  dialog('Settings & data',`<p>${esc(p.email)}</p><form id="prefs">
    ${field('timezone','Time zone',p.timezone,'required') }${field('language','AI output language',p.language,'required')}
    <label><input type="checkbox" name="retain" ${p.retain?'checked':''}> Keep original AI transcripts by default for future imports</label>
    ${submit('Update settings')}</form><hr>${btn('export','Export all data · JSON','outline')}
    <details><summary class="danger">Delete account</summary><form id="remove">
    ${field('password','Confirm with password','','type="password" required autocomplete="current-password"') }${submit('Permanently delete everything')}</form></details>`)
  form('prefs',async data=>{
    await api('settings','PATCH',{...data,retain:!!data.retain})
    modal.close()
    await refresh()
    toast('Settings updated')
  })
  form('remove',async data=>{
    if(!confirm('Erase all notes, revisions, sessions and grants?'))return
    await api('account/delete','POST',data)
    location.replace('/')
  })
}
function integrations(){
  if(!home.spaces.length)return spaceForm()
  dialog('MCP access',`<p>For OAuth clients, register an approved callback on the server and connect to the URL below. For manual bearer clients, issue a token here. Use the URL below and send the token in the Authorization header. No automatic chat access.</p>
    <pre>${esc(location.origin)}/mcp/</pre>
    <form id="grant">${pick('space','Workspace',spaces(),sid)}
    ${pick('scope','Access',[['read','Read active notes'],['write','Create and append'],['both','Read and write']])}
    ${submit('Issue 24-hour token')}</form><hr>
    <h3>Issued tokens · client connections unverified</h3>
    ${home.grants.map(g=>`<p>${esc(space(g.space)?.name)} · ${g.scope} · expires ${new Date(g.expires*1000).toLocaleString()} ${btn('revoke','Revoke','danger',g.id)}</p>`).join('')||'No active tokens'}`)
  form('grant',async data=>{
    const result=await api('integrations','POST',data)
    dialog('Token issued',`<p>Copy once into your client’s private configuration. Never paste it in a chat.</p><pre>${esc(result.token)}</pre>${btn('connect','Manage tokens')}`)
    await refresh()
  })
}
function jobs(){
  dialog('AI jobs',`<div id="jobList">${home.jobs.map(j=>`<p>${esc(space(j.space)?.name)} · ${j.created.slice(0,10)} · ${j.state}
    ${j.note?btn('open','Open note','outline',j.note):''}
    ${j.state==='failed'?`Check AI configuration or quota. Input is available in JSON export. ${j.attempts<3?btn('retry','Retry','outline',j.id):''}${btn('discard','Discard input','danger',j.id)}`:''}</p>`).join('')||'No AI imports yet.'}</div>`)
}
document.addEventListener('click',async event=>{
  const el=event.target.closest('[data-action]')
  if(!el)return
  const {action:a,id}=el.dataset
  if(a==='switch')return landing(id==='signup')
  if(a==='close')return modal.close()
  if(a==='theme'){
    localStorage.theme=document.documentElement.classList.toggle('dark')?'dark':'light'
    return
  }
  if(a==='menu')return $('shell').classList.toggle('menu')
  $('shell').classList.remove('menu')
  if(a==='md')return download('note.md','# '+$('title').value+'\n\n'+current.day+' · '+current.provider+' '+current.url+'\n\n'+$('body').value)
  await flush()
  ++opening
  const n=current
  switch(a){
    case 'study':return study(id||selectedSpace())
    case 'deck':return study(modal.querySelector('[name=desk]').value,id)
    case 'removeCard':{
      const desk=modal.querySelector('[name=desk]').value
      if(!confirm('Remove this card and its reviews?'))return
      await api('cards/'+id,'DELETE')
      return study(desk)
    }
    case 'print':return printNote(n)
    case 'docx':location.href='/api/v1/notes/'+n.id+'/docx';return
    case 'offline':return keepOffline(n,home.account)
    case 'ask':return semanticSearch()
    case 'tutor':return tutor()
    case 'open': modal.close();return openNote(id)
    case 'back': empty();return render()
    case 'save': return toast('Saved')
    case 'reset':reset();return list()
    case 'view':case 'space':
      sid=a==='space'?id:''
      view=sid?'All notes':id
      empty();reset();sidebar();return list()
    case 'new':return compose()
    case 'add':return spaceForm()
    case 'rename':return spaceForm(space(sid))
    case 'settings':return settings()
    case 'connect':await refresh();return integrations()
    case 'jobs':await refresh();return jobs()
    case 'logout':await api('session','DELETE');return location.replace('/')
    case 'export':return download('notebridge.json',JSON.stringify(await api('export'),null,2))
    case 'revoke':await api('integrations/'+id,'DELETE');await refresh();return integrations()
    case 'discard':case 'retry':
      if(a==='discard'&&!confirm('Delete failed input?'))return
      await api('jobs/'+id+(a==='retry'?'/retry':''),a==='retry'?'POST':'DELETE')
      await refresh();return jobs()
    case 'history':{
      const note=await api('notes/'+n.id)
      return dialog('Previous revisions',note.history.map(h=>`<details><summary>v${h.version} · ${esc(h.title)} · ${new Date(h.updated).toLocaleString()}</summary><pre>${esc(h.body)}</pre></details>`).join('')||'No previous revisions.')
    }
    case 'source':return dialog('Original transcript',`<pre>${esc(n.source)}</pre>${btn('forget','Delete original','danger')}`)
    case 'forget':
      if(!confirm('Remove the separate transcript? The note and revisions will remain.'))return
      await api('notes/'+n.id+'/source','DELETE')
      modal.close();return openNote(n.id)
    case 'purge':
      if(!confirm('Delete this note and all its revisions forever?'))return
      await api('notes/'+n.id,'DELETE')
      empty();return refresh()
    case 'favorite':case 'trash':case 'archive':case 'active':
      if(a==='favorite')n.favorite=!n.favorite
      else n.status=a
      changed()
      await flush()
      await refresh()
      if(a==='favorite')return openNote(n.id)
      empty()
  }
})
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>toast('Offline mode unavailable'))
start().catch(e=>{
  if(!navigator.onLine)return location.replace('/offline.html')
  landing()
  if(e.status!==401)toast(e.message)
})

// Refresh remote changes when returning from another device or tab.
// Never replace an editor with unsaved text or while a modal is active.
let refreshing=false
async function syncJournal(){
  if(refreshing||!home||!$('shell')||!navigator.onLine||document.hidden||dirty||saving||modal.open)return
  refreshing=true
  const selected=current
  try{
    await refresh()
    const remote=rows.find(r=>r.id===selected?.id)
    if(selected&&selected===current&&remote&&remote.version!==selected.version&&!dirty&&!saving&&!modal.open){
      if(document.activeElement?.closest('#detail')){
        $('state').textContent='New version · reopen before editing'
      }else{
        await openNote(selected.id)
      }
    }
  }finally{refreshing=false}
}
window.addEventListener('focus',syncJournal)
window.addEventListener('online',syncJournal)
