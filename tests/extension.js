const assert = require('node:assert/strict')
const events = {}
const memory = {}
let opened = 0
function handler(name) {
  return {addListener: callback => {events[name] = callback}}
}
global.chrome = {
  runtime: {onInstalled:handler('install'), onMessage:handler('read')},
  contextMenus: {onClicked:handler('click')},
  storage: {session:{
    clear:async () => Object.keys(memory).forEach(k=>delete memory[k]),
    set:async obj => Object.assign(memory,obj),
    get:async key => ({[key]:memory[key]}),
    remove:async key => delete memory[key]
  }},
  tabs: {onRemoved:handler('close'), create:async () => ({id:++opened}),update:async () => {}}
}
require('../extension/capture.js')
async function test(){
  const click = host => events.click({menuItemId:'review',selectionText:'Hallo!',pageUrl:'https://'+host+'/'})
  await click('unrelated.example')
  assert.equal(opened,0)
  for(const host of ['chatgpt.com','gemini.google.com','claude.ai']){
    await click(host)
    const sender = {url:'http://127.0.0.1:8000/#review',frameId:0,tab:{id:opened}}
    assert.equal(events.read('review',{...sender,url:'http://127.0.0.1:1234/'},assert.fail),undefined)
    const read = () => new Promise(resolve => events.read('review',sender,resolve))
    assert.equal((await read()).text,'Hallo!')
    assert.equal(await read(),null)
  }
  const source = {menuItemId:'review',selectionText:'Guten Tag',pageUrl:'https://chatgpt.com/c/lesson'}
  const send = message => new Promise(resolve=>events.read(message,
    {url:'http://127.0.0.1:8000/',frameId:0,tab:{id:opened}},resolve))
  const grant = {space:'german',account:'user'}
  await events.click(source,{id:99})
  assert(!(await send('review')).quick)
  assert(await send({...grant,action:'enable'}))
  await events.click(source,{id:99})
  assert.equal((await send('review')).quick.space,'german')
  assert(await send({...grant,action:'verify'}))
  await events.click({...source,pageUrl:source.pageUrl+'2'},{id:99})
  assert(!(await send('review')).quick)
  await events.click({menuItemId:'disable'})
  await events.click(source,{id:99})
  assert(!(await send('review')).quick)
  console.log('Selection origin and one-time handoff checks passed')
}
test()
