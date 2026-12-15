const prefix='nb:draft:'
const encoder=new TextEncoder()
const pack=bytes=>Array.from(new Uint8Array(bytes))
async function vaultKey(pass,salt){
  const base=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function storeDraft(copy,key,salt){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(copy)))
  localStorage.setItem(prefix+copy.id,JSON.stringify({iv:pack(iv),salt:pack(salt),cipher:pack(cipher),time:Date.now()}))
}
function keepOffline(n,account){
  dialog('Keep offline',`<p>Save this version in encrypted browser storage. Open Offline drafts to edit and sync. Erase local copies separately. A lost passphrase cannot be recovered.</p>
    <form id="protect">${field('pass','Separate passphrase','','required minlength="12" type="password" autocomplete="new-password"')}${submit('Encrypt on device')}</form>`)
  form('protect',async data=>{
    if(localStorage.getItem(prefix+n.id)&&!confirm('Replace the existing local draft, including any unsynced changes?'))return
    const salt=crypto.getRandomValues(new Uint8Array(16))
    const {title,body,version,id}=n
    await storeDraft({account,title,body,version,id},await vaultKey(data.pass,salt),salt)
    modal.close()
    toast('Offline copy saved')
  })
}
if(document.getElementById('offline')){
  const get=id=>document.getElementById(id)
  const {copies,info,pass,draft,edit}=Object.fromEntries(['copies','info','pass','draft','edit'].map(id=>[id,get(id)]))
  let copy,key,salt
  for(const name of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    const row=JSON.parse(localStorage.getItem(name))
    copies.add(new Option(new Date(row.time).toLocaleString()+' · '+name.slice(-6),name))
  }
  if(!copies.length)info.textContent='Open an online note and choose Keep offline first.'
  window.onunhandledrejection=e=>info.textContent=e.reason.message
  window.onbeforeunload=e=>{if(copy&&draft.value!==copy.body){e.preventDefault();e.returnValue=true}}
  get('lock').onclick=()=>location.reload()
  get('erase').onclick=()=>{
    if(copies.value&&confirm('Erase this copy permanently?')){
      localStorage.removeItem(copies.value)
      copy=null
      location.reload()
    }
  }
  get('unlock').onclick=async()=>{
    if(!copies.value)return
    const row=JSON.parse(localStorage.getItem(copies.value))
    salt=new Uint8Array(row.salt)
    key=await vaultKey(pass.value,salt)
    pass.value=''
    try{
      const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(row.iv)},key,new Uint8Array(row.cipher))
      copy=JSON.parse(new TextDecoder().decode(decoded))
    }catch{return info.textContent='Unable to unlock this copy.'}
    copies.disabled=pass.disabled=get('unlock').disabled=true
    get('heading').textContent=copy.title
    draft.value=copy.body
    edit.hidden=false
    info.textContent='Editing local copy'
  }
  get('keep').onclick=async()=>{
    const next={...copy,body:draft.value}
    await storeDraft(next,key,salt)
    copy=next
    info.textContent='Saved locally'
  }
  get('sync').onclick=async()=>{
    await get('keep').onclick()
    const url='/api/v1/notes/'+copy.id
    const response=await fetch(url)
    if(!response.ok)return info.textContent='Sign in to the original account in another tab.'
    const remote=await response.json()
    if(remote.owner!==copy.account||remote.version!==copy.version||remote.status!=='active'){
      info.textContent='Conflict. Compare the online note and local text before merging manually.'
      return
    }
    const {title,tags,favorite,status,version}=remote
    const result=await fetch(url,{method:'PATCH',headers:{'Content-Type':'application/json','X-NoteBridge':'1'},
      body:JSON.stringify({title,tags,favorite,status,version,body:copy.body})})
    if(!result.ok)return info.textContent='Sync failed. Local copy retained.'
    copy.version=(await result.json()).version
    await storeDraft(copy,key,salt)
    info.textContent='Synced to your account'
  }
}
