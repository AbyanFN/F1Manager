import '../src/ui/landscape'
import * as T from 'three'
import {createF1Car2026} from '../src/scene/f1Car2026'
import {TEAMS_DATABASE as teams} from '../src/data/teamsDatabase'
const $=s=>document.querySelector(s), canvas=$('canvas'), scene=new T.Scene(), camera=new T.OrthographicCamera()
let renderer,car
try {
 renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 car=createF1Car2026()
 scene.add(car.root,new T.HemisphereLight(0xffffff,0x99aacc,1.75))
 for(const [x,y,z] of [[-4,7,4],[3,3,-4]]){
  const light=new T.DirectionalLight(0xffffff,2.2)
  light.position.set(x,y,z);scene.add(light)
 }
 camera.position.set(-7,3.5,5);camera.lookAt(0,.43,0)
} catch {canvas.hidden=true}
function draw(){
 if(!car||canvas.hidden)return
 const w=canvas.clientWidth,h=canvas.clientHeight
 if(!w||!h)return
 const r=Math.max(w<490?2.98:3.27,1.63*w/h)
 Object.assign(camera,{left:-r,right:r,top:r*h/w,bottom:-r*h/w})
 camera.updateProjectionMatrix()
 renderer.setSize(w,h,false);renderer.render(scene,camera)
}
new ResizeObserver(draw).observe($('aside'))
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
let page='login',stack=[],team=teams[0],custom=false,account='',player='',country='Indonesia',face=0,name='',color='',edited=false
const button=(id,title,sub='',primary=false)=>`<button id="${id}" class="${primary?'go':''}"><div>${title}${sub?`<span>${sub}</span>`:''}</div><b>→</b></button>`
const go=(id,title)=>button(id,title,'',true)
const line=(a,b)=>`<div class="line">${a}<strong>${escape(b)}</strong></div>`
const field=(id,label,value,placeholder)=>`<label>${label}<input id="${id}" maxlength="28" value="${escape(value)}" placeholder="${placeholder}" required pattern=".*\\S.*"></label>`
function show(next){stack.push(page);page=next;render();window.scrollTo(0,0)}
function pick(t){team=t;name=t.name;color=t.livery.primary;edited=false}
function paint(){
 const studio=['login','mode','signin'].includes(page)
 const paint=studio?'#ff642c':color
 document.body.style.setProperty('--paint',studio||custom||edited?paint:team.color)
 car?.setLivery(studio||custom||edited?{primary:paint,secondary:paint,accent:'#fbfbff'}:team.livery)
 $('#caption').textContent=studio?'GP–26   /   Launch Edition':page==='profile'?'Team Principal':name
 draw()
}
function avatar(){
 const skin=['#cb8055','#f0b689','#884b33','#d9976b'][face]
 const hair=['#181a22','#713f28','#19171a','#23212b'][face]
 $('#portrait').innerHTML=`<svg viewBox="0 0 300 300" width="100%" height="100%">
 ${face%2?'<rect x="73" y="18" width="154" height="210" rx="72" fill="'+hair+'"/>':''}
 <path fill="#222b3b" d="M12 300L23 240Q27 214 121 193H179Q273 214 277 240L288 300Z"/>
 <path fill="${skin}" d="M119 152H181V209L150 236L119 209Z"/>
 <rect x="88" y="36" width="124" height="151" rx="60" fill="${skin}"/>
 <path fill="${hair}" d="${['M84 99L79 39L108 43L173 10L218 35L211 103L189 61L109 78Z','M81 109Q123 78 139 49L215 100Q226 8 139 16Q72 24 81 109','M86 90Q59 48 91 40Q92 13 122 22Q150 -2 177 19Q232 17 215 91L193 64H108Z','M85 110L82 59Q116 -22 201 32L218 100L171 52Z'][face]}"/>
 <path stroke="#35242a" stroke-width="6" stroke-linecap="round" d="M110 93h21m38 0h21M119 108v6m62 -6v6"/>
 <path stroke="#522e2a" fill="none" stroke-width="4" d="M134 148q16 10 32 0"/>
 <path stroke="${color}" stroke-width="11" fill="none" d="M28 235L103 209L150 246L197 209L272 235M190 264h40"/>
 </svg>`
}
function liveries(){
 return '<div class="liveries">'+teams.map((t,i)=>`<button type="button" data-pick="${i}" aria-label="${escape(t.name)}" aria-pressed="${t===team}"><i style="background:linear-gradient(115deg,${t.livery.primary} 54%,${t.livery.secondary} 54% 79%,${t.livery.accent} 79%)"></i>${t.short}</button>`).join('')+'</div>'
}
function palette(){
 return '<div class="palette">'+['#ff642c','#ee203d','#ffd128','#00bb89','#2288ff','#a453ff','#ecf2ff'].map(hex=>`<button data-paint="${hex}" aria-label="Warna ${hex}" style="--swatch:${hex}"></button>`).join('')+'</div>'
}
let cachedCar='',pictureUrl='',angle=0
function picture(t){
 if(!car)return ''
 const key=JSON.stringify([t.short,t.livery,angle])
 if(cachedCar!==key){
  car.root.rotation.y=angle
  car.setLivery(t.livery)
  car.setSponsors({sidepodText:t.short,rearWingText:t.short,noseText:'26',textColor:'#ffffff'})
  renderer.setSize(760,370,false)
  Object.assign(camera,{left:-3.05,right:3.05,top:1.48,bottom:-1.48})
  camera.updateProjectionMatrix()
  renderer.render(scene,camera)
  pictureUrl=canvas.toDataURL()
  cachedCar=key
 }
 return pictureUrl
}
function dashboard(fresh=true){
 avatar()
 const frame=document.createElement('iframe')
 frame.title='Team Principal · Mobile preview'
 frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;background:#0c1019;z-index:99'
 frame.launch={team:team.short,player,country,custom,edited,name,color,fresh,picture,turn(delta){angle+=delta},avatar:$('#portrait svg'),leave(){
  frame.remove()
  for(const el of document.querySelectorAll('header,main,footer'))el.inert=false
  page=stack.pop()||'login'
  render()
 }}
 frame.srcdoc=new TextDecoder().decode(Uint8Array.from(atob(__GAME_HTML__),ch=>ch.charCodeAt(0)))
 for(const el of document.querySelectorAll('header,main,footer'))el.inert=true
 document.body.append(frame)
}
function openDemo(){
 pick(teams[0]);custom=edited=false;player='Alex Pratama';country='Indonesia';page='hub';dashboard(false)
}

