let cachedCar='',pictureUrl=''
function picture(t){
 if(!car)return ''
 const key=JSON.stringify([t.short,t.livery])
 if(cachedCar!==key){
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
 frame.launch={team:team.short,player,country,custom,edited,name,color,fresh,picture,avatar:$('#portrait svg'),leave(){
  frame.remove()
  for(const el of document.querySelectorAll('header,main,footer'))el.inert=false
  page=stack.pop()||'login'
  render()
 }}
 frame.srcdoc=__GAME_HTML__
 for(const el of document.querySelectorAll('header,main,footer'))el.inert=true
 document.body.append(frame)
}
function openDemo(){
 pick(teams[0]);custom=edited=false;player='Alex Pratama';country='Indonesia';page='hub';dashboard(false)
}
