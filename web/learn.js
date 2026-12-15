// Isolate all third-party text in form values or escaped text nodes.
const engines=()=>home.engines.map(p=>[p,({OPENAI:'OpenAI',ANTHROPIC:'Claude',GEMINI:'Gemini'})[p]])
function selectedSpace(){
  return sid||current?.space||home.spaces[0]?.id
}
function consent(hash){
  const params=new URLSearchParams(hash.split('?')[1])
  const data={}
  for(const key of ['redirect_uri','response_type','scope','client_id','code_challenge','code_challenge_method','state','resource']){
    if(params.has(key))data[key]=params.get(key)
  }
  const scope=data.scope||'notes:read'
  if(!home.spaces.length)return toast('First create a workspace, then reconnect your client.')
  dialog('Authorize a client',`<p>Signed in as ${esc(home.profile.email)}</p>
    <p>Only continue if you initiated this request. Confirm the destination and access below.</p>
    <pre>${esc(data.redirect_uri)}</pre><p>${esc(scope)}</p>
    <p>${scope.includes('notes:read')?'Can read active notes and study progress. ':''}${scope.includes('notes:write')?'Can create and append notes.':''} Access expires in one hour.</p>
    <form id="authorize">${pick('space','Only share this workspace',spaces(),sid)}${submit('Allow access')} ${btn('close','Cancel')}</form>`)
  form('authorize',async fields=>{
    const result=await api('consent','POST',{...data,...fields})
    location.replace(result.redirect)
  })
}

async function study(id=selectedSpace(),tab='All'){
  if(!id)return spaceForm()
  const data=await api('study/'+id)
  const cards=data.cards.filter(k=>tab==='All'||k.category===tab)
  const due=cards.filter(k=>k.due<=data.today)
  const metrics=[[data.lessons,'Lessons'],[data.streak,'Day streak'],[data.due,'Due'],[data.reviewed,'Reviews']]
  dialog('Study desk',`${pick('desk','Workspace',spaces(),id)}
    <div class="metrics">${metrics.map(([n,t])=>`<div><b>${n}</b>${t}</div>`).join('')}</div>
    <p>${esc(data.next_step)}</p>
    ${data.reviewed?`<progress max="${data.reviewed}" value="${data.correct}"></progress> ${data.correct} of ${data.reviewed} reviews passed`:''}
    <div class="row">${['All','Vocabulary','Grammar','Flashcard'].map(t=>btn('deck',t,tab===t?'selected':'',t)).join('')}</div>
    <div class="row"><button id="revise" class="primary" ${due.length?'':'disabled'}>Review ${due.length} due</button>
    <button id="quiz" class="outline" ${cards.length?'':'disabled'}>Take quiz</button></div>
    <details open><summary>Add study card</summary>
    <form id="addCard">${pick('category','Type',[['Vocabulary','Vocabulary'],['Grammar','Grammar mistake'],['Flashcard','Flashcard']],tab)}
    ${field('front','Term, mistake or question','','required maxlength="500"')}
    ${field('back','Meaning, correction or answer','','required maxlength="2000"')}
    ${current?.space===id&&current.status==='active'?`<label><input type="checkbox" name="note" value="${current.id}" checked> Link to ${esc(current.title)}</label>`:''}
    ${submit('Add card')}</form></details>
    <h3>${cards.length} cards</h3>
    ${cards.map(k=>`<details><summary>${esc(k.front)} · ${k.due}</summary><p>${esc(k.back)}</p><small>${k.category} · ${k.misses} misses</small>
    ${k.note?btn('open','Source note','',k.note):''}${btn('removeCard','Remove','danger',k.id)}</details>`).join('')}
    <hr><h3>Recent lessons</h3>${data.recent.map(n=>btn('open',label(n)+esc(n.title),'outline',n.id)).join('')}`)
  const chooser=modal.querySelector('[name=desk]')
  chooser.onchange=()=>study(chooser.value)
  form('addCard',async card=>{
    await api('cards','POST',{...card,space:id})
    await study(id,card.category)
  })
  $('revise').onclick=()=>review(id,due)
  $('quiz').onclick=()=>review(id,cards,true)
}
function review(id,cards,quiz=false,index=0,score=0){
  const k=cards[index]
  if(!k)return dialog('Session complete',`<p>${score} of ${cards.length} correct.</p>${btn('study','Back to study desk','primary',id)}`)
  dialog(quiz?'Recall quiz':'Card review',`<small>${index+1} / ${cards.length} · ${k.category}</small>
    <h2>${esc(k.front)}</h2>
    <form id="answer">${quiz?field('guess','Your answer','','required'):''}${submit(quiz?'Check':'Reveal answer')}</form>
    <section hidden id="solution"><pre>${esc(k.back)}</pre><p id="verdict"></p><div class="row" id="grades"></div></section>`)
  form('answer',async values=>{
    $('answer').hidden=true
    $('solution').hidden=false
    const norm=s=>s.normalize('NFKC').trim().toLowerCase()
    const correct=quiz&&norm(values.guess)===norm(k.back)
    $('verdict').textContent=quiz?(correct?'Correct':'Different wording. Check the answer above.'):'How well did you remember?'
    for(const [grade,text] of quiz?[[correct?'good':'again','Next']]:[['again','Again'],['good','Good'],['easy','Easy']]){
      const b=document.createElement('button')
      b.className='outline'
      b.textContent=text
      b.onclick=async()=>{
        await api('cards/'+k.id+'/review','POST',{grade,version:k.version})
        review(id,cards,quiz,index+1,score+Number(grade!=='again'))
      }
      $('grades').append(b)
    }
  })
}
function semanticSearch(){
  if(!selectedSpace())return spaceForm()
  dialog('Ask your notes',`<p>Keyword search stays on this server. Semantic search sends your question and the titles and first 1,200 characters of your 50 latest active notes in the selected workspace to OpenAI for embeddings.</p>
    ${home.semantic?`<form id="ask">
      ${pick('space','Workspace',spaces(),selectedSpace())}
      ${pick('engine','Send the top five excerpts for an optional AI answer',[['none','Search only'],...engines()])}
      ${field('text','Question','','required maxlength="4000"')}
      ${submit('Send and search')}</form><section id="hits"></section>`:'<p>Set OPENAI_API_KEY and EMBEDDING_MODEL to turn this on.</p>'}`)
  if(home.semantic)form('ask',async data=>{
    const hits=$('hits')
    hits.textContent='Searching…'
    try{
      const response=await api('semantic','POST',data)
      hits.innerHTML=(response.answer?`<pre>AI draft · verify sources\n${esc(response.answer)}</pre>`:'')+
        (response.matches.map((r,i)=>btn('open',`[${i+1}] ${esc(r.title)}<span>${esc(r.snippet)}</span>`,'entry',r.id)).join('')||'No notes yet.')
    }catch(e){hits.textContent='Search failed';throw e}
  })
}

