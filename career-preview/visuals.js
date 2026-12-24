import {getCareerState,getCostCapStatus} from '../src/sim/careerState'
import {CALENDAR_2026} from '../src/config/calendar2026'
const el=(tag,cls,text)=>{
 const node=document.createElement(tag)
 if(cls)node.className=cls
 if(text!=null)node.textContent=text
 return node
}
const icons={
 overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 team:'M3 20q0-7 7-7t7 7M10 4a4 4 0 1 0 .1 0M17 5q6 4 0 7M18 14q4 1 4 6',
 weekend:'M4 21V4q5-3 9 0t8 0v10q-4 3-8 0t-9 0',
 events:'M5 16v-6a7 7 0 0 1 14 0v6l2 2H3zM10 21h4',
 career:'M7 3h10v6q0 6-5 6T7 9zM7 5H3q0 7 5 7m9-7h4q0 7-5 7M12 15v5M8 21h8',
 clock:'M12 3a9 9 0 1 0 .1 0M12 7v6l4 2',
 wind:'M3 8h10a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M4 16h10a3 3 0 1 1-3 3',
 cpu:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
 design:'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4',
 pit:'M3 19v-8h18v8M5 11l2-6h10l2 6M3 17h18M7 14h1m8 0h1',
 factory:'M3 21V4H7V13L14 8V13L21 8V21ZM7 17H9M14 17H16',
 scan:'M10 3a7 7 0 1 0 .1 0M15 15l6 6',
 gear:'M3 8h4V5h9v3h3v3h3v7h-4v-2h-2v3H8l-3-4H3zM9 2h5'
}
function icon(key){
 const i=el('i','vi')
 i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>'
 return i
}
const expanded=new Set()
function fold(nodes,label,id){
 const first=nodes[0]
 if(!first)return
 const details=el('details','v-fold')
 details.open=expanded.has(id)
 details.ontoggle=()=>{
  if(!details.isConnected)return
  const opened=expanded.has(id)
  if(details.open){
   expanded.add(id)
   if(!opened)details.scrollIntoView({block:'nearest',behavior:'smooth'})
  }else expanded.delete(id)
 }
 const summary=el('summary',null,label)
 details.append(summary)
 first.before(details)
 details.append(...nodes)
 return details
}
function home(root){
 for(const b of root.querySelectorAll('[data-panel].hm-ot-subtab')){
  b.prepend(icon(['overview','team','weekend','events','career'][b.dataset.panel]))
 }
 const clock=root.querySelector('.hm-ot-clock-card')
 if(!clock)return
 const event=clock.querySelectorAll('strong')[2]
 const details=fold([clock],'','clock')
 const summary=details.firstChild
 summary.append(icon('clock'),el('span',null,'Next'),el('b',null,event.textContent),el('span','v-more','Detail'))
 const rank=root.querySelector('.mp-car small')
 rank.replaceChildren(icon('career'),document.createTextNode(rank.textContent.split('·')[1].trim().split('/')[0].trim()))
 const guide=root.querySelector('.hm-guide-strip')
 if(guide)guide.classList.add('v-guide')
}
const partShapes={
 FRONT_WING:'M9 4h13v18l5 6v11l-5 6v17H9z',
 REAR_WING:'M172 8h15v50h-15z',
 UNDERFLOOR:'M64 7h68l14 9v34l-14 9H64z',
 SIDEPODS:'M70 12h41l26 12H70zM70 54h41l26-12H70z',
 CHASSIS:'M23 30L68 23H131L157 33L131 43H68L23 36Z',
 SUSPENSION:'M38 13h6l16 16h-8zM38 53h6l16-16h-8zM148 29l7-17h6l-7 17zM148 37l7 17h6l-7-17z'
}
function model(selected){
 return '<svg aria-hidden="true" viewBox="0 0 196 66">'+Object.entries(partShapes).map(([key,path])=>'<path fill="'+(key===selected?'#ff773e':key==='UNDERFLOOR'?'#374459':'#8396af')+'" stroke="#101621" stroke-width="1" d="'+path+'"/>').join('')+
 '<ellipse fill="#101621" cx="87" cy="33" rx="12" ry="6"/><circle cx="88" cy="33" r="4" fill="#c7d6ed"/>'+[31,145].map(x=>[1,49].map(y=>'<rect x="'+x+'" y="'+y+'" width="23" height="16" rx="4" fill="#0a0f16" stroke="#6c7c94"/>').join('')).join('')+'</svg>'
}
function cars(root){
 const select=root.querySelector('[data-rd-field="part"]')
 if(!select)return
 const panel=select.closest('.hm-card')
 panel.querySelector('.hm-events-head').textContent='R&D · Pilih komponen'
 const options=el('div','v-parts')
 for(const option of select.options){
  const b=el('button')
  b.type='button'
  b.innerHTML=model(option.value)
  b.append(el('span',null,option.textContent.split(' →')[0]))
  b.setAttribute('aria-pressed',String(option.selected))
  b.onclick=()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}))}
  options.append(b)
 }
 panel.querySelector('.hm-ot-form').before(options)
 const studio=root.querySelector('#hm-open-livery-btn')
 if(!studio)return
 studio.textContent='Livery & Sponsor 3D ↗'
 const info=studio.closest('.hm-card'), stats=info.querySelector('.hm-kv-list')
 const tiles=el('div','v-capacity')
 for(const [index,key,label] of [[0,'wind','Wind tunnel'],[1,'cpu','CFD'],[3,'design','Slot aktif']]){
  const nums=stats.children[index].querySelector('b').textContent.match(/\d+/g)
  const tile=el('div')
  const bar=el('progress')
  bar.max=+nums[1]||1;bar.value=+nums[0]
  tile.append(icon(key),el('span',null,label),el('b',null,nums.join(' / ')),bar)
  tiles.append(tile)
 }
 stats.before(tiles)
 fold([stats],'Detail alokasi','atr')
}
function facilities(root){
 const keys={designCentre:'design',windTunnel:'wind',cfdSimulator:'cpu',raceSimulator:'pit',pitCrew:'team',scouting:'scan',hospitality:'career',powertrainDyno:'gear'}
 for(const btn of root.querySelectorAll('[data-fac-up]')){
  const id=btn.dataset.facUp, f=getCareerState().facilities[id]
  const row=btn.closest('.hm-row-card')
  const title=row.querySelector('strong')
  const text=title.parentElement
  const segments=el('div','v-level')
  segments.setAttribute('aria-label','Level '+f.lvl+' / '+f.max)
  for(let i=0;i<f.max;i++)segments.append(el('i',i<f.lvl?'on':''))
  title.after(segments)
  text.prepend(icon(keys[id]||'factory'))
  fold([...text.querySelectorAll('small')],'Detail','facility-'+id)
  row.classList.add('v-facility')
 }
}
function drivers(root){
 for(const [i,skills] of [...root.querySelectorAll('.mp-skills')].entries()){
  const rows=[...skills.parentElement.children].slice(1)
  const info=fold(rows,'Profil & kontrak','driver'+i)
  info.classList.add('v-contract')
  const card=skills.closest('.hm-card')
  card.classList.add('v-driver')
  const helmet=card.querySelector('.hm-drv-portrait')
  const number=helmet.querySelector('text').textContent
  const hue=i===0?'#ff7841':'#38dbdc'
  card.style.setProperty('--driver',hue)
  helmet.innerHTML='<path fill="#27374f" stroke="'+hue+'" stroke-width="3" d="M4 118Q6 91 39 86L55 100L71 86Q104 91 106 118"/><path fill="'+hue+'" d="M16 59Q12 14 55 12Q98 14 94 59L88 83L68 93H42L22 83Z"/><path fill="#e4ecf5" d="M20 36L46 13H57L36 36ZM54 13H66L86 36H77ZM27 72L46 76L55 86L64 76L83 72L76 84L55 90L34 84Z"/><path fill="#091223" stroke="#394a66" stroke-width="3" d="M19 45Q55 34 91 45L86 66Q55 75 24 66Z"/><path stroke="#9ecbef" stroke-width="3" fill="none" d="M27 49Q55 43 73 47"/><text x="55" y="33" text-anchor="middle" font-size="13" font-weight="900" fill="#101621">'+number+'</text>'
 }
}
function calendar(root){
 root.querySelectorAll('.hm-cal-row').forEach((row,i)=>{
  const race=CALENDAR_2026[i]
  if(!race)return
  const main=row.querySelector('.hm-cal-main')
  main.querySelector('strong').textContent=race.location
  const schedule=main.querySelector('.hm-cal-sched')
  const label=el('div','v-date')
  label.append(el('b',null,race.dates.split(' ')[0]),el('span',null,race.dates.split(' ').slice(1).join(' ')))
  main.prepend(label)
  const info=fold([main.querySelector('small'),schedule],'Detail','race-'+i)
  info.querySelector('summary').after(el('b',null,'R'+race.round+' · '+race.gp))
 })
}
export function simplify(root,active){
 if(root.firstElementChild?.dataset.visual)return
 if(root.firstElementChild)root.firstElementChild.dataset.visual='1'
 management(root,active)
 if(active==='home')home(root)
 if(active==='cars')cars(root)
 if(active==='drivers')drivers(root)
 if(active==='facilities')facilities(root)
 if(active==='calendar'||active==='circuits')calendar(root)
 for(const guide of root.querySelectorAll('.hm-guide-strip')){
  if(!guide.closest('details'))fold([guide],'Panduan','guide-'+active)
 }
 for(const [i,note] of [...root.querySelectorAll('.hm-sub-card > .hm-ot-note')].entries()){
  if(note.textContent.length>155&&!note.querySelector('button,input,select')&&!note.closest('.hm-help-backdrop'))fold([note],'Penjelasan',active+'note'+i)
 }
}
function dial(label,pct,fill){
 const node=el('div','v-gauge')
 node.style.setProperty('--pct',Math.max(0,Math.min(100,pct))+'%')
 node.style.setProperty('--fill',fill)
 node.append(el('b',null,Math.round(pct)+'%'),el('span',null,label))
 return node
}
function management(root,active){
 const state=getCareerState()
 if(active==='finances'&&root.querySelector('[data-fin-sub="LEDGER"].active')){
  const bar=root.querySelector('.hm-ot-bar')
  if(!bar)return
  const card=bar.closest('.hm-card'),stats=card.querySelector('.hm-kv-list')
  const cap=getCostCapStatus(state)
  const summary=el('div','v-budget')
  const figures=el('div')
  figures.append(el('span',null,'Sisa batas biaya'),el('b',null,'$'+cap.remainingM.toFixed(2)+'M'),el('span',null,'$'+cap.spentM.toFixed(1)+'M / $'+cap.capLimitM+'M'))
  summary.append(dial('Terpakai',cap.spentM/cap.capLimitM*100,cap.overCap?'#f65e62':cap.lowHeadroom?'#ffab59':'#46dabc'),figures)
  bar.before(summary)
  fold([bar,bar.nextElementSibling,stats],'Rincian biaya','balance')
  const merch=root.querySelector(':scope>.hm-sub-card:has(h3)')
  if(merch?.querySelector('h3').textContent.includes('Merchandise'))card.parentElement.after(fold([merch],'Merchandise & Fanbase','merch'))
  const grid=card.parentElement
  grid.classList.add('v-money')
  const aside=card.nextElementSibling
  if(aside?.querySelector('.hm-events-head')?.textContent.includes('Cost Cap Categories')){
   const categories=aside.querySelector('.hm-kv-list'); if(categories){const limit=categories.lastElementChild;limit.classList.add('v-target');categories.before(limit);fold([categories],'Detail','cost-cat')}
  }
 }
 if(active==='board'){
  const rows=root.querySelector('.hm-grid-2 .hm-card .hm-kv-list')
  if(!rows)return
  const gauges=el('div','v-budget')
  gauges.append(dial('Kepercayaan',state.boardConfidence,'#ff844e'),dial('Reputasi',state.teamReputation,'#64d8ff'))
  rows.before(gauges)
  const target=rows.children[1]
  if(target){target.classList.add('v-target');target.firstElementChild.textContent='Target';gauges.after(target)}
  fold([rows],'Detail & regulasi FIA','governance')
 }
 if(active==='staff'&&root.querySelector('[data-staff-sub="LEADS"].active')){
  const team=root.querySelector('.hm-table-list')
  team?.classList.add('v-leads')
  team?.querySelectorAll('.hm-row-card').forEach((row,i)=>{
   const strong=row.querySelector('strong')
   const [name,role]=strong.textContent.split(' · ')
   if(!role)return
   strong.textContent=name
   strong.before(el('span','v-role',role))
   row.prepend(icon(['gear','wind','design'][i]||'team'))
  })
 }
 if(active==='standings'){
  const trophy=root.querySelector('.hm-events-head')
  if(trophy?.textContent.includes('Trophy Room')){
   const parts=trophy.textContent.split(' · ')
   if(parts.length===4){
    trophy.classList.add('v-trophies')
    trophy.replaceChildren()
    parts.slice(1).forEach((item,i)=>{
     const badge=el('span')
     badge.append(icon(['career','clock','team'][i]),document.createTextNode(item))
     trophy.append(badge)
    })
   }
  }
 }
}
export {model,icon,fold,el}
