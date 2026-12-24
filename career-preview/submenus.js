import {getCareerState,ensurePitCrewTrainingState,PIT_CREW_DRILL_META} from '../src/sim/careerState'
import {icon,fold,el} from './visuals.js'
import {diagram} from './development.js'
import {recruit} from './garage.js'

const choices=new Map()
const pageByKey=new Map()
const searchByKey=new Map()
const all=(root,selector)=>Array.from(root.querySelectorAll(selector))
const button=(text,cls='')=>{
 const b=el('button',cls,text)
 b.type='button'
 return b
}
const toggle=(item,visible)=>item.classList.toggle('deck-off',!visible)
function bar(n,max=100){
 const meter=el('progress')
 meter.max=Math.max(1,max)
 meter.value=n
 return meter
}
function ring(n){
 const r=el('span','deck-ring',n+'%')
 r.style.setProperty('--n',n+'%')
 r.style.setProperty('--tone',n<45?'#ff6963':n<70?'#ffb456':'#48d5bc')
 return r
}
// Switch between the actual game nodes so listeners, disabled states and form values stay intact.
function switcher(root,key,items,makeButton,mode=''){
 if(!items.length)return
 const track=el('div','deck-switch '+mode)
 const buttons=items.map((item,i)=>{
  const b=makeButton(item,i)
  b.onclick=()=>select(i)
  track.append(b)
  return b
 })
 function select(i){
  choices.set(key,i)
  items.forEach((item,j)=>{
   toggle(item,j===i)
   buttons[j].setAttribute('aria-pressed',String(j===i))
  })
  root.dispatchEvent(new Event('deckchange',{bubbles:true}))
 }
 root.prepend(track)
 select(Math.min(choices.get(key)||0,items.length-1))
 return track
}
function tabs(root,key,items,labels){
 const wrap=el('div','deck-wrap')
 root.before(wrap)
 wrap.append(...items)
 const track=switcher(wrap,key,items,(_,i)=>button(labels[i]),'deck-tabs')
 return track
}
function paginate(track,key,limit,searchable=false){
 const list=[...track.children]
 const controls=el('div','deck-controls')
 const prev=button('‹'),next=button('›'),count=el('span')
 prev.ariaLabel='Sebelumnya';next.ariaLabel='Berikutnya'
 const field=el('input')
 field.type='search'
 field.placeholder='Cari nama…'
 field.value=searchByKey.get(key)||''
 if(searchable)controls.append(field)
 controls.append(prev,count,next)
 const matches=()=>[...track.children].filter(b=>(b.dataset.keywords||b.textContent).toLowerCase().includes(field.value.trim().toLowerCase()))
 function page(i,choose){
  const filtered=matches(),pages=Math.ceil(filtered.length/limit)
  const current=Math.max(0,Math.min(pages-1,i))
  pageByKey.set(key,current)
  const visible=filtered.slice(current*limit,(current+1)*limit)
  list.forEach(b=>toggle(b,visible.includes(b)))
  count.textContent=pages?(current+1)+' / '+pages:'Kosong'
  prev.disabled=current===0
  next.disabled=current+1>=pages
  const selected=visible.find(b=>b.getAttribute('aria-pressed')==='true')
  const noResults=visible.length===0
  track.parentElement.classList.toggle('deck-empty',noResults)
  if(!selected&&!noResults&&choose)visible[0].click()
 }
 field.oninput=()=>{searchByKey.set(key,field.value);page(0,true)}
 prev.onclick=()=>page(pageByKey.get(key)-1,true)
 next.onclick=()=>page(pageByKey.get(key)+1,true)
 if(list.length>limit||searchable)track.before(controls)
 page(pageByKey.get(key)||0,true)
 return (index=0)=>page(Math.floor(index/limit),true)
}
function warehouse(root){
 const state=getCareerState()
 const list=root.querySelector('[data-mfg]')?.closest('.hm-table-list')
 if(!list)return
 const rows=all(list,':scope>.hm-row-card')
 const card=list.closest('.hm-card')
 const queue=card.nextElementSibling
 if(queue)all(queue,'.hm-row-card').forEach((row,i)=>{
  const job=state.manufacturingQueue[i]
  if(!job)return
  row.classList.add('pit-job')
  row.firstElementChild.append(bar(job.totalDays-job.daysRemaining,job.totalDays))
  row.prepend(diagram(job.partType))
 })
 if(queue?.classList.contains('hm-card'))tabs(card,'stockPages',[card,queue],['Gudang','Antrean · '+queue.querySelectorAll('.hm-row-card').length])
 const header=card.querySelector('.hm-events-head')
 header.classList.add('deck-caption')
 header.textContent=header.textContent.split(' · ').slice(1).join('   •   ')
 list.classList.add('deck-split')
 const track=switcher(list,'stock',rows,row=>{
  const id=row.querySelector('[data-mfg]').dataset.mfg
  const bp=state.partBlueprints.find(b=>b.id===id)
  const b=button('')
  const title=({CHASSIS:'Chassis',FRONT_WING:'Front Wing',REAR_WING:'Rear Wing',UNDERFLOOR:'Underfloor',SIDEPODS:'Sidepods',SUSPENSION:'Suspension'})[bp?.partType]||row.querySelector('strong').textContent.split(' · ')[0]
  if(bp)b.append(diagram(bp.partType))
  b.append(el('span',null,title),el('small',null,'v'+bp?.specVersion+'  ·  '+(state.warehouseStock[id]??0)+' stok'))
  const info=row.firstElementChild
  const stat=info.querySelector('small')
  const rating=el('div','deck-score')
  rating.append(bar(bp?.perfRating||0),el('b',null,bp?.perfRating.toFixed(1)))
  stat.before(rating)
  const cost=stat.textContent.split('Unit $').pop()
  const extra=fold([stat],'Biaya $'+cost+' / unit',id+'-detail')
  extra.classList.add('deck-unit-cost')
  const controls=row.querySelector('.hm-row-right')
  info.querySelector('strong').append(...all(controls,'.hm-status-tag'))
  for(const ctl of all(controls,'button')){
   const speed=ctl.dataset.mfgSpeed
   if(speed)ctl.textContent={NORMAL:'14 hari',RUSH:'Rush · 7 hari',EMERGENCY:'Instan · 3×'}[speed]
  }
  return b
 },'deck-stock')
 paginate(track,'stock',6)
}
function powerUnits(root){
 const cards=all(root,'.hm-sub-card:has([data-pu-swap])')
 for(const [i,card] of cards.entries()){
  const list=card.querySelector('.hm-table-list')
  list.classList.add('deck-unit')
  const rows=all(list,':scope>.hm-row-card')
  const key='unit'+i
  const stats=card.querySelector('.hm-kv-list')
  stats.classList.add('deck-penalty')
  const names=all(stats,'span')
  names[0].textContent='Minimum'
  names[1].textContent='Penalti'
  const title=card.querySelector('.hm-events-head')
  title.textContent=title.textContent.replace('Power Unit Pool · ','')
  switcher(list,key,rows,row=>{
   const b=button('')
   const type=row.querySelector('select').dataset.puSwap.split(':').pop()
   const pct=parseInt(row.querySelector('.hm-ovr-pill').textContent)
   b.append(ring(pct),el('small',null,type))
   row.querySelector('.hm-ovr-pill').classList.add('deck-off')
   return b
  },'deck-condition')
 }
 if(cards.length)cards[0].parentElement.classList.add('deck-engine')
}
function person(name,index){
 const badge=el('span','deck-person',name.trim().split(/\s+/).slice(0,2).map(t=>t[0]).join('').toUpperCase())
 badge.style.setProperty('--hue',[193,32,156,259,338,215][index%6])
 return badge
}
function people(list,key,rows,training=false){
 list.classList.add('deck-people')
 const track=switcher(list,key,rows,(row,i)=>{
  const heading=row.querySelector(training?'.hm-events-head':'strong')
  const name=heading.textContent.split(' · ')[0].split(' (')[0]
  const b=button('')
  b.append(person(name,i),el('span',null,name))
  const rank=row.textContent.match(/OVR\s+([\d?–-]+)/)
  if(rank)b.append(el('small',null,rank[1]))
  const known=Number(rank?.[1])
  if(known>0&&!training){
   const mark=el('div','deck-rating')
   mark.append(el('span',null,'OVR '+known),bar(known))
   heading.after(mark)
  }
  if(training){
   const stats=row.querySelector('.hm-kv-list')
   stats.classList.add('deck-skill')
   for(const line of stats.children){
    const value=line.querySelector('b').textContent
    if(/^\d+$/.test(value))line.append(bar(+value))
   }
   const field=row.querySelector('label')
   const xp=field.querySelector('span').textContent.match(/(\d+) \/ 100/)
   if(xp)field.querySelector('span').append(bar(+xp[1]))
   heading.after(field)
  }
  return b
 },'deck-names')
 const limit=key==='engineers'&&innerHeight<=370?2:3
 const refresh=paginate(track,key,limit,rows.length>limit)
 if(!training&&rows[0]?.querySelector('[data-scout-driver],[data-market-scout],[data-pt-head]'))recruit(list,key,rows,track,refresh)
}
function personnel(root,active){
 const training=root.querySelector('[data-training]')?.closest('.hm-grid-2')
 if(training){
  const crew=root.querySelector('[data-crew-mode]')?.closest('.hm-card')
  const tip=root.querySelector(':scope>.hm-ot-note')
  if(tip){const help=fold([tip],'Aturan latihan',active+'trainHelp');training.after(help)}
  if(crew){
   crew.classList.add('deck-crew')
   weekPlan(crew)
   tabs(crew,'crewPages',[crew,training],['Kru pit','Staf'])
   for(const line of all(crew,'.hm-kv-list>div').slice(0,3)){
    const n=parseFloat(line.querySelector('b').textContent)
    if(Number.isFinite(n))line.append(bar(n))
   }
  }
  people(training,active+'training',all(training,':scope>.hm-card'),true)
 }
 const list=root.querySelector('.hm-ot-market-row')?.closest('.hm-table-list')
 if(!list)return
 const rows=all(list,':scope>.hm-ot-market-row')
 if(!rows.length)return
 const group=root.querySelector('.hm-ot-toggle-on[data-scout-tier],.hm-ot-toggle-on[data-market-kind]')
 const key=active+(group?.dataset.scoutTier||group?.dataset.marketKind||'academy')
 const parent=list.closest('.hm-card')
 parent.classList.add('deck-market')
 people(list,key,rows)
 parent.addEventListener('click',e=>{
  if(e.target.closest('[data-neg-select]')){choices.set('contract',1);root.scrollTop=0}
 },true)
 if(!group){
  const loan=parent.querySelector(':scope>.hm-ot-note')
  if(loan)list.after(fold([loan],'Ketentuan pinjaman','loanHelp'))
 }
 const contract=parent.nextElementSibling
 if(group?.dataset.scoutTier&&contract?.classList.contains('hm-card')){
  const track=tabs(parent,'contract',[parent,contract],['Pencarian','Negosiasi'])
  contract.classList.add('deck-contract')
  const form=contract.querySelector('.hm-ot-form')
  if(form){
   const data=contract.querySelector('.hm-kv-list')
   const eligibility=all(data,':scope>div')
   const offer=contract.querySelector('.hm-ot-btn-row')
   const reason=form.querySelector('.hm-ot-note')
   if(reason)form.after(reason)
   const clause=form.querySelector('label:has([data-neg-field=exit])')
   if(clause)form.append(clause)
   for(const [i,line] of eligibility.entries())line.prepend(icon(['career','pit','team','clock','gear'][i]))
   if(offer)form.after(offer)
  }
  if(!contract.querySelector('button,select,input'))track.firstElementChild.click()
 }
}
function sponsor(root){
 const market=root.querySelector('.hm-ot-sponsor-grid')
 if(!market)return
 const offers=market.closest('.hm-card')
 const grid=offers.previousElementSibling
 const slots=grid?.firstElementChild,pr=grid?.lastElementChild
 if(!slots||!pr||slots===pr)return
 tabs(grid,'sponsorView',[slots,pr,offers],['Kontrak','Agenda PR · '+pr.querySelectorAll('[data-ob-resolve]').length/2,'Cari sponsor'])
 grid.remove()
 const list=slots.querySelector('.hm-table-list')
 list.classList.add('deck-split')
 switcher(list,'sponsorSlot',all(list,'.hm-row-card'),(row,i)=>{
  const b=button('')
  const trust=row.querySelector('.hm-ovr-pill')
  b.append(trust?ring(parseInt(trust.textContent)):icon('design'),el('span',null,['Title','Principal','Technical','Associate'][i]))
  if(!trust)b.append(el('small',null,'Kosong'))
  return b
 },'deck-slots')
 const tiers=all(market,'.hm-ot-sponsor-tier')
 market.classList.add('deck-offers')
 switcher(market,'tier',tiers,(_,i)=>button(['Title','Principal','Technical','Associate'][i]),'deck-tabs')
 for(const [i,tier] of tiers.entries()){
  const deals=all(tier,'.hm-ot-sponsor-card')
  const info=tier.querySelector(':scope>.hm-ot-note')
  const heading=tier.querySelector('.hm-ot-sponsor-tier-head')
  if(!deals.length)continue
  const group=el('div','deck-people')
  tier.append(group)
  group.append(...deals)
  const cards=switcher(group,'deals'+i,deals,deal=>{
   const b=button('')
   b.style.setProperty('--brand',deal.style.borderLeftColor)
   const terms=all(deal,':scope>small')
   const amounts=terms[0]?.textContent.match(/Upfront (\S+) · Per GP (\S+)/)
   if(amounts){
    const cash=el('div','deck-cash')
    for(const [i,label] of ['Di muka','Per GP'].entries()){
     const cell=el('div')
     cell.append(el('small',null,label),el('b',null,amounts[i+1]))
     cash.append(cell)
    }
    terms[0].before(cash)
    terms[0].textContent=terms[0].textContent.split(' · Upfront')[0]
    cash.append(terms[0])
   }
   b.append(el('span',null,deal.querySelector('strong').textContent),el('small',null,deal.classList.contains('locked')?'Terkunci':deal.querySelector('.hm-ot-sponsor-decal')?.textContent))
   return b
  },'deck-names deck-brands')
  paginate(cards,'deals'+i,3)
  if(heading)tier.append(heading)
  if(info)tier.append(info)
 }
}
function powertrain(root){
 const grid=root.querySelector(':scope>.hm-grid-2')
 const dyno=grid?.nextElementSibling
 if(!grid||grid.children.length!==2||!dyno?.classList.contains('hm-card'))return
 const [program,supply]=grid.children
 const pages=[program,supply,dyno],labels=['Program','Pasokan','Fasilitas']
 const axes=dyno.querySelector('[data-pt-field]')?.closest('.hm-table-list')
 const market=dyno.querySelector('[data-pt-head]')?.closest('.hm-table-list')
 if(axes&&market){
  const session=el('div','hm-card hm-sub-card deck-session')
  const team=el('div','hm-card hm-sub-card')
  const commands=axes.nextElementSibling
  session.append(commands,axes.previousElementSibling,axes)
  team.append(market.previousElementSibling,market)
  const manager=dyno.querySelector('[data-pt-head-release]')?.parentElement
  if(manager)team.append(manager.previousElementSibling,manager)
  else{
   const msg=all(dyno,'.hm-ot-note').find(x=>x.textContent.includes('Belum ada Head of Powertrain'))
   if(msg){msg.textContent='Rekrut Head of Powertrain di tab Rekrut agar bisa menjalankan sesi dyno.'; session.append(msg)}
  }
  for(const row of axes.children){
   const cell=row.firstElementChild
   const value=parseFloat(row.querySelector('.hm-ovr-pill').textContent)
   cell.after(bar(value))
   const tip=cell.querySelector('small')
   if(tip)row.append(tip)
  }
  people(market,'engineers',all(market,'.hm-row-card'))
  pages.push(session,team)
  labels.push('Sesi dyno','Rekrut')
 }
 tabs(grid,'powertrain',pages,labels)
 grid.remove()
 for(const card of [program,supply,dyno]){
  const stats=card.querySelector('.hm-kv-list')
  if(!stats)continue
  stats.classList.add('deck-metrics')
  for(const [i,line] of [...stats.children].entries())line.prepend(icon(['gear','factory','clock','wind','cpu','design','pit','events'][i%8]))
 }
}
export function submenus(root,active){
 root.classList.toggle('deck-active',!!root.querySelector(':scope>.hm-ot-subtabs'))
 const sub=root.querySelector('.hm-ot-subtab.active')?.dataset
 if(sub?.carsSub==='WAREHOUSE')warehouse(root)
 if(sub?.carsSub==='PU')powerUnits(root)
 if(sub?.carsSub==='POWERTRAIN')powertrain(root)
 if(active==='drivers'||active==='staff')personnel(root,active)
 if(active==='drivers'&&root.querySelector('.v-driver')){
  const pair=root.querySelector('.v-driver').parentElement
  const reserve=root.querySelector('[data-fp1-rookie]')?.closest('.hm-card')
  if(reserve)tabs(pair,'seats',[pair,reserve],['Line-up','Cadangan & FP1'])
 }
 if(sub?.finSub==='SPONSORS')sponsor(root)
}
function weekPlan(crew){
 const state=ensurePitCrewTrainingState(getCareerState())
 const days=['Sen','Sel','Rab','Kam','Jum','Sab','Min']
 const plan=state.mode==='MANUAL'?state.manualSchedule:state.effectiveSchedule
 const manual=crew.querySelector('[data-crew-day]')?.closest('.hm-kv-list')
 const calendar=el('div','deck-week')
 for(const [i,day] of days.entries()){
  const drill=plan[i]||'REST_RECOVERY'
  const cell=el('div',drill)
  const meta=PIT_CREW_DRILL_META[drill]
  cell.title=meta.name+' · '+meta.effect
  cell.append(el('b',null,day))
  const input=manual?.querySelector('[data-crew-day="'+i+'"]')
  if(input){
   input.setAttribute('aria-label',day)
   for(const opt of input.options){
    opt.title=opt.textContent
    opt.textContent=({REST_RECOVERY:'Rest',SPEED_DRILL:'Speed',CONSISTENCY_DRILL:'Stabil'})[opt.value]||opt.textContent
   }
   cell.append(input)
  }else{
   cell.append(icon(({REST_RECOVERY:'clock',SPEED_DRILL:'wind',CONSISTENCY_DRILL:'pit'})[drill]),el('span',null,({REST_RECOVERY:'Rest',SPEED_DRILL:'Speed',CONSISTENCY_DRILL:'Konsisten'})[drill]))
  }
  calendar.append(cell)
 }
 if(manual)manual.replaceWith(calendar)
 else{
  const note=all(crew,'.hm-ot-note').find(n=>n.textContent.startsWith('Jadwal efektif'))
  if(note)(note.closest("details")||note).replaceWith(calendar)
  else crew.append(calendar)
 }
}
