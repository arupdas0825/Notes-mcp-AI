const origin = 'http://127.0.0.1:8000'
const sources = {
  'chatgpt.com': 'ChatGPT',
  'gemini.google.com': 'Gemini',
  'claude.ai': 'Claude'
}
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'review',
    title: 'Review selection in NoteBridge',
    contexts: ['selection'],
    documentUrlPatterns: Object.keys(sources).map(host => 'https://' + host + '/*')
  })
})

chrome.contextMenus.onClicked.addListener(async info => {
  if (info.menuItemId !== 'review' || !info.selectionText || info.frameId > 0) return
  const page = new URL(info.pageUrl)
  const provider = sources[page.hostname]
  if (page.protocol !== 'https:' || !provider) return
  // A new local tab gets a single draft. Never include conversation text in URLs.
  const tab = await chrome.tabs.create({url: 'about:blank'})
  const draft = {provider, text: info.selectionText, expires: Date.now() + 120000}
  await chrome.storage.session.set({[String(tab.id)]: draft})
  await chrome.tabs.update(tab.id, {url: origin + '/#review'})
})

chrome.tabs.onRemoved.addListener(id => chrome.storage.session.remove(String(id)))
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== 'review' || sender.url !== origin + '/#review' || !sender.tab || sender.frameId !== 0) return
  const key = String(sender.tab.id)
  chrome.storage.session.get(key).then(async result => {
    await chrome.storage.session.remove(key)
    if (result[key]?.expires > Date.now()) reply(result[key])
    else reply(null)
  })
  return true
})
