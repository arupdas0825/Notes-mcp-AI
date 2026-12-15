if (location.href === 'http://127.0.0.1:8000/#review') {
  chrome.runtime.sendMessage('review').then(async draft => {
    if (!draft) return
    const getHome = async () => {
      const res = await fetch('/api/v1/home')
      return res.ok ? res.json() : null
    }
    const {quick,provider,text} = draft
    if (quick) {
      const home = await getHome()
      const ws = home?.spaces.find(s=>s.id===quick.space)
      if (ws && home.account===quick.account && await chrome.runtime.sendMessage({...quick,action:'verify'})) {
        const response = await fetch('/api/v1/ingestions',{
          method:'POST',headers:{'X-NoteBridge':'1','Content-Type':'application/json'},
          body:JSON.stringify({space:ws.id,title:text.trim().slice(0,80)||provider,body:text,provider})
        })
        if (response.ok) {
          const result=await response.json()
          alert((result.duplicate?'Already saved in ':'Saved in ')+ws.name+' · '+result.status)
          location.replace('/#'+result.id)
          location.reload()
          return
        }
        alert('Quick save failed. Review your selection and retry.')
      }
    }
    if (!confirm('Review selected '+provider+' text in NoteBridge? Check the account and workspace before saving.')) return
    const timer=setInterval(async()=>{
      const button=document.querySelector('#side [data-action="new"]')
      if (Date.now()>draft.expires) {
        clearInterval(timer)
        alert('Selection expired. Select the passage again.')
      } else if (button && !document.querySelector('dialog[open]')) {
        clearInterval(timer)
        button.click()
        await new Promise(resolve=>setTimeout(resolve,150))
        const form=document.getElementById('compose')
        if (!form) return alert('Create a workspace and select the passage again.')
        form.elements.provider.value=provider
        form.elements.body.value=text
        form.elements.title.focus()
        if (!draft.scopeKey) return
        const enable=document.createElement('button')
        enable.type='button'
        enable.textContent='Enable quick save for future selections in this chat · 30 min'
        enable.onclick=async()=>{
          const home=await getHome()
          const ws=home?.spaces.find(s=>s.id===form.elements.space.value)
          if (!ws || !confirm('Automatically save future selections you send from this tab and chat to '+ws.name+' as plain notes for 30 minutes? Right-click on the chat and choose Stop all NoteBridge quick saves to revoke.')) return
          const ok=await chrome.runtime.sendMessage({action:'enable',account:home.account,space:ws.id})
          enable.textContent=ok?'Quick save enabled for '+ws.name:'Expired. Select again.'
          enable.disabled=true
        }
        form.append(enable)
      }
    },300)
  }).catch(()=>alert('Import interrupted. Check your local server and try again.'))
}
