import {development} from './development.js'
import {garage} from './garage.js'
import {submenus} from './submenus.js'
import {simplify} from './visuals.js'
import {getCareerState, getPlayerTeam, resetCareerState, resetCareerStateForCustomTeam, saveCareerState, isCustomTeamShortAvailable} from '../src/sim/careerState'
const launch=window.frameElement.launch
const {custom,edited,name,color,team,player,country}=launch
if(launch.fresh){
 if(custom){
  let short=(name.toUpperCase().replace(/[^A-Z]/g,'')+'XXX').slice(0,3)
  for(let i=0;!isCustomTeamShortAvailable(short);i++)short='XG'+String.fromCharCode(65+i)
  resetCareerStateForCustomTeam({name,short,primary:color,secondary:'#181d29',accent:'#f6f8ff'})
 }else resetCareerState(team)
 launch.fresh=false
}
const state=getCareerState()
if(edited&&!custom&&state.playerTeamId===team){
 const entry=getPlayerTeam(state)
 entry.livery={primary:color,secondary:color,accent:'#fbfbff'}
 entry.color=color
 state.customNameOverrides['team:'+team]=name
 state.customNameOverrides['team_short:'+team]=name
 saveCareerState(state)
}
const header=document.querySelector('.hub-top-bar')
const profile=document.createElement('button')
profile.className='mp-profile'
profile.title='Profil & karier'
profile.append(launch.avatar.cloneNode(true),document.createTextNode(player))
header.prepend(profile)
const strip=document.querySelector('.hub-status-strip')
header.insertBefore(strip,document.querySelector('#hub-continue-btn'))
const menu=document.querySelector('#hub-dock')
const content=document.querySelector('#hub-content')
const modal=document.createElement('dialog')
modal.className='mp-account'
modal.innerHTML='<form method="dialog"><button>✕</button></form><h2></h2><p></p><button class="mp-change">Kembali ke pengaturan karier</button>'
modal.querySelector('h2').textContent=player
modal.querySelector('p').textContent='Team Principal · '+country+' · Preview'
modal.querySelector('.mp-change').onclick=()=>launch.leave()
document.body.append(modal)
profile.onclick=()=>modal.showModal()
let previous=''
function decorate(){
 showPanel()
 const active=menu.querySelector('.active')?.dataset.hubtab
 if(previous!==active)content.scrollTop=0
 previous=active
 const hero=content.querySelector('.mp-car')
 if(hero){
  const t=getPlayerTeam(getCareerState())
  hero.style.setProperty('--team',t.color)
  const img=new Image()
  img.alt=t.short
  img.src=launch.picture(t)
  hero.append(img)
 }
 const guide=content.querySelector(':scope > .hm-guide-strip')
 if(guide)content.append(guide)
 simplify(content,active)
 submenus(content,active)
 if(active==="cars")development(content)
 garage(content,active)
 updateHeader()
 instruments()
}
new MutationObserver(records=>{
 if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&!n.matches('.hm-guide-strip,.hm-help-backdrop,.v-fold,.deck-wrap'))))decorate()
}).observe(content,{childList:true})
content.addEventListener('click',e=>{
 if(e.target.closest('.hm-ot-subtab,[data-ev-target]'))content.scrollTop=0
},true)
let section=0
function showPanel(){
 content.querySelectorAll('.mp-panel').forEach((el,i)=>el.hidden=section!==i)
 content.querySelectorAll('.hm-ot-subtab[data-panel]').forEach((el,i)=>{
  el.classList.toggle('active',section===i)
  el.setAttribute('aria-pressed',String(section===i))
 })
}
content.addEventListener('click',e=>{
 const btn=e.target.closest('[data-panel]')
 if(btn){section=Number(btn.dataset.panel);showPanel();instruments();content.scrollTop=0}
})
menu.addEventListener('click',e=>{
 if(e.target.closest('[data-hubtab="home"]'))section=0
},true)

content.addEventListener('deckchange',()=>{jump.hidden=headings().length<2})
const jump=document.createElement('button')
jump.className='mp-jump'
jump.textContent='Index ☰'
header.querySelector('.hub-title-row').append(jump)
const list=document.createElement('dialog')
list.className='mp-account mp-index'
document.body.append(list)
function headings(){
 return [...content.querySelectorAll('.hm-events-head,.hm-drv-header-row h3,.hm-row-card:has([data-fac-up]) strong')].filter(node=>node.getClientRects().length&&!node.closest('.hm-help-backdrop'))
}
jump.onclick=()=>{
 list.innerHTML='<form method="dialog"><button>✕</button></form><h2>Sections</h2><div></div>'
 for(const heading of headings()){
  const btn=document.createElement('button')
  btn.textContent=heading.textContent.trim().split(' · ')[0]
  btn.onclick=()=>{
   list.close()
   const top=heading.getBoundingClientRect().top-content.getBoundingClientRect().top
   const offset=content.querySelector('.hm-ot-subtabs')?.offsetHeight||0
   content.scrollTop+=top-offset-12
  }
  list.querySelector('div').append(btn)
 }
 list.showModal()
}
function instruments(){
 jump.hidden=headings().length<2
 for(const el of content.querySelectorAll('[data-fac-up]')){
  const f=getCareerState().facilities[el.dataset.facUp]
  const dial=el.parentNode.querySelector('.hm-ovr-pill')
  if(!dial||!f)continue
  dial.classList.add('mp-dial')
  dial.style.setProperty('--level',f.cond+'%')
  dial.style.setProperty('--fill',f.cond>=75?'#40d7b2':f.cond>45?'#ffbd55':'#fe6957')
 }
 const hero=content.querySelector('.mp-car')
 if(hero&&!hero.onpointerdown){
  let start=null,moved=false
  hero.onpointerdown=e=>{start=e.clientX;moved=false}
  hero.onpointermove=e=>{
   if(start===null||Math.abs(e.clientX-start)<14)return
   moved=true
   launch.turn(Math.sign(e.clientX-start)*0.4)
   hero.querySelector('img').src=launch.picture(getPlayerTeam(getCareerState()))
   start=e.clientX
  }
  hero.onpointerup=hero.onpointercancel=()=>{start=null}
  hero.addEventListener('click',e=>{if(moved&&e.detail)e.stopImmediatePropagation()},true)
 }
}
const hub=document.querySelector('#game-hub')
const compact=window.matchMedia('(max-height:365px)')
const topButton=document.createElement('button')
topButton.className='deck-top'
topButton.type='button'
topButton.setAttribute('aria-label','Info tim dan Continue')
topButton.textContent='☰'
function updateHeader(){
 const nav=content.querySelector(':scope>.hm-ot-subtabs')
 const focus=!!nav&&(compact.matches||!!content.querySelector(".rd-desk,.pit-view"))
 hub.classList.toggle('deck-focus',focus)
 if(focus){
  nav.prepend(topButton)
  topButton.setAttribute('aria-expanded',String(hub.classList.contains('deck-open')))
 }else topButton.remove()
}
compact.addEventListener('change',updateHeader)
topButton.onclick=()=>{
 const open=hub.classList.toggle('deck-open')
 topButton.setAttribute('aria-expanded',String(open))
 content.scrollTop=0
}
menu.addEventListener('click',()=>hub.classList.remove('deck-open'),true)