function render(){
 if(page==='hub'){dashboard();return}
 $('aside').append(canvas)

 if(car)car.root.rotation.y=0

 $('section').scrollTop=0
 let title,desc,body,step
 switch(page){
 case 'login':
 step=0;title='Masuk ke <br>paddock';desc='Pimpin tim Formula 1 sebagai Team Principal baru di musim 2026.'
 body=go('openGame','Lihat menu utama')+button('signin','Masuk dengan profil')+button('guest','Lanjut sebagai tamu');break
 case 'signin':
 step=0;title='Profil lokal';desc='Simulasi sign in tanpa kata sandi. Profil hanya berlaku selama preview ini dibuka.'
 body=field('account','Nama pengguna',account,'Misalnya, racer26')+go('mode','Masuk');break
 case 'mode':
 step=1;title='Jalur karier';desc='Selamat datang, '+escape(account)+'. Bagaimana kamu ingin memulai musim ini?'
 body=button('teams','Pimpin tim yang ada','Pilih satu dari 11 tim. Identitas tim bisa diubah.')+button('new','Buat tim sendiri','Tentukan nama dan warna mobil dari awal.');break
 case 'teams':
 step=2;title='Pilih tim';desc='Edit nama dan warna tanpa mengubah pembalap atau performa.'
 body=liveries()+'<label>Konstruktor<select id="team">'+teams.map((t,i)=>`<option value="${i}" ${t===team?'selected':''}>${escape(t.name)}</option>`).join('')+'</select></label>'+line('Markas',team.base)+line('Rating mobil',team.rating+' / 100')+line('Target',team.objectiveText)+go('use','Pakai langsung')+button('edit','Edit identitas');break
 case 'edit':
 step=2;title=custom?'Tim baru':'Edit tim';desc='Pilih warna utama untuk melihatnya di mobil.'
 body=field('name','Nama tim',name,'Contoh, Garuda Racing')+'<label>Warna utama<input id="color" type="color" value="'+color+'"></label>'+palette()+go('profile','Lanjut ke karakter');break
 case 'profile':
 step=3;title='Karakter';desc='Inilah sosok yang akan memimpin '+escape(name)+'.'
 body=field('player','Nama Team Principal',player,'Nama karakter')+field('country','Kebangsaan',country,'Negara')+button('face','Ganti wajah · '+(face+1)+' / 4')+go('review','Tinjau karier');break
 case 'review':
 step=4;title='Siap mulai?';desc='Periksa pilihanmu sebelum masuk ke markas.'
 body=line('Tim',name)+line('Asal tim',custom?'Tim baru':team.name)+line('Principal',player)+line('Kebangsaan',country)+go('hub','Mulai karier')+button('change','Ubah tim');break
 }
 const labels=['Sign in','Mode','Tim','Principal','Konfirmasi','Markas']
 $('#steps').textContent=step>0&&step<5?'0'+step+' / 04  ·  '+labels[step]:labels[step]
 $('#back').style.visibility=stack.length&&page!=='hub'?'visible':'hidden'
 $('section').innerHTML=`<small>// ${step===5?'Menu utama':step?'Karier baru':'Musim 2026'}</small><h1>${title}<em>.</em></h1><p>${desc}</p>${body}`
 canvas.hidden=!car||page==='profile'
 $('#portrait').hidden=page!=='profile'
 document.body.dataset.page=page
 $('#steps').style.setProperty('--progress',step>0&&step<5?step*25+'%':'0%')
 if(page==='profile')avatar()
 paint()
}
document.oninput=e=>{
 const input=e.target,v=input.value
 if(input.id==='team'){pick(teams[+v]);render();return}
 if(input.id==='name')name=v
 if(input.id==='color')color=v
 if(input.id==='player')player=v
 if(input.id==='country')country=v
 if(input.id==='account')account=v
 paint()
}
document.onclick=e=>{
 const btn=e.target.closest('button')
 if(btn?.dataset.pick!==undefined){pick(teams[+btn.dataset.pick]);render();return}
 if(btn?.dataset.paint){color=btn.dataset.paint;$('#color').value=color;paint();return}
 const id=btn?.id
 if(!id)return
 if(id==='openGame'){stack=['login'];openDemo();return}
 if(id==='back'||id==='return'){page=stack.pop();if(page==='teams')pick(team);render();return}
 if(id==='restart'){stack=[];page='login';player=account='';country='Indonesia';face=0;pick(teams[0]);render();return}
 if(id==='face'){face=(face+1)%4;render();return}
 if(id==='change'){stack=['login'];show('mode');return}
 for(const input of document.querySelectorAll('input'))if(!input.reportValidity())return
 if(id==='guest'){account='Tamu';show('mode');return}
 if(id==='teams'){custom=false;pick(team)}

 if(id==='use'){pick(team);show('profile');return}
 if(id==='new'){custom=true;name='';color='#ff642c';show('edit');return}
 if(id==='edit'){edited=true}
 show(id)
}
document.onkeydown=e=>{if(e.key==='Enter'&&e.target.type==='text')$('.go').click()}
if(document.body.hasAttribute('data-demo'))openDemo();else{pick(team);render()}

