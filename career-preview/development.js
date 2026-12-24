import {el,icon} from './visuals.js'
import {getCareerState,PART_TYPE_META,RD_FOCUS_SUB_ATTRIBUTES} from '../src/sim/careerState'

const names={FRONT_WING:'Front wing',CHASSIS:'Chassis',REAR_WING:'Rear wing',SUSPENSION:'Suspensi',SIDEPODS:'Sidepods',UNDERFLOOR:'Floor'}
const ids=Object.keys(names)
const button=(label,run,cls='')=>{
 const b=el('button',cls,label)
 b.type='button'
 b.onclick=run
 return b
}
const change=(input,value)=>{
 input.value=value
 input.dispatchEvent(new Event('change',{bubbles:true}))
}
let step=0,report='',pending=null,diagramId=0
export function diagram(part,select){
 const box=el('div','rd-drawing')
 const fill=id=>part===id?'url(#hot)':'url(#metal)'
 const line=id=>part===id?'#ffb066':'#90b0c7'
 box.innerHTML=`<svg viewBox="0 0 540 178" aria-label="Sasis tampak atas">
 <defs>
 <linearGradient id="hot" x2="0" y2="1"><stop stop-color="#ffb359"/><stop offset=".4" stop-color="#ff6a28"/><stop offset="1" stop-color="#e83f11"/></linearGradient>
 <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#567997"/><stop offset=".4" stop-color="#243c56"/><stop offset=".68" stop-color="#435f77"/><stop offset="1" stop-color="#172738"/></linearGradient>
 <pattern id="rubber" width="7" height="3" patternUnits="userSpaceOnUse"><rect width="7" height="3" fill="#0b121f"/><path d="M0 0H7" stroke="#23384a"/></pattern>
 </defs>
 <g stroke-linejoin="round" stroke-width="1.6">
 <path d="M4 89H536" stroke="#4f6c85" stroke-dasharray="4 6"/>
 <g data-zone="UNDERFLOOR" stroke="${line('UNDERFLOOR')}" fill="${fill('UNDERFLOOR')}">
 <path d="M172 21H376L405 46H458V132H405L376 157H172L181 116V62Z"/>
 <path d="M180 29H370M180 149H370" fill="none"/></g>
 <g data-zone="SUSPENSION" stroke="${line('SUSPENSION')}" fill="${fill('SUSPENSION')}">
 ${[1,-1].map(dir=>`<g transform="translate(0 89) scale(1 ${dir})"><path d="M85 45L124 3H137L98 47L150 6H168L106 53H86ZM375 12L425 50H440L401 12H391L420 40L385 10Z"/><path d="M105 44L94 5H104L114 44M439 50L452 9H459L448 50Z"/></g>`).join('')}</g>
 <g data-zone="CHASSIS" stroke="${line('CHASSIS')}" fill="${fill('CHASSIS')}">
 <path d="M28 82L156 72L212 58H301L399 76L482 82V96L399 102L301 120H212L156 106L28 96Z"/>
 <path d="M48 89H192M295 89H469" stroke-width="4"/>
 <path d="M283 67L389 82L434 89L389 96L283 111Z"/>
 <ellipse cx="239" cy="89" rx="43" ry="23" fill="#0a1623"/>
 <path d="M252 69C192 57 192 121 252 109M189 89H207" stroke-width="5" fill="none"/>
 <circle cx="245" cy="89" r="15" fill="#d8e7f2"/><path d="M238 75Q228 89 238 103" fill="none" stroke="#032740" stroke-width="6"/></g>
 <g data-zone="SIDEPODS" stroke="${line('SIDEPODS')}" fill="${fill('SIDEPODS')}">
 ${[1,-1].map(dir=>`<g transform="translate(0 89) scale(1 ${dir})"><path d="M206 33L227 52Q301 58 367 26L391 14L272 27Z"/><path d="M222 35L238 48L269 45L256 34Z" fill="#101b2a"/><path d="M276 43L288 31M286 42L298 30M296 40L308 29"/></g>`).join('')}</g>
 <g data-zone="FRONT_WING" stroke="${line('FRONT_WING')}" fill="${fill('FRONT_WING')}">
 <path d="M13 15H61L49 74L42 89L49 104L61 163H13L21 89Z"/>
 <path d="M23 16L32 89L23 162M35 16L41 66M35 162L41 112M48 16L46 59M48 162L46 119" fill="none"/>
 <path d="M9 12H66V19H9ZM9 159H66V166H9Z"/></g>
 <g data-zone="REAR_WING" stroke="${line('REAR_WING')}" fill="${fill('REAR_WING')}">
 <path d="M466 33H525V145H466L480 105V73Z"/><path d="M490 35V143M511 35V143M467 40H525M467 138H525"/>
 <path d="M460 29H529V36H460ZM460 142H529V149H460Z"/></g>
 ${[71,395].map(x=>[5,132].map(y=>`<g transform="translate(${x} ${y})" data-zone="SUSPENSION"><rect width="72" height="41" rx="10" fill="url(#rubber)" stroke="#526479"/><path d="M7 5H65M7 36H65" stroke="#777e89"/></g>`).join('')).join('')}
 </g></svg>`
 if(!select){
  const suffix='-car-'+(++diagramId)
  for(const def of box.querySelectorAll('defs [id]')){
   for(const shape of box.querySelectorAll('[fill="url(#'+def.id+')"]'))shape.setAttribute('fill','url(#'+def.id+suffix+')')
   def.id+=suffix
  }
  return box.firstElementChild
 }
 box.querySelectorAll('[data-zone]').forEach(g=>g.onclick=()=>change(select,g.dataset.zone))
 ids.forEach(id=>{
  const b=button(names[id],()=>change(select,id))
  b.setAttribute('aria-pressed',id===part)
  box.append(b)
 })
 return box
}
function segmented(field,labels){
 const group=el('div','rd-segments')
 for(const opt of field.options){
  const b=button(labels[opt.value]||opt.textContent,()=>change(field,opt.value))
  b.title=opt.textContent
  b.setAttribute('aria-pressed',opt.selected)
  group.append(b)
 }
 return group
}
function allocation(form){
 const area=el('div','rd-allocation')
 const params=[['wt','Wind tunnel','wind'],['cfd','CFD','cpu'],['eng','Engineer','team']]
 for(const [key,label,symbol] of params){
  const field=form.querySelector('[data-rd-field='+key+']')
  const row=el('div','rd-resource')
  const range=el('input')
  range.type='range';range.min=field.min;range.max=field.max;range.value=field.value
  range.setAttribute('aria-label',label)
  field.setAttribute('aria-label',label)
  range.oninput=()=>field.value=range.value
  range.onchange=()=>change(field,range.value)
  const box=el('div')
  const text=el('span',null,label+' / '+field.max)
  text.title=field.parentNode.textContent
  box.append(text,range)
  const nudge=dir=>change(field,Math.max(+field.min,Math.min(+field.max,+field.value+dir)))
  row.append(icon(symbol),box,button('−',()=>nudge(-1)),field,button('+',()=>nudge(1)))
  area.append(row)
 }
 area.append(segmented(form.querySelector('[data-rd-field=intensity]'),{NORMAL:'Normal',INTENSE:'Intensif',RUSHED:'Rush'}))
 return area
}
function focus(form,part){
 const area=el('div','rd-focus')
 area.append(segmented(form.querySelector('[data-rd-field=focusMode]'),{MANUAL:'Manual',AUTO_ENGINEER:'Auto · Engineer'}))
 form.querySelectorAll('.hm-rd-focus-row').forEach((row,i)=>{
  const input=row.querySelector('input')
  const attr=RD_FOCUS_SUB_ATTRIBUTES[part][i]
  const value=row.querySelector('span').textContent.split(' · ').pop()
  const text=el('div','rd-attr')
  text.append(el('strong',null,attr.label),el('small',null,attr.hint))
  const amount=el('b',null,value)
  const widget=input||el('progress')
  if(!input){widget.max=100;widget.value=parseFloat(value)}
  else{
   input.setAttribute('aria-label',attr.label)
   input.oninput=()=>{
    const sliders=[...area.querySelectorAll('input')]
    const sum=sliders.reduce((n,s)=>n+Number(s.value),0)
    sliders.forEach(s=>s.nextElementSibling.textContent=Math.round(sum?100*s.value/sum:100/sliders.length)+'%')
   }
  }
  text.append(widget,amount)
  area.append(text)
 })
 return area
}
const groups=[
 ['active r&d','Proyek','clock'],['current fitted','Spesifikasi','pit'],['lead engineer','Saran teknis','design'],
 ['driver r&d','Feedback','team'],['car weight','Bobot','gear'],['correlation','Korelasi','scan'],
 ['grey area','Inovasi','cpu'],['trc program','TRC','factory'],['atr period','ATR & Livery','wind']
]
export function development(root){
 const field=root.querySelector('[data-rd-field=part]')
 if(!field)return
 const get=key=>root.querySelector('[data-rd-field='+key+']')
 const part=field.value,mode=get('mode'),intensity=get('intensity')
 const form=field.closest('.hm-ot-form')
 const designer=form.closest('.hm-card')
 const grid=designer.parentElement
 const cards=[...grid.children,...root.querySelectorAll(':scope>.hm-card')].filter(c=>c!==designer)
 const state=getCareerState()
 if(pending!==null){
  if(state.activeRdProjects.length>pending){step=4;report='active r&d'}
  pending=null
 }
 const metrics=[...form.querySelectorAll('.hm-ot-preview b')].map(b=>b.textContent)
 const start=form.querySelector('[data-rd-start]')
 const qty=['wt','cfd','eng'].map(k=>get(k).value)
 const focusTitle=get('focusMode').value==='MANUAL'?'Manual':'Auto'
 const desk=el('div','rd-desk deck-wrap')
 const nav=el('div','rd-nav')
 const body=el('div','rd-body')
 grid.before(desk)
 desk.append(nav,body)
 const panes=[diagram(part,field),allocation(form),focus(form,part),el('div','rd-check')]
 const right=el('div','rd-summary')
 const detail=el('dialog','rd-detail')
 detail.append(el('strong',null,PART_TYPE_META[part].label+' · '+metrics[2]),
  el('p',null,form.querySelector(':scope>.hm-ot-note').textContent),
  el('p',null,intensity.selectedOptions[0].textContent),
  el('p',null,focusTitle+' · '+metrics[4]))
 for(const attr of RD_FOCUS_SUB_ATTRIBUTES[part]){
  detail.append(el('strong',null,attr.label),el('p',null,attr.hint))
 }
 detail.append(button('Tutup',()=>detail.close(),'rd-next'))
 detail.onclick=e=>{if(e.target===detail)detail.close()}
 desk.append(detail)
 const opts=segmented(mode,{DESIGN:'Desain '+state.seasonYear,RESEARCH:'Riset '+(state.seasonYear+1)})
 const desc=el('div','rd-desc')
 desc.append(el('strong',null,names[part]),el('small',null,PART_TYPE_META[part].mapsTo))
 const values=el('div','rd-values')
 for(const [i,t] of [[0,'Biaya'],[1,'Durasi'],[3,'Rating'],[5,'Risiko korelasi']]){
  const tile=i===1?button('',()=>detail.showModal()):el('div')
  tile.append(el('small',null,i===1?'Durasi  ⓘ':t),el('b',null,metrics[i].replace(' rating','').replace('risiko korelasi ','')))
  values.append(tile)
 }
 const lines=[
  ['Komponen',PART_TYPE_META[part].label],
  ['Program',mode.selectedOptions[0].textContent],
  ['Alokasi',qty[0]+' WT · '+qty[1]+' CFD · '+qty[2]+' teknisi'],
  ['Intensitas',intensity.selectedOptions[0].textContent],
  ['Fokus',focusTitle+' · '+metrics[4].replace('fokus ','')],
  ['Selesai',metrics[2].replace('ETA ','')]
 ]
 for(const [label,value] of lines){
  const line=el('div')
  line.append(el('span',null,label),el('b',null,value))
  panes[3].append(line)
 }
 const next=button('',()=>go(step+1),'rd-next')
 if(!start.disabled)start.textContent='Mulai proyek →'
 start.classList.add('rd-next')
 const reports=el('div','rd-reports')
 const tiles=el('div','rd-tiles')
 const entries=cards.map((card,i)=>{
  const heading=card.querySelector('.hm-events-head')?.textContent||''
  const [id,title,key]=groups.find(([s])=>heading.toLowerCase().startsWith(s))||['other'+i,heading.split(' · ')[0],'design']
  return {id,title,key,card}
 })
 entries.sort((a,b)=>groups.findIndex(g=>g[0]===a.id)-groups.findIndex(g=>g[0]===b.id))
 for(const {id,title,key,card} of entries){
  const b=button('',()=>go(4,id))
  b.append(icon(key),el('span',null,title+(id==='active r&d'?' · '+state.activeRdProjects.length:'')))
  tiles.append(b)
  if(id==='active r&d')card.querySelectorAll('.hm-row-card').forEach((row,i)=>{
   const p=state.activeRdProjects[i]
   if(p){
    const progress=el('progress')
    progress.max=p.totalDays;progress.value=p.totalDays-p.daysRemaining
    progress.setAttribute('aria-label','Progres proyek')
    row.classList.add('rd-project')
    const info=row.querySelector('small')
    const breakdown=el('details')
    breakdown.append(el('summary',null,'Detail · '+p.daysRemaining+' hari lagi'),info)
    row.firstElementChild.append(progress,breakdown)
    row.lastElementChild.textContent=p.etaIso||p.daysRemaining+' hari'
   }
  })
 }
 const parking=el('div','rd-parking')
 desk.append(parking)
 parking.append(grid,...cards)
 const notice=root.querySelector(':scope>.hm-ot-notice')
 function go(n,id=''){
  step=n;report=id;root.scrollTop=0
  desk.dataset.step=n
  for(const [i,b] of [...nav.children].entries())b.setAttribute('aria-pressed',i===n)
  parking.append(...cards)
  body.replaceChildren()
  if(n===4){
   const entry=entries.find(e=>e.id===id)
   if(entry){
    reports.replaceChildren(button('‹  Pusat R&D',()=>go(4),'rd-return'),entry.card)
    if(id==='active r&d'){
     entry.card.querySelector('.hm-events-head').hidden=true
     reports.firstChild.textContent='‹  Pusat R&D   ·   Proyek aktif ('+state.activeRdProjects.length+')'
    }
    body.append(reports)
   }else body.append(tiles)
  }else{
   next.textContent=['Atur alokasi →','Atur fokus →','Tinjau proyek →'][n]||''
   right.replaceChildren(n===0?opts:desc,values,n===3?start:next)
   body.append(panes[n],right)
  }
  root.dispatchEvent(new Event('deckchange',{bubbles:true}))
 }
 ;['Komponen','Alokasi','Fokus','Tinjau','Pusat R&D'].forEach((text,i)=>{
  const b=button('',()=>go(i))
  b.append(i===4?icon('factory'):el('span',null,String(i+1)),document.createTextNode(text))
  nav.append(b)
 })
 desk.addEventListener('click',e=>{
  if(e.target.closest('[data-rd-start],[data-rd-apply-suggestion]'))pending=state.activeRdProjects.length
  if(e.target.closest('[data-rd-feedback-apply]')){step=2;report=''}
 },true)
 if(notice){
  const message=el('details','rd-message')
  message.append(el('summary',null,notice.textContent.trim()),notice)
  message.ontoggle=()=>{message.firstElementChild.textContent=message.open?'Tutup pesan':notice.textContent.trim()}
  desk.prepend(message)
 }
 go(step,report)
}