function printNote(n){
  const article=document.createElement('section')
  article.id='print'
  for(const [tag,content] of [['h1',n.title],['p',n.day+' · '+n.provider+' '+n.url],['pre',n.body]]){
    const part=document.createElement(tag)
    part.textContent=content
    article.append(part)
  }
  document.body.append(article)
  window.print()
  article.remove()
}

let stopMic=()=>{}
modal.addEventListener('close',()=>{stopMic();window.speechSynthesis?.cancel()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMic()})
function tutor(){
  if(!selectedSpace())return spaceForm()
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
  dialog('Practice studio',`<div class="row">${pick('room','Workspace',spaces(),selectedSpace())}
    ${pick('voice','Spoken language',[['de-DE','German'],['en-IN','English'],['bn-IN','Bengali'],['hi-IN','Hindi']])}</div>
    ${field('sessionTitle','Lesson title','Conversation practice','required maxlength="200"')}
    <label><input id="auto" type="checkbox"> Automatically save each submitted turn to this workspace as one lesson</label>
    ${home.engines.length?pick('finishEngine','On End · send transcript for a separate AI lesson (API charges apply)',[['','No automatic summary'],...engines()]):''}
    <p class="muted">Microphone starts only on your click. Your browser may send audio to its speech service. NoteBridge keeps no audio. Review speech before submitting.</p>
    <label>Session transcript<textarea id="conversation" rows="6" maxlength="80000"></textarea></label>
    <div class="row"><button id="resume">Load study context</button><button id="record" ${Recognition?'':'disabled'}>${Recognition?'Speak':'Type instead · speech unavailable'}</button>
    <button id="stop">Stop audio</button></div>
    <p id="speechState" role="status"></p><form id="turn">
    ${pick('engine','Tutor · sends your turn and recent transcript to the selected provider',[['','Transcript only'],...engines()])}
    <label>Review or type your words<textarea name="text" required maxlength="3500"></textarea></label>
    <label><input type="checkbox" id="speakReply"> Read replies aloud</label>
    ${submit('Submit turn')}</form>
    <hr><div class="row"><button id="saveSession" class="outline">Save lesson</button>
    <button id="transcript">Download text</button><button id="finish">End</button></div>
    <p id="sessionState" role="status">New session · unsaved</p>`)
  const room=modal.querySelector('[name=room]'), lang=modal.querySelector('[name=voice]')
  const title=modal.querySelector('[name=sessionTitle]'), body=$('conversation'), auto=$('auto')
  const draft=$('turn').elements.text,state=$('sessionState'), speech=$('speechState')
  const saveButton=$('saveSession'), end=$('finish'), send=$('turn').querySelector('button')
  let saved={}, last='', busy=false, mic
  const active=()=>body.isConnected&&modal.open
  const changedDraft=()=>body.value!==last||draft.value.trim()||title.value!==saved.title&&saved.id
  const guard=e=>{if(busy||saveButton.disabled||end.disabled){e.preventDefault();e.stopImmediatePropagation();return}
    if(changedDraft()&&!confirm('Discard unsaved practice text?')){e.preventDefault();e.stopImmediatePropagation()}}
  const close=modal.querySelector('[data-action=close]')
  close.addEventListener('click',guard)
  modal.addEventListener('cancel',guard)
  modal.addEventListener('close',()=>modal.removeEventListener('cancel',guard),{once:true})
  stopMic=()=>{if(mic){mic.onresult=null;mic.abort();mic=null}}
  $('stop').onclick=()=>{stopMic();window.speechSynthesis?.cancel();speech.textContent='Stopped'}
  $('record').onclick=()=>{
    stopMic()
    window.speechSynthesis?.cancel()
    mic=new Recognition()
    mic.lang=lang.value
    mic.onresult=e=>{draft.value+=e.results[0][0].transcript;speech.textContent='Check your words before submitting.'}
    mic.onerror=e=>speech.textContent='Speech stopped · '+e.error+'. Type or try again.'
    mic.onend=()=>{if(speech.textContent==='Listening…')speech.textContent='Stopped'}
    mic.start()
    speech.textContent='Listening…'
  }
  $('resume').onclick=async()=>{
    const id=room.value
    const report=await api('study/'+id)
    if(room.value!==id||!active())return
    room.disabled=true
    body.value+='\nStudy context · review before sending\n'+report.recent.map(n=>n.title+' · '+n.snippet).join('\n')+
      '\n'+report.focus.map(k=>k.prompt+' → '+k.answer).join('\n')+'\n'+report.next_step+'\n'
    state.textContent='Review the context before sharing with a tutor.'
  }
  const save=async()=>{
    if(!body.value.trim())throw Error('Submit or enter a transcript first')
    const snapshot={space:room.value,title:title.value,body:body.value,id:saved.id,version:saved.version}
    room.disabled=true
    saveButton.disabled=true
    state.textContent='Saving…'
    try{
      const result=await api('practice','POST',snapshot)
      saved={...result,title:snapshot.title}
      last=snapshot.body
      state.textContent=body.value===last?'Saved · revision '+saved.version:'New changes pending'
      await refresh()
    }catch(e){state.textContent='Save failed · keep or download this text';throw e}
    finally{saveButton.disabled=false}
  }
  saveButton.onclick=async()=>{if(!busy){send.disabled=true;try{await save()}finally{send.disabled=false}}}
  $('transcript').onclick=()=>download('practice.txt',body.value+'\n'+draft.value)
  end.onclick=async()=>{
    if(busy||saveButton.disabled)return
    if(draft.value.trim())return toast('Submit or clear the pending words first.')
    if(auto.checked&&body.value.trim()&&(body.value!==last||title.value!==saved.title))await save()
    const engine=modal.querySelector('[name=finishEngine]')?.value
    if(!engine)return close.click()
    if(!body.value.trim())return toast('Start a conversation first.')
    end.disabled=true
    try{
      const result=await api('ingestions','POST',{space:room.value,body:body.value,
        title:title.value.slice(0,180)+' · Lesson',provider:'Practice summary',
        template:'Language',ai:true,engine,retain:false})
      modal.close()
      await refresh()
      if(result.job)jobs()
      else await openNote(result.id)
    }finally{end.disabled=false}
  }
  body.oninput=()=>state.textContent='Unsaved edits'
  form('turn',async data=>{
    stopMic()
    busy=true
    room.disabled=true
    const context=body.value.slice(-12000)
    const text=data.text.trim()
    try{
      if(!text||body.value.length+text.length>73500)throw Error('Check text or start another session.')
      body.value+='\nLearner · '+text+'\n'
      draft.value=''
      state.textContent='Unsaved turn'
      if(auto.checked)await save()
      if(!data.engine||!active())return
      speech.textContent='Waiting for tutor…'
      const {reply}=await api('tutor','POST',{space:room.value,engine:data.engine,text:lang.value+' · '+text,context})
      if(!active())return
      body.value+=data.engine+' · '+reply+'\n'
      body.scrollTop=body.scrollHeight
      speech.textContent='Tutor replied'
      if(auto.checked)await save()
      if($('speakReply')?.checked&&window.speechSynthesis){
        const utterance=new SpeechSynthesisUtterance(reply)
        utterance.lang=lang.value
        speechSynthesis.speak(utterance)
      }
    }catch(e){speech.textContent='Turn interrupted. Your text remains available.';throw e}
    finally{busy=false}
  })
}
