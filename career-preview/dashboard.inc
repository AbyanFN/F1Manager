import {buildMelbourneTrackProfile} from '../src/sim/melbourneGeometry'
import {CALENDAR_2026} from '../src/config/calendar2026'
const dash=document.createElement('div')
dash.id='dash'
document.body.append(dash)
let tab='Markas',circuit='',angle=0
const tabs={
 Markas:'M3 11L12 3L21 11V21H15V14H9V21H3Z',
 Garasi:'M3 12L6 5H18L21 12V20H17V18H7V20H3ZM3 12H21M6 15H8M16 15H18',
 Tim:'M4 21Q4 13 12 13T20 21M12 3A4 4 0 1 0 12.1 3',
 Kalender:'M3 5H21V21H3ZM3 10H21M7 3V7M17 3V7M7 15H10M14 15H17',
 Balapan:'M4 22V3Q8 1 13 4T21 4V15Q17 17 12 14T4 14M10 4V13M16 6V15M4 8L21 10'
}
function mapSvg(){
 if(!circuit){
 const points=buildMelbourneTrackProfile().curve.getSpacedPoints(180)
 const box=new T.Box3().setFromPoints(points)
 const size=box.getSize(new T.Vector3())
 circuit=`<svg class="track" viewBox="${box.min.x-70} ${box.min.z-70} ${size.x+140} ${size.z+140}"><polyline points="${points.map(p=>p.x+','+p.z).join(' ')}" stroke="white" stroke-linejoin="round" fill="none" stroke-width="35"/><circle cx="${points[11].x}" cy="${points[11].z}" r="58" fill="#ff642c"/></svg>`
 }
 return circuit
}
function dashboard(){
 document.body.dataset.page='hub'
 avatar()
 const portraitHtml=$('#portrait').innerHTML
 const rating=custom?70:team.rating
 const budget=(custom?25:team.startingBalanceUsd/1e6).toFixed(1)
 const goal=custom?'Raih poin pertama':team.objectiveText
 const people=custom?['Ardi Putra','Leo Costa']:team.driverIds.map(v=>v.replaceAll('_',' '))
 const studio=`<div class="studio"><div class="watermark">${custom?'12':team.short}</div><div class="model"></div><div class="studioName"><small>2026 &nbsp; / &nbsp; ${custom?'TIM BARU':'KONSTRUKTOR'}</small><h2>${escape(name)}</h2></div></div>`
 const track=`<button class="gp" data-tab="Balapan"><small>RONDE 01 / 24 · 6–8 MAR</small><h2>Melbourne</h2>${mapSvg()}<div>Albert Park &nbsp; · &nbsp; 58 lap</div></button>`
 const stat=(title,value)=>`<div class="meter">${title} <b>${value}</b><i style="--score:${value}%"></i></div>`
 const panel=(title,body)=>`<div class="panel"><small>${title}</small>${body}</div>`
 let content=''
 if(tab==='Markas')content=studio+`<div class="side">${track}<button class="objective" data-tab="Tim"><small>Target musim</small><strong>${escape(goal)} ›</strong></button></div>`
 if(tab==='Garasi')content=studio+panel('Spesifikasi mobil',stat('Rating mobil',rating)+line('Mesin',custom?'Customer':team.powerUnit)+'<button id="turnCar">Putar mobil &nbsp; ↻</button>')
 if(tab==='Tim')content=`<div class="panel principal">${portraitHtml}<div><small>Team Principal</small><h2>${escape(player)}</h2>${escape(country)}<br>${escape(name)}</div></div>`+panel('Skuad 2026',people.map((p,i)=>line('Mobil 0'+(i+1),p)).join('')+stat('Reputasi',custom?45:team.reputation))
 if(tab==='Kalender')content=`<div class="schedule">${CALENDAR_2026.map(r=>`<div><small>R${String(r.round).padStart(2,'0')}</small><strong>${escape(r.location)}</strong>${escape(r.dates)}</div>`).join('')}</div>`
 if(tab==='Balapan')content=track+panel('GP Australia · Jadwal',line('Jumat','Latihan 1 & 2')+line('Sabtu','Latihan 3 & Kualifikasi')+line('Minggu','Balapan · 58 lap'))
 dash.innerHTML=`<div class="bar"><button id="leave">‹ &nbsp; ${stack.length?'Kembali':'Karier baru'}</button><div class="identity">${portraitHtml}<strong>${escape(player)}</strong></div><small>DEMO &nbsp; / &nbsp; 2026</small><b>$${budget}M</b></div>
 <div class="workspace">${content}</div>
 <nav>${Object.entries(tabs).map(([key,path])=>`<button data-tab="${key}" aria-pressed="${tab===key}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>${key}</button>`).join('')}</nav>`
 const model=$('.model')
 if(model)model.append(canvas)
 canvas.hidden=!model||!car
 if(car){
 car.root.rotation.y=tab==='Garasi'?angle:0
 const code=custom?name.slice(0,10):team.short
 car.setSponsors({sidepodText:code,rearWingText:code,noseText:'26',textColor:'#ffffff'})
 }
 paint()
}
window.addEventListener('resize',draw)
function openDemo(){
 pick(teams[0]);custom=edited=false;player='Alex Pratama';country='Indonesia';tab='Markas';page='hub';render()
}
