import {el,icon} from './visuals.js'
const all=(root,sel)=>[...root.querySelectorAll(sel)]
const btn=(label,fn,cls='pit-btn')=>{
 const b=el('button',cls,label)
 b.type='button'
 b.onclick=fn
 return b
}
function popup(parent,title,nodes=[]){
 const dialog=el('dialog','pit-dialog')
 const top=el('header')
 top.append(el('strong',null,title),btn('Tutup ×',()=>dialog.close()))
 const content=el('section')
 content.append(...nodes)
 dialog.append(top,content)
 parent.append(dialog)
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
 return {content,dialog,open:()=>dialog.showModal()}
}
function meter(label,value,max=100){
 const cell=el('div','pit-meter')
 cell.append(el('small',null,label),el('b',null,value))
 if(/^\d+$/.test(value)){
  const p=el('progress')
  p.max=max;p.value=Number(value)
  cell.append(p)
 }
 return cell
}
function info(parent,title,nodes){
 const box=popup(parent,title,nodes)
 return btn(title+'  ↗',box.open)
}
const saved=new Map(),sorts=new Map(),driverSnapshots=new Map()
export function recruit(list,key,rows,track,refresh){
 const card=list.closest('.hm-card')
 card.classList.add('pit-recruit')
 const driver=!!rows[0].querySelector('[data-scout-driver]')
 const lead=!!rows[0].querySelector('[data-pt-head]')
 if(lead)card.classList.add('pit-lead')
 const group=driver?'driver':key
 const stars=saved.get(group)||new Set()
 saved.set(group,stars)
 const tools=el('div','pit-tools')
 const compare=popup(card,'Bandingkan kandidat')
 const sort=el('select')
 sort.setAttribute('aria-label','Urutkan kandidat')
 const labels=['Urutan awal','OVR tertinggi',driver?'Potensi tertinggi':lead?'Dyno terbaik':'Gaji terendah','Nama A–Z','★ Favorit']
 labels.forEach((text,i)=>sort.add(new Option(text,i)))
 sort.value=sorts.get(key)||'0'
 const pins=btn('',show)
 const head=card.querySelector('.hm-events-head')
 const status=head.textContent.split(' · ').slice(1).join(' · ')
 head.replaceChildren(tools)
 tools.append(el('span',null,status||'Head of Powertrain'),sort,pins)
 const filters=card.querySelector(':scope>.hm-ot-btn-row')
 if(filters&&!lead){
  const choices=all(filters,'button')
  const filter=el('select','pit-filter')
  filter.setAttribute('aria-label',driver?'Seri':'Jenis engineer')
  choices.forEach((b,i)=>filter.add(new Option(b.textContent,i,false,b.classList.contains('hm-ot-toggle-on'))))
  filter.onchange=()=>choices[+filter.value].click()
  tools.prepend(filter)
  filters.classList.add('pit-filters')
 }
 const candidates=rows.map((row,i)=>{
  const b=track.children[i],data=row.firstElementChild
  const name=b.querySelector('span:nth-child(2)').textContent
  const id=row.querySelector('[data-scout-driver],[data-market-scout],[data-pt-head]').getAttribute(driver?'data-scout-driver':lead?'data-pt-head':'data-market-scout')
  const details=all(data,':scope>small')
  const source=details.map(x=>x.textContent).join(' · ')
  b.dataset.keywords=data.querySelector('strong').textContent+' '+details[0]?.textContent
  const score=source.match(/OVR\s+([^ ·]+)/)?.[1]||'??'
  const alt=driver?source.match(/Potential ([^ ·]+)/)?.[1]:lead?source.match(/Dyno (\d+)/)?.[1]:source.match(/Base \$(\d+\.?\d*)/)?.[1]
  const rating=el('div','pit-pair')
  const second=driver?'Potensi':lead?'Dyno':'Gaji dasar'
  const value=alt&&!driver&&!lead?'$'+alt+'M':alt||'—'
  const stats=()=>[meter('OVR',score),meter(second,value)]
  rating.append(...stats())
  data.querySelector('.deck-rating')?.remove()
  const star=btn('',()=>{
   if(stars.has(id))stars.delete(id)
   else if(stars.size<3)stars.add(id)
   else {show();return}
   update()
   if(sort.value==='4')order()
  },'pit-star')
  star.setAttribute('aria-label','Favorit '+name)
  const heading=data.querySelector('strong')
  heading.before(star)
  if(driver){
   details[1]?.replaceWith(rating)
   if(details[1]?.classList.contains('hm-ot-fog'))rating.title=details[1].textContent
  }else if(lead){
   const axes=details[1]?.textContent.matchAll(/([A-Za-z]+) (\d+)/g)
   const bars=el('div','pit-axes')
   for(const pair of axes||[])bars.append(meter(pair[1],pair[2]))
   if(bars.childElementCount===5)details[1].replaceWith(bars)
  }else{
   const field=data.querySelector('label')
   if(field){
    const extra=details.slice(2)
    const line=el('div','pit-offer')
    line.append(field)
    const finance=details[1]
    if(finance&&alt){
     const buyout=source.match(/Buyout (\S+)/)?.[1]
     const leave=source.match(/Gardening Leave (\d+d)/)?.[1]
     const amounts=el('div','pit-money')
     for(const value of ['Gaji $'+alt+'M',buyout?'Buyout '+buyout:'',leave?'Jeda '+leave:'']){
      if(value)amounts.append(el('span',null,value))
     }
     finance.before(amounts)
     extra.unshift(finance)
    }
    if(extra.length)line.append(info(card,'Detail',extra))
    data.append(line)
   }
  }
  const subtitle=details[0]?.textContent
  if(driver)driverSnapshots.set(id,{name,subtitle,score,value})
  return {b,id,name,star,i,stats,score,alt,source,subtitle}
 })
 function update(){
  pins.textContent='★ '+stars.size+'/3 · Bandingkan'
  for(const c of candidates){
   const on=stars.has(c.id)
   c.star.textContent=on?'★':'☆'
   c.star.setAttribute('aria-pressed',on)
   c.b.classList.toggle('pit-saved',on)
  }
 }
 function order(reset=true){
  sorts.set(key,sort.value)
  const numeric=v=>/^\d+(\.\d+)?$/.test(v)?Number(v):-1
  const sorted=[...candidates].sort((a,b)=>{
   switch(sort.value){
    case '1':return numeric(b.score)-numeric(a.score)
    case '2':return (driver||lead?1:-1)*(numeric(b.alt)-numeric(a.alt))
    case '3':return a.name.localeCompare(b.name)
    case '4':return Number(stars.has(b.id))-Number(stars.has(a.id))
    default:return a.i-b.i
   }
  })
  track.append(...sorted.map(c=>c.b))
  if(reset)refresh()
  else if(sort.value!=='0')refresh(sorted.findIndex(c=>c.b.getAttribute('aria-pressed')==='true'))
 }
 function show(){
  const grid=el('div','pit-compare')
  compare.content.replaceChildren(grid)
  for(const id of stars){
   const c=candidates.find(x=>x.id===id)
   const box=el('article')
   if(c){
    box.append(el('strong',null,c.name),el('small',null,c.subtitle),...c.stats())
    if(!driver&&!lead)box.append(el('small',null,c.source.split('Buyout ').slice(1).map(s=>'Buyout '+s.split(' · ').slice(0,2).join(' · ')).join('')))
    box.append(btn('Pilih',()=>{
     compare.dialog.close()
     const field=list.querySelector('input[type=search]')
     if(field){field.value='';field.dispatchEvent(new Event('input'))}
     refresh([...track.children].indexOf(c.b));c.b.click()
    }))
   }else{
    const snapshot=driverSnapshots.get(id)
    if(snapshot)box.append(el('strong',null,snapshot.name),el('small',null,snapshot.subtitle),meter('OVR',snapshot.score),meter('Potensi',snapshot.value))
    box.append(el('span',null,'Di luar filter · buka ALL'))
   }
   box.append(btn('★ Lepas',()=>{stars.delete(id);update();if(sort.value==='4')order();show()}))
   grid.append(box)
  }
  grid.style.gridTemplateColumns='repeat('+Math.max(1,stars.size)+',minmax(0,1fr))'
  if(!stars.size)compare.content.append(el('p',null,'Ketuk ☆ di profil untuk membandingkan hingga tiga kandidat.'))
  if(!compare.dialog.open)compare.open()
 }
 sort.onchange=()=>order()
 update();order(false)
}
function units(root){
 const grid=root.querySelector('.deck-engine')
 if(!grid)return
 for(const [i,card] of [...grid.children].entries()){
  card.style.setProperty('--paint',i?'#53d9ff':'#ff8652')
  const head=card.querySelector('.hm-events-head')
  head.prepend(icon('pit'))
  const inventory=all(card,'.deck-unit>.hm-row-card').map(r=>el('div',null,r.querySelector('strong').textContent+' · '+r.querySelector('small').textContent))
  const inventoryButton=info(card,'Stok',inventory)
  inventoryButton.classList.add('pit-inventory')
  head.append(inventoryButton)
  for(const row of all(card,'.deck-unit>.hm-row-card')){
   const select=row.querySelector('select')
   const rack=el('div','pit-rack')
   for(const [j,opt] of [...select.options].entries()){
    const value=parseInt(opt.textContent.split(' · ')[1])
    const b=btn('',()=>{
     select.value=opt.value
     select.dispatchEvent(new Event('change',{bubbles:true}))
    })
    b.title=opt.textContent
    b.setAttribute('aria-pressed',opt.selected)
    b.append(el('small',null,(opt.selected?'✓ ':'')+'#'+(j+1)+(opt.textContent.includes('EXTRA')?'+':'')),el('b',null,value+'%'))
    b.style.setProperty('--health',value+'%')
    rack.append(b)
   }
   row.firstElementChild.after(rack)
   const buy=row.querySelector('[data-pu-buy]')
   buy.textContent=buy.textContent.replace('BUY EXTRA','+ Unit')
  }
 }
}
function power(root){
 const release=root.querySelector('[data-pt-head-release]')?.parentElement
 if(release){
  const lead=release.closest('.pit-lead')
  if(lead){
   const label=lead.querySelector('.pit-tools>span')
   label.replaceWith(info(lead,'Kepala aktif',[release.previousElementSibling,release]))
  }
 }
 const stats=all(root,'.deck-metrics')
 for(const [i,grid] of stats.entries()){
  const card=grid.parentElement
  card.classList.add('pit-engine')
  const rows=[...grid.children]
  const name=card.querySelector('.hm-events-head')
  const labels=['Program','Pasokan','Dyno Centre']
  const detail=info(card,labels[i]+' · Detail',[name,grid,...all(card,':scope>details,:scope>.hm-ot-note')])
  const panel=el('div','pit-panel')
  const art=el('div','pit-art')
  art.innerHTML='<svg viewBox="0 0 240 120" fill="#223953" stroke="#8cb1ce" stroke-width="2" stroke-linejoin="round"><path d="M6 107H234M37 95V43H202V95L177 107H58Z"/><path d="M70 51L48 12H191L170 51" fill="#162639"/><path d="M58 6H181V29H58Z" stroke="#ff9756" fill="#ae4925"/><path d="M72 17H167M63 35H177M61 92H181" stroke="#fff" stroke-width="3"/>'+[0,1,2,3,4,5].map(j=>'<g transform="translate('+(54+22*j)+' 0)"><path d="M0 24V41L9 51V78H22V48L13 37V24Z" fill="#496889"/><path d="M4 28V38L15 50V74" fill="none"/></g>').join('')+'<path d="M28 63H54M184 63H214" stroke-width="14"/>'+[30,210].map(x=>'<circle cx="'+x+'" cy="78" r="23" fill="#0c1729"/><circle cx="'+x+'" cy="78" r="14" stroke="#60dbc7" stroke-width="5"/>').join('')+'</svg>'
  const read=n=>rows[n]?.querySelector('b')?.textContent||''
  art.append(el('strong',null,i===0?read(1):i===1?'Customer PU':read(0)))
  if(i===2){
   const level=Number(read(0).match(/\d+/)?.[0])
   const rank=el('div','pit-level')
   for(let j=1;j<=5;j++)rank.append(el('span',j<=level?'on':'',j))
   art.append(rank)
  }
  const stack=el('div','pit-stack')
  for(const j of [[3,4,5,6],[0,1,2],[2,1,4]][i]){
   if(!rows[j])continue
   const line=el('div')
   line.append(icon(['gear','wind','cpu','clock'][stack.children.length]),el('span',null,rows[j].querySelector('span').textContent),el('b',null,read(j)))
   stack.append(line)
  }
  panel.append(art,stack)
  card.prepend(panel)
  const actions=card.querySelector(':scope>.hm-ot-btn-row')||el('div','hm-ot-btn-row')
  for(const b of all(actions,'[data-pt-mode]'))b.textContent=(b.dataset.ptMode==='CUSTOMER_PU'?'Sewa':'In-house')+' musim depan'
  actions.prepend(detail)
  panel.after(actions)
  if(i===1&&card.querySelector(':scope>.hm-table-list'))panel.after(card.querySelector(':scope>.hm-table-list'))
 }
 for(const [i,row] of all(root,'.deck-session .hm-row-card').entries()){
  row.querySelector('strong').prepend(icon(['gear','cpu','wind','clock'][i]))
  const input=row.querySelector('input')
  const slider=el('input')
  slider.disabled=input.disabled
  slider.type='range';slider.min=input.min||0;slider.max=input.max||60;slider.step=input.step||1;slider.value=input.value
  slider.setAttribute('aria-label',row.querySelector('strong').textContent)
  slider.oninput=()=>{input.value=slider.value;input.dispatchEvent(new Event('input',{bubbles:true}))}
  slider.onchange=()=>input.dispatchEvent(new Event('change',{bubbles:true}))
  input.oninput=()=>slider.value=input.value
  input.closest('.hm-row-right').before(slider)
 }
 const session=root.querySelector('.deck-session')
 if(session){
  const help=all(session,':scope>.hm-ot-note,.hm-row-card>small,:scope>.hm-events-head')
  if(help.length){
   const notes=el('div','pit-notes')
   for(const node of help){
    const title=node.closest('.hm-row-card')?.querySelector('strong')
    if(title)notes.append(el('b',null,title.textContent))
    notes.append(node)
   }
   session.querySelector(':scope>.hm-ot-btn-row').append(info(session,'Info dyno',[notes]))
  }
 }
}
function drivers(root){
 for(const card of all(root,'.v-driver')){
  const profile=card.querySelector('.v-contract')
  const actions=el('div','pit-actions')
  const name=card.querySelector('h3').textContent
  const facts=el('div','pit-facts')
  facts.append(...all(profile,':scope>div'))
  profile.remove()
  actions.append(info(card,'Profil & kontrak',[facts]))
  const demand=card.querySelector('.hm-demand-box')
  if(demand)actions.append(info(card,'★ Permintaan',[demand]))
  card.append(actions)
  const rating=card.querySelector('.hm-ovr-pill')
  const values=rating.textContent.match(/OVR (\d+) · Potential (\d+) · (.*) \((\d+)%\)/)
  if(values){
   const bar=el('div','pit-driver-stats')
   bar.setAttribute('aria-label',name)
   bar.append(meter('OVR',values[1]),meter('Potensi',values[2]),meter(values[3],values[4]))
   rating.replaceWith(bar)
  }
 }
 const reserve=root.querySelector('[data-fp1-rookie]')?.closest('.hm-card')
 if(reserve){
  reserve.classList.add('pit-reserve')
  reserve.querySelector('.hm-events-head').textContent='Reserve · FP1'
  const count=reserve.querySelector('.hm-kv-list').children[3]?.querySelector('b')
  if(count){
   for(const match of count.textContent.matchAll(/Car (\d) (\d)\/(\d)/g))count.parentNode.append(meter('C'+match[1],match[2],+match[3]))
  }
 }
 for(const row of all(root,'.deck-market:not(.pit-recruit) .hm-ot-market-row')){
  const data=row.firstElementChild
  const summary=data.querySelector('small')
  const licence=data.querySelector('.hm-ot-progress+small')
  const scores=summary?.textContent.match(/OVR (\d+) \/ Pot (\d+)/)
  const points=licence?.textContent.match(/(\d+)\/40/)
  if(scores&&points){
   data.querySelector('.deck-rating')?.remove()
   const band=el('div','pit-driver-stats')
   band.append(meter('OVR',scores[1]),meter('Potensi',scores[2]),meter('FIA / 40',points[1],40))
   summary.textContent=summary.textContent.split(' · OVR')[0]
   summary.after(band)
   data.querySelector('.hm-ot-progress').remove()
   licence.textContent=licence.textContent.split(' · ').slice(1).join(' · ')
  }
  for(const action of all(row,'[data-academy-promote]'))action.textContent=action.textContent.replace('PROMOTE','↑')
 }
 for(const card of all(root,'.deck-people>.hm-card:has(.deck-skill)')){
  card.classList.add('pit-training')
  const stats=card.querySelector('.deck-skill')
  const axes=all(stats,'progress')
  if(axes.length>=3){
   const plot=el('div','pit-radar')
   const points=f=>axes.map((axis,i)=>{
    const angle=2*Math.PI*i/axes.length
    return [60+52*f(axis)*Math.sin(angle),60-52*f(axis)*Math.cos(angle)].join(',')
   }).join(' ')
   plot.innerHTML='<svg viewBox="0 0 120 120" aria-label="Profil skill">'+[1,.75,.5,.25].map(n=>'<polygon fill="none" stroke="#40546c" points="'+points(()=>n)+'"/>').join('')+'<polygon stroke="#54e3d1" stroke-width="2" fill="#5edde84a" points="'+points(a=>a.position)+'"/></svg>'
   stats.prepend(plot)
  }
 }
 const deal=root.querySelector('.deck-contract')
 if(deal?.querySelector('.hm-ot-form')){
  const title=deal.querySelector('.hm-events-head')
  const kv=deal.querySelector('.hm-kv-list')
  const note=all(deal,':scope>.hm-ot-note,:scope>.v-fold')
  const salary=kv.children[3]?.querySelector('b')?.textContent
  title.textContent=title.textContent.split(' · ').pop()
  title.append(el('span',null,'Target '+(salary||'—')),info(deal,'Syarat & riwayat',[kv,...note]))
  const tabs=deal.parentElement.querySelector('.deck-tabs')
  tabs.classList.add('pit-links')
  const [back,forward]=tabs.children
  title.prepend(btn('‹ Cari',()=>back.click()))
  root.querySelector('.pit-tools').append(btn('Tawaran ›',()=>forward.click()))
  const exit=deal.querySelector('[data-neg-field=exit]')?.parentElement
  if(exit)exit.classList.add('pit-exit')
 }
}
let lastNotice='',lastView=''
export function garage(root,active){
 const sub=root.querySelector('.hm-ot-subtab.active')?.dataset
 const type=sub?.carsSub
 if(!['WAREHOUSE','PU','POWERTRAIN'].includes(type)&&active!=='drivers'&&!root.querySelector('.pit-recruit'))return
 root.querySelector('.hm-ot-subtabs')?.classList.add('pit-view')
 const notice=root.querySelector(':scope>.hm-ot-notice')
 if(notice){
  const wrapper=el('div','deck-wrap pit-flash')
  const summary=el('details')
  const line=el('summary',null,notice.textContent.trim())
  const view=type||sub?.driversSub||active
  if(lastNotice===notice.textContent&&lastView!==view)root.append(wrapper)
  else{notice.before(wrapper);lastView=view;lastNotice=notice.textContent}
  wrapper.append(summary)
  summary.append(line,notice)
  summary.ontoggle=()=>{line.textContent=summary.open?'Tutup pesan':notice.textContent.trim()}
 }
 if(type==='PU')units(root)
 if(type==='POWERTRAIN')power(root)
 if(active==='drivers')drivers(root)
 if(type==='WAREHOUSE'){
  const caption=root.querySelector('.deck-caption')
  if(caption){
   const track=root.querySelector('.deck-tabs')
   track.append(caption)
   caption.prepend(icon('factory'))
  }
 }
 for(const [i,b] of all(root,'.deck-tabs button').entries()){
  b.prepend(icon((type==='POWERTRAIN'?['gear','pit','factory','cpu','team']:type==='WAREHOUSE'?['factory','clock']:['team','design'])[i]))
 }
}
