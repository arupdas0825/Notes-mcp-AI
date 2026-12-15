// Only the explicit context-menu command supplies a selection. No DOM readers.
const origin = 'http://127.0.0.1:8000'
const sources = {
  'chatgpt.com': 'ChatGPT',
  'gemini.google.com': 'Gemini',
  'claude.ai': 'Claude'
}
chrome.runtime.onInstalled.addListener(() => {
  const pages = Object.keys(sources).map(host => 'https://' + host + '/*')
  chrome.contextMenus.create({id:'review', title:'Send selection to NoteBridge',
    contexts:['selection'], documentUrlPatterns:pages})
  chrome.contextMenus.create({id:'disable', title:'Stop all NoteBridge quick saves',
    contexts:['page','selection'], documentUrlPatterns:pages})
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'disable') {
    await chrome.storage.session.clear()
    return
  }
  if (info.menuItemId !== 'review' || !info.selectionText || info.frameId > 0) return
  const page = new URL(info.pageUrl)
  const provider = sources[page.hostname]
  if (page.protocol !== 'https:' || !provider || info.selectionText.length > 80000) return
  const target = await chrome.tabs.create({url:'about:blank'})
  const draft = {provider,text:info.selectionText,expires:Date.now()+120000}
  // Pin to a specific chat and tab. Generic provider landing pages never qualify.
  if (tab?.id && /^\/(c|chat|app)\/[\w-]+\/?$/.test(page.pathname)) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(page.href))
    const key = 'scope:'+tab.id
    const fingerprint = Array.from(new Uint8Array(bytes)).join('.')
    const scope = (await chrome.storage.session.get(key))[key]
    draft.scopeKey = key
    draft.fingerprint = fingerprint
    if (scope?.fingerprint === fingerprint && scope.expires > Date.now()) draft.quick = scope
  }
  await chrome.storage.session.set({[String(target.id)]:draft})
  await chrome.tabs.update(target.id,{url:origin+'/#review'})
})

chrome.tabs.onRemoved.addListener(async id => {
  for (const key of [String(id),'scope:'+id,'pending:'+id]) await chrome.storage.session.remove(key)
})
chrome.runtime.onMessage.addListener((message,sender,reply) => {
  if (!sender.tab || sender.frameId !== 0 || ![origin+'/#review',origin+'/'].includes(sender.url)) return
  const key = String(sender.tab.id)
  const pending = 'pending:'+key
  if (message === 'review') {
    chrome.storage.session.get(key).then(async result => {
      const draft = result[key]
      await chrome.storage.session.remove(key)
      if (!draft || draft.expires<=Date.now()) return reply(null)
      if (draft.scopeKey) {
        const {scopeKey,fingerprint,expires} = draft
        await chrome.storage.session.set({[pending]:{scopeKey,fingerprint,expires}})
      }
      reply(draft)
    })
    return true
  }
  if (message?.action === 'enable' || message?.action === 'verify') {
    chrome.storage.session.get(pending).then(async result => {
      const grant = result[pending]
      if (!grant || grant.expires<=Date.now()) return reply(false)
      const {scopeKey,fingerprint} = grant
      if (message.action === 'verify') {
        const current = (await chrome.storage.session.get(scopeKey))[scopeKey]
        return reply(current?.fingerprint===fingerprint && current?.account===message.account &&
          current?.space===message.space && current.expires>Date.now())
      }
      await chrome.storage.session.set({[scopeKey]:{fingerprint,space:message.space,
        account:message.account,expires:Date.now()+1800000}})
      reply(true)
    })
    return true
  }
})
