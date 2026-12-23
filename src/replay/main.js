import * as Replay from './parser.js';
import { nameGrid } from './crew.js';

const $=id=>document.getElementById(id);
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const glyphs={
 down:'M6 9l6 6 6-6',
 settings:'M9 3l1-2h4l1 3 2 1 3-.5 2 4-2 2v3l2 2-2 4-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5-2-4 2-2v-3l-2-2 2-4 3 .5 2-1ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 panel:'M3 4h18v16H3zM15 4v16',full:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',
 fit:'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 plus:'M4 12h16M12 4v16',minus:'M4 12h16',close:'M5 5l14 14M5 19 19 5',
 search:'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6',
 prev:'M5 5v14M19 5 8 12l11 7z',next:'M19 5v14M5 5l11 7-11 7z',
 play:'M7 4L20 12 7 20Z',pause:'M6 5h4v14H6zM14 5h4v14h-4z',
 back:'M4 9a9 9 0 1 1 0 7M4 4v5h5M14 9h-4v3h2a2 2 0 1 1-2 3',
 forward:'M20 9a9 9 0 1 0 0 7M20 4v5h-5M14 9h-4v3h2a2 2 0 1 1-2 3',
 keyboard:'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8'
};
function icon(name,size=18){
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['play','pause'].includes(name)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`;
}
document.querySelectorAll('[data-i]').forEach(x=>x.innerHTML=icon(x.dataset.i));
const labels={bullet:'Пуля',rpg:'Ракета РПГ',player:'Игрок',ural:'Мотоцикл «Урал»',cubecar:'Кубомобиль',gaz24:'ГАЗ-24',btr:'БТР',grad:'РСЗО «Град»',ural_truck:'Грузовик «Урал»',cargo_helicopter:'Грузовой вертолёт',attack_helicopter:'Ударный вертолёт',airdrop:'Десантный груз','rocket.grad':'Ракета «Град»','rocket.grad.chaotic':'«Град» · разброс','rocket.avia':'Авиаракета','rocket.aviabomb':'Авиабомба','rocket.manpads':'Ракета ПЗРК'};
const nameOf=t=>Object.hasOwn(labels,t)?labels[t]:t;
const teamName=t=>t==='ataka'?'Атака':t==='oborona'?'Оборона':'Без команды';
const RED='#ff777d',BLUE='#6cb7ff',LIME='#bafa77',GOLD='#ffca75';
const rates=[.1,.25,.5,.75,1,1.25,1.5,2,3,4,8,16,32,64];
const iconGroups={
 player:['Игроки',20],vehicle:['Наземная техника',27],heli:['Вертолёты',35],
 drop:['Десантный груз',23],rocket:['Ракеты и бомбы',25],rpg:['РПГ',24],bullet:['Пули',10]
};
const iconDefaults={iconScale:100,...Object.fromEntries(Object.entries(iconGroups).map(([k,[,size]])=>[k,size]))};
const defaults={...iconDefaults,P:true,V:true,R:true,B:true,G:true,bulletMs:220,grid:true,territory:true,names:true,ids:false,trails:true,trail:3,smooth:true,loop:false,rate:1,reverseTeams:false,alpha:30,maps:{}};
const key='remap-viewer-1';
let cfg=structuredClone(defaults);
try{Object.assign(cfg,JSON.parse(localStorage.getItem(key))||{})}catch{}
let noteTimer;
function notify(msg){
  const n=$('notice');
  ($('prefs').open?$('prefs'):document.body).append(n);
  n.textContent=msg;n.hidden=false;clearTimeout(noteTimer);noteTimer=setTimeout(()=>n.hidden=true,3500);
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(cfg))}catch{notify('Браузер не смог сохранить настройки на диске.')}
}
const icons=new Set(__ICONS__);
function objectIcon(o){
 return o.kind==='P'?'P:player':o.kind+':'+o.type;
}
let match,time=0,playing=false,stamp=0,selected='',eventTab=false;
let chatTab=false;
let view={zoom:1,dx:0,dy:0},cursor=null,drag=null,units=[],geo,current;
let dirty=true,listKey='',tab=1,mapID,layout;
const invalidate=()=>{dirty=true;listKey=''};
const canvas=$('map'),ctx=canvas.getContext('2d');
const size=()=>layout.size, tile=()=>layout.tile||size()/25;
const media=new Map(),sources=new Map();
function style(k){
 const group=k==='B:bullet'?'bullet':k==='G:rpg'?'rpg':k.startsWith('R:')?'rocket':
   k.startsWith('P:')?'player':k.endsWith('_helicopter')?'heli':k==='V:airdrop'?'drop':'vehicle';
 const size=cfg[group]*cfg.iconScale/100;
 return {size,res:128,rotate:true,visible:true};
}
async function loadPicture(k,type){
 const file=type+'.png';
 if(!icons.has(file)||sources.has(k))return;
 const url='/icons/'+encodeURIComponent(file);
 sources.set(k,url);
 const img=new Image();
 img.src=url;
 try{await img.decode()}catch{sources.delete(k);invalidate();return}
 const scale=Math.min(1,style(k).res/Math.max(img.naturalWidth,img.naturalHeight));
 const bitmap=document.createElement('canvas');
 bitmap.width=Math.max(1,Math.round(img.naturalWidth*scale));bitmap.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const c=bitmap.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(img,0,0,bitmap.width,bitmap.height);
 media.set(k,bitmap);invalidate();
}
function color(o){
 if(o.kind==='R')return GOLD;
 if(o.kind==='V')return '#cad8e5';
 if(o.team==='none'||!['ataka','oborona'].includes(o.team))return LIME;
 return (o.team==='ataka')!==cfg.reverseTeams?RED:BLUE;
}
function clock(s,fine=false){
 const v=Math.floor(s+1e-7),pad=n=>String(n).padStart(2,'0');
 return (v>=3600?pad(Math.floor(v/3600))+':':'')+pad(Math.floor(v/60)%60)+':'+pad(v%60)+(fine?'.'+Math.floor((s-v)*10+.00001):'');
}
function getLayout(){
 const m=match?.meta||{},num=(n,def)=>Number.isFinite(+n)&&n!==''?+n:def;
 return {x:num(m.nw_x,0),z:num(m.nw_z,0),size:2500,tile:clamp(num(m.grid_tile_size,0),0,10000000)};
}
function markerColor(e){return e.kind==='B'?color(e):e.kind==='G'?'#ff966d':e.kind==='R'?GOLD:e.kind==='V'?'#d2dde7':LIME}
function renderMarks(){
 if(!match)return;
 $('marks').innerHTML=match.events.map(e=>`<span style="left:${e.i*match.dt/(match.duration||1)*100}%;background:${markerColor(e)}"></span>`).join('');
}
let mapImage=null;
async function loadMap(id){
 if(!id)return;
 if(!/^[a-zA-Z0-9_-]+$/.test(id)){
   notify('Некорректный ID карты. Показана сетка.');
   return;
 }
 const img=new Image();
 img.src='/maps/'+id+'.png';
 try{await img.decode()}catch{
   notify('Карта '+id+' недоступна. Показана сетка.');
   return;
 }
 mapImage=img;
 baseKey='';
 invalidate();
}
async function load(name){
 $('status').textContent='Загружаем запись…';
 try{
  const response=await fetch('/games/'+encodeURIComponent(name));
  if(!response.ok)throw Error();
  match=Replay.parse(await response.text());
 }catch{
  $('status').textContent='Не удалось открыть запись. Попробуйте ещё раз или выберите другую игру.';
  return;
 }
 document.body.classList.remove('idle');
 $('fileName').textContent=name.slice(0,-4);
 for(const [kind,type] of [['P','player'],['B','bullet'],['G','rpg']])loadPicture(kind+':'+type,type);
 for(const [key,{type}] of match.types)loadPicture(key,type);
 const m=match.meta;
 const mapKey=[m.world,m.nw_x,m.nw_z,m.grid_tile_size];
 if(m.map_id)mapKey.push(m.map_id);
 mapID='map:'+JSON.stringify(mapKey);
 loadMap(m.map_id);
 layout={...getLayout(),...cfg.maps[mapID]};
 $('world').textContent=[m.map_id||m.world,m.date].filter(Boolean).join(' · ');
 $('seek').max=match.duration||1;$('seek').disabled=$('play').disabled=!match.duration;
 $('duration').textContent=clock(match.duration,match.duration%1!==0);
 $('evCount').textContent=match.events.length;
 $('chat').hidden=!match.chat.length;
 $('chat').title='Сообщений: '+match.chat.length;
 renderMarks();
 $('query').value='';$('list').scrollTop=0;setTab(false);fit();ticks();invalidate();
 if(match.skipped||match.invalid)notify(`Пропущено строк: ${match.skipped}, неверных объектов: ${match.invalid}`);
}
function showGames(){
 const games=__GAMES__;
 const slug=location.pathname.split('/')[2];
 let selectedGame=new URLSearchParams(location.search).get('game');
 if(slug){
   try{selectedGame=decodeURIComponent(slug)+'.txt'}catch{selectedGame=null}
 }
 const gameUrl=name=>'/replays/'+encodeURIComponent(name.slice(0,-4));
 if(location.pathname==='/ReMap.html'||location.search.includes('game=')){
   history.replaceState(null,'',games.includes(selectedGame)?gameUrl(selectedGame):'/replays');
 }
 $('status').textContent=games.length?'Выберите матч':'Записей пока нет';
 for(const name of games){
  const link=document.createElement('a');
  link.href=gameUrl(name);
  link.textContent=name.slice(0,-4);
  $('games').append(link);
  const button=document.createElement('button');
  button.textContent=link.textContent;
  button.classList.toggle('active',name===selectedGame);
  button.onclick=()=>location.assign(link.href);
  $('files').append(button);
 }
 if(games.includes(selectedGame))load(selectedGame);
 else if(selectedGame||slug)$('status').textContent='Запись не найдена';
}
for(const [id,pop] of [['recent','files'],['rate','rates']]){
 $(id).onclick=()=>$(pop).hidden=!$(pop).hidden;
 document.addEventListener('click',e=>{if(!$(id).contains(e.target))$(pop).hidden=true});
}
function ticks(){
 if(!match)return;
 const n=clamp(Math.floor($('seek').clientWidth/100),2,16);
 const step=[.05,.1,.2,.5,1,2,5,10,15,20,30,60,120,300,600,900,1800,3600,7200,14400,28800].find(v=>v>=match.duration/n)||match.duration/n;
 let html='';
 for(let i=0;i<match.duration-step*.6;i+=step)html+=`<span style="left:${100*i/match.duration}%">${clock(i,step<1)}</span>`;
 $('ticks').innerHTML=html+'<span style="left:100%">'+clock(match.duration,step<1)+'</span>';
}
function setRate(n){
 cfg.rate=n;$('rate').innerHTML=n+'× '+icon('down',14);save();
 $('rates').innerHTML=rates.map(x=>`<button data-n="${x}" class="${x===n?'active':''}">${x}×</button>`).join('');
}
$('rates').onclick=e=>{if(e.target.dataset.n)setRate(+e.target.dataset.n)};
function stop(){playing=false;$('play').innerHTML=icon('play')}
function toggle(){
 if(playing)return stop();
 if(!match?.duration)return;
 if(time>=match.duration)time=0;
 stamp=performance.now();playing=true;$('play').innerHTML=icon('pause');
}
function seek(t){if(!match)return;time=clamp(t,0,match.duration);dirty=true;if(playing)stamp=performance.now()}
function step(n){if(!match)return;stop();seek((n<0?Math.ceil(time/match.dt-1e-7)-1:Math.floor(time/match.dt+1e-7)+1)*match.dt)}
$('play').onclick=toggle;
$('next').onclick=()=>step(1);$('prev').onclick=()=>step(-1);
$('back').onclick=()=>seek(time-5);$('forward').onclick=()=>seek(time+5);
$('seek').oninput=e=>seek(+e.target.value);
$('seek').onpointermove=e=>{
 const b=e.target.getBoundingClientRect(),r=clamp((e.clientX-b.left-7)/(b.width-14),0,1);
 $('seekTip').hidden=false;$('seekTip').style.left=clamp(r*(b.width-14),40,b.width-54)+'px';$('seekTip').textContent=clock(r*match.duration,true)
};
$('seek').onpointerleave=()=>$('seekTip').hidden=true;
function tick(now){
 if(playing){
   time+=Math.max(0,now-stamp)/1000*cfg.rate;stamp=now;
   if(time>=match.duration){if(cfg.loop)time%=match.duration;else{time=match.duration;stop()}}
   dirty=true;
 }
 if(dirty){dirty=false;draw()}
 requestAnimationFrame(tick);
}
// World coordinates use X east, Z south. Minecraft yaw 0 points down.
function fit(){selected='';view={zoom:1,dx:0,dy:0};invalidate()}
function geometry(){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 const span=Math.max(50,Math.min(w-66,h-66))*view.zoom,scale=span/size();
 const follow=current.objects.get(selected);
 if(follow){view.dx=span/2-(follow.x-layout.x)*scale;view.dy=span/2-(follow.z-layout.z)*scale}
 const left=(w-span)/2+view.dx,top=(h-span)/2+view.dy;
 return {w,h,span,scale,left,top,X:x=>left+(x-layout.x)*scale,Z:z=>top+(z-layout.z)*scale};
}
function cell(x,z){
 const a=Math.floor((x-layout.x)/tile()),b=Math.floor((z-layout.z)/tile());
 if(x<layout.x||z<layout.z||x>=layout.x+size()||z>=layout.z+size())return '';
 return Replay.column(a)+(b+1);
}
function getSide(owner,name){return owner?(owner.get(name)||'BLUE'):null}
function square(x,y,w,h,r,fill,border){
 ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
 if(border){ctx.lineWidth=1;ctx.strokeStyle=border;ctx.stroke()}
}
// Only repaint the base layer when the camera or territorial state changes.
const baseCanvas=document.createElement('canvas'),baseCtx=baseCanvas.getContext('2d');
let baseKey='',baseOwner=null;
function paintBase(dpr){
 const {w,h,left:L,top:T,span:S,scale}=geo,inc=tile()*scale;
 const k=[w,h,L,T,S,inc,dpr,cfg.territory,cfg.grid,cfg.alpha].join('/');
 if(k!==baseKey||baseOwner!==current.owner){
   if(baseCanvas.width!==canvas.width||baseCanvas.height!==canvas.height){
     baseCanvas.width=canvas.width;baseCanvas.height=canvas.height;
   }
   baseCtx.setTransform(dpr,0,0,dpr,0,0);baseCtx.clearRect(0,0,w,h);
   drawMap(baseCtx);
   baseKey=k;baseOwner=current.owner
 }
 ctx.drawImage(baseCanvas,0,0,w,h);
}
function drawMap(ctx){
 const {w,h,left:L,top:T,span:S,scale}=geo,inc=tile()*scale,n=Math.ceil(size()/tile()-1e-10);
 const ax=Math.max(0,Math.floor(-L/inc)),az=Math.max(0,Math.floor(-T/inc));
 const bx=Math.min(n,Math.ceil((w-L)/inc)),bz=Math.min(n,Math.ceil((h-T)/inc));
 const owner=cfg.territory&&current.owner;
 ctx.save();ctx.beginPath();ctx.rect(L,T,S,S);ctx.clip();
 ctx.fillStyle='#192430';ctx.fillRect(L,T,S,S);
 if(mapImage)ctx.drawImage(mapImage,L,T,S,S);
 const cellName=(a,b)=>Replay.column(a)+(b+1);
 if(owner){
  function coords(key){
   const m=key.match(/^([A-Z]+)(\d+)$/);if(!m)return [-1,-1];
   let a=0;for(const c of m[1])a=a*26+c.charCodeAt(0)-64;
   return [a-1,+m[2]-1];
  }
  // Blue is implicit. Cut out neutral and red cells before tinting the map.
  const blue=new Path2D(),red=new Path2D();
  blue.rect(L,T,S,S);
  for(const [key,side] of owner){
   if(side==='BLUE')continue;
   const [a,b]=coords(key),x=L+a*inc,y=T+b*inc;
   if(a<0||b<0||x>w||y>h||x+inc<0||y+inc<0)continue;
   blue.rect(x,y,inc,inc);
   if(side==='RED')red.rect(x,y,inc,inc);
  }
  ctx.globalAlpha=cfg.alpha/100;
  ctx.fillStyle='#428eea';ctx.fill(blue,'evenodd');
  ctx.fillStyle='#e65464';ctx.fill(red);
  ctx.globalAlpha=1;
  if(cfg.alpha){
   ctx.beginPath();
   for(const [key,side] of owner)if(side==='RED'){
    const [a,b]=coords(key),x=L+a*inc,y=T+b*inc;
    if(x>w||y>h||x+inc<0||y+inc<0)continue;
    for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]){
     if(a+dx<0||a+dx>=n||b+dy<0||b+dy>=n||getSide(owner,cellName(a+dx,b+dy))!=='BLUE')continue;
     const xx=x+(dx===1?inc:0),yy=y+(dy===1?inc:0);
     ctx.moveTo(xx,yy);ctx.lineTo(xx+(dx?0:inc),yy+(dy?0:inc));
    }
   }
   ctx.lineWidth=2;ctx.strokeStyle='rgba(232,222,215,.64)';ctx.stroke();
  }
 }
 if(cfg.grid){
   const stride=Math.max(1,Math.ceil(5/inc));
   for(const major of [false,true]){
    ctx.beginPath();
    for(let i=Math.ceil(ax/stride)*stride;i<=bx;i+=stride){
      if((i%(stride*5)===0)!==major)continue;
      const x=Math.round(L+i*inc)+.5;ctx.moveTo(x,T);ctx.lineTo(x,T+S)
    }
    for(let i=Math.ceil(az/stride)*stride;i<=bz;i+=stride){
      if((i%(stride*5)===0)!==major)continue;
      const y=Math.round(T+i*inc)+.5;ctx.moveTo(L,y);ctx.lineTo(L+S,y)
    }
    ctx.lineWidth=1;ctx.strokeStyle=major?'#dceaff40':'#dceaff1b';ctx.stroke()
   }
   if(inc>15){
    ctx.fillStyle='#edffff49';
    for(let i=ax;i<=bx;i++)for(let j=az;j<=bz;j++){
      const x=Math.round(L+i*inc),y=Math.round(T+j*inc);
      ctx.fillRect(x-1,y,3,1);ctx.fillRect(x,y-1,1,3)
    }
   }
 }
 ctx.restore();
 ctx.lineWidth=1;ctx.strokeStyle='#647485';ctx.strokeRect(L,T,S,S);
 if(cfg.grid){
   ctx.font='11px '+getComputedStyle(document.body).getPropertyValue('--mono');
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#aab8c7';
   const stride=Math.max(1,Math.ceil(15/inc));
   const Y=Math.max(12,T-14),X=Math.max(14,L-17);
   if(T<24||L<28){ctx.shadowColor='#080c11';ctx.shadowBlur=5;ctx.fillStyle='#e0e9f1'}
   if(Y<h)for(let i=Math.ceil(ax/stride)*stride;i<bx;i+=stride)ctx.fillText(Replay.column(i),L+(i+.5)*inc,Y);
   if(X<w)for(let i=Math.ceil(az/stride)*stride;i<bz;i+=stride)ctx.fillText(i+1,X,T+(i+.5)*inc);
   ctx.shadowBlur=0;
 }
}
function drawUnit(p){
 const {o,x,y,s}=p,r=s.size/2,k=objectIcon(o),img=media.get(k),c=color(o);
 ctx.save();ctx.translate(x,y);
 if(s.rotate)ctx.rotate((o.yaw+180)*Math.PI/180);
 ctx.shadowColor=selected===o.key?LIME:'#0009';
 ctx.shadowBlur=selected===o.key?10:5;
 ctx.shadowOffsetY=2;
 if(img){
    const ratio=s.size/Math.max(img.width,img.height);
    ctx.imageSmoothingEnabled=s.res>=32;
    ctx.drawImage(o.kind==='P'?tintedIcon(img,c):img,-img.width*ratio/2,-img.height*ratio/2,img.width*ratio,img.height*ratio);
  }else{
    ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(0,-r*.78);ctx.lineTo(r*.6,r*.57);ctx.lineTo(0,r*.25);ctx.lineTo(-r*.6,r*.57);ctx.fill();
  }
 ctx.restore()
}
// A shot is an event, never a persistent entity. Do not invent a speed or
// interpolate between two bullets just because their shooter is the same.
let traces=[];
function traceKey(s){return s.kind+':'+s.type}
// Fade the entire volley as a single layer. Identical and crossing paths
// then disappear just as quickly as isolated shots, including their shadows.
const bulletLayer=document.createElement('canvas'),bulletCtx=bulletLayer.getContext('2d');
const tintCache=new WeakMap();
function tintedIcon(img,tint){
 if(!img)return null;
 if(!tintCache.has(img))tintCache.set(img,new Map());
 const cache=tintCache.get(img);
 if(!cache.has(tint)){
  const icon=document.createElement('canvas');
  icon.width=img.width;icon.height=img.height;
  const c=icon.getContext('2d');
  c.drawImage(img,0,0);
  c.globalCompositeOperation='source-atop';
  // Keep the shape and a little shading from replacement icons.
  c.globalAlpha=.92;c.fillStyle=tint;c.fillRect(0,0,icon.width,icon.height);
  cache.set(tint,icon);
 }
 return cache.get(tint);
}
function drawShots(){
 traces=[];
 const {X,Z}=geo;
 let drawingBullets=false;
 const mainCtx=ctx;
 function composite(){
   if(!drawingBullets)return;
   mainCtx.save();mainCtx.setTransform(1,0,0,1,0,0);
   mainCtx.globalAlpha=current.opacity;
   mainCtx.drawImage(bulletLayer,0,0);mainCtx.restore();
   drawingBullets=false;
 }
 for(const shot of current.shots){
  const k=traceKey(shot),s=style(k),rpg=shot.kind==='G';
  if(!cfg[shot.kind]||!s.visible)continue;
  const x0=X(shot.x0),y0=Z(shot.z0),x=X(shot.x),y=Z(shot.z);
  if(rpg)composite();
  else if(!drawingBullets){
   if(bulletLayer.width!==canvas.width||bulletLayer.height!==canvas.height){
    bulletLayer.width=canvas.width;bulletLayer.height=canvas.height;
   }
   const dpr=Math.min(devicePixelRatio||1,3);
   bulletCtx.setTransform(dpr,0,0,dpr,0,0);
   bulletCtx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);
   drawingBullets=true;
  }
  const ctx=rpg?mainCtx:bulletCtx;
  traces.push({x,y,x0,y0,shot,s});
  ctx.save();
  ctx.lineCap='round';
  if(rpg)ctx.globalAlpha=clamp(1-shot.age/match.dt,0,1);
  const u=rpg?shot.progress:1,px=x0+(x-x0)*u,py=y0+(y-y0)*u;
  ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(px,py);
  ctx.strokeStyle='#0a111a99';ctx.lineWidth=rpg?6:3;ctx.stroke();
  ctx.strokeStyle=rpg?'#ff925f':color(shot);ctx.lineWidth=rpg?3.5:2;ctx.stroke();
  if(u<1){
    ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(x,y);
    ctx.strokeStyle='#ffae87a8';ctx.lineWidth=1.5;ctx.stroke();
  }
  ctx.translate(px,py);
  if(u===1){
    if(rpg&&shot.hit){
      const phase=clamp(shot.age/match.dt,0,1);
      ctx.save();ctx.globalAlpha=1-phase;
      ctx.fillStyle='#ff8a4c55';ctx.strokeStyle='#ffbc75';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(0,0,s.size*.69+phase*18,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.restore()
    }
  }
  if(s.rotate)ctx.rotate((shot.yaw+180)*Math.PI/180);
  const img=rpg?media.get(k):tintedIcon(media.get(k),color(shot)),r=s.size/2;
  ctx.shadowColor='#06090e';ctx.shadowBlur=3;
  if(img){
    const ratio=2*r/Math.max(img.width,img.height);
    ctx.imageSmoothingEnabled=s.res>=32;
    ctx.drawImage(img,-img.width*ratio/2,-img.height*ratio/2,img.width*ratio,img.height*ratio);
  }else{
    ctx.fillStyle=markerColor(shot);ctx.beginPath();ctx.arc(0,0,r*.65,0,Math.PI*2);ctx.fill()
  }
  ctx.restore()
 }
 composite();
}
function nearestTrace(px,py){
 let distance=Infinity,found;
 for(const {x,y,x0,y0,shot,s} of traces){
  const dx=x-x0,dy=y-y0,u=clamp(((px-x0)*dx+(py-y0)*dy)/(dx*dx+dy*dy||1),0,1);
  const d=Math.hypot(px-x0-u*dx,py-y0-u*dy);
  if(d<distance&&(d<5||Math.hypot(px-x,py-y)<s.size/2)){found=shot;distance=d}
 }
 return found;
}
function rpgInfo(s){
 return s.ticks+' т. · '+String(s.ticks/20).replace('.',',')+' с · '+(s.progress<1?'В полёте':s.hit?'Взрыв':'Без взрыва')
}
function describeShot(s){
 return nameOf(s.type)+' · '+s.shooter+' · '+teamName(s.team)+'\n'+s.x0+', '+s.z0+' → '+s.x+', '+s.z+
  (s.kind==='G'?'\n'+rpgInfo(s):'');
}
function focusShots(group){
 if(!group.length)return;
 let x1=Infinity,z1=Infinity,x2=-Infinity,z2=-Infinity;
 for(const o of group){
  x1=Math.min(x1,o.x0,o.x);x2=Math.max(x2,o.x0,o.x);
  z1=Math.min(z1,o.z0,o.z);z2=Math.max(z2,o.z0,o.z)
 }
 const w=canvas.clientWidth,h=canvas.clientHeight,span=Math.max(50,Math.min(w-66,h-66));
 const z=clamp(size()/span*Math.min(w*.68/Math.max(1,x2-x1),h*.68/Math.max(1,z2-z1)),.35,48);
 const scale=span*z/size();
 selected='';view={zoom:z,dx:(layout.x+size()/2-(x1+x2)/2)*scale,dy:(layout.z+size()/2-(z1+z2)/2)*scale};
 if(innerWidth<=820)aside.hidden=true;
 invalidate()
}
function shotRows(q){
 let html='';
 for(const [kind,title] of [['B','Пули'],['G','Ракеты РПГ']]){
  const hits=traces.filter(({shot})=>shot.kind===kind&&[shot.shooter,shot.type,title].join(' ').toLowerCase().includes(q));
  if(!hits.length)continue;
  html+=`<div class="sub">${title} <span>${hits.length}</span></div>`;
  for(const {shot} of hits){
    const src=sources.get(traceKey(shot)),detail=kind==='G'?rpgInfo(shot):shot.x0+', '+shot.z0+' → '+shot.x+', '+shot.z;
    html+=`<button class="row" data-shot="${current.shots.indexOf(shot)}" style="color:${markerColor(shot)}" title="${esc(describeShot(shot))}"><span class="badge">${src?'<img alt="" src="'+esc(src)+'">':kind}</span><span class="name cut">${esc(shot.shooter)}<small>${detail}</small></span><em>${cell(shot.x,shot.z)||'—'}</em></button>`
  }
 }
 return html;
}
function qMatch(o){
 const q=$('query').value.toLowerCase().trim();
 return q&&o.id.toLowerCase().includes(q);
}
// Rebuild from replay time so completed flights fade even after the
// rocket leaves the snapshot, including when seeking backwards.
function drawRocketTrails(){
 const {X,Z}=geo;
 const lifetime=Math.min(cfg.trail,60*match.dt);
 const tint=t=>GOLD+Math.round(176*clamp(1-(time-t)/lifetime,0,1)).toString(16).padStart(2,'0');
 let newer=current.objects,end=time;
 ctx.save();
 ctx.lineWidth=2;
 for(let i=current.i;i>=0&&end>time-lifetime;i--){
   const older=match.get(i).objects,start=i*match.dt;
   if(start<end){
     const from=tint(start),to=tint(end);
     for(const a of older.values()){
       if(a.kind!=='R')continue;
       const b=newer.get(a.key);
       if(!b||a.type!==b.type||(a.x===b.x&&a.z===b.z))continue;
       const x=X(a.x),y=Z(a.z),xx=X(b.x),yy=Z(b.z);
       const gradient=ctx.createLinearGradient(x,y,xx,yy);
       gradient.addColorStop(0,from);
       gradient.addColorStop(1,to);
       ctx.strokeStyle=gradient;
       ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.stroke();
     }
   }
   newer=older;end=start;
 }
 ctx.restore();
}
function draw(){
 if(!match)return;
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,3);
 if(w<1||h<1)return;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
 }
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 current=match.sample(time,cfg.smooth,cfg.bulletMs);geo=geometry();paintBase(dpr);
 const {X,Z,scale}=geo;
 units=[];
 for(const o of current.objects.values()){
   const s=style(objectIcon(o));
   if(cfg[o.kind]&&s.visible)units.push({x:X(o.x),y:Z(o.z),o,s});
 }
 const seats=match.seats(current.i);
 if(cfg.P&&cfg.V){
   const vehicles=new Map(units.filter(p=>p.o.kind==='V').map(p=>[p.o.key,p]));
   for(const p of units){
     const vehicle=vehicles.get(seats.get(p.o.key));
     if(!vehicle)continue;
     p.riding=true;
     (vehicle.crew??=[]).push(p.o);
   }
 }
 units.sort((a,b)=>rank(a)-rank(b));
 const markers=units.filter(p=>!p.riding);
 function rank(p){return p.o.key===selected?4:p.o.kind==='P'?3:p.o.kind==='R'?2:1}
 if(cfg.trails){
  if(cfg.R)drawRocketTrails();
  for(const p of markers){
   const o=p.o;let x=p.x,y=p.y;
   if(o.kind==='R'||(o.kind==='V'&&o.key!==selected))continue;
   ctx.beginPath();ctx.moveTo(x,y);
   for(let i=current.i;i>=Math.max(0,current.i-Math.min(60,Math.floor(cfg.trail/match.dt)));i--){
     const prev=match.get(i).objects.get(o.key);if(!prev)break;
     x=X(prev.x);y=Z(prev.z);ctx.lineTo(x,y)
   }
   ctx.strokeStyle=color(o)+'b0';ctx.lineWidth=2;ctx.stroke()
  }
 }
 drawShots();
 for(const p of markers)drawUnit(p);
 ctx.textAlign='center';ctx.textBaseline='middle';
 // Try alternative label positions before covering another marker.
 const occupied=traces.slice(0,200).map(p=>[p.x-5,p.y-5,p.x+5,p.y+5]);
 occupied.push(...markers.map(({x,y,s})=>[x-s.size/2,y-s.size/2,x+s.size/2,y+s.size/2]));
 // Place each crew as one rectangle before fitting individual labels.
 const labels=markers.slice().reverse().sort((a,b)=>(b.crew?.length||0)-(a.crew?.length||0));
 for(const {o,x,y,s,crew} of labels){
   if(x<0||y<0||x>w||y>h)continue;
   const people=cfg.names?(crew|| (o.kind==='P'?[o]:[])):[];
   const id=cfg.ids&&o.kind!=='P'?'#'+o.id:'';
   if(!people.length&&!id)continue;
   if(crew)people.sort((a,b)=>a.id.localeCompare(b.id));
   const {columns,rows}=nameGrid(people.length);
   const compact=people.length>1;
   const line=compact?13:17,padding=compact?8:12;
   ctx.font=compact?'bold 10px Arial':'bold 11px Arial';
   const widths=Array(columns).fill(0);
   people.forEach((person,index)=>{
     const col=index%columns;
     widths[col]=Math.min((w-8)/columns,Math.max(widths[col],Math.ceil(ctx.measureText(person.id).width)+padding));
   });
   const total=widths.reduce((sum,value)=>sum+value,0);
   const width=Math.max(total,id?ctx.measureText(id).width+padding:0);
   const height=line*(rows+Number(!!id));
   const dx=s.size/2+width/2+3,dy=s.size/2+height/2+3;
   const choices=[[x,y-dy],[x,y+dy],[x-dx,y],[x+dx,y],[x-width*.36,y-dy],[x+width*.36,y+dy]];
   let box;
   for(const [cx,cy] of choices){
     const left=clamp(cx-width/2,0,w-width),top=clamp(cy-height/2,0,h-height);
     const overlap=occupied.some(([l,t,r,b])=>left+width>l&&left<r&&top+height>t&&top<b);
     if(!overlap){box=[left,top];break}
   }
   if(!box&&!crew&&selected!==o.key&&markers.length>20&&!qMatch(o))continue;
   const [left,top]=box||[clamp(x-width/2,0,w-width),clamp(y<dy+height/2?y+dy-height/2:y-dy-height/2,0,h-height)];
   occupied.push([left,top,left+width,top+height]);
   square(left,top,width,height,5,'#0e1723ed');
   people.forEach((person,index)=>{
     const col=index%columns,row=Math.floor(index/columns);
     const lastAlone=col===0&&index===people.length-1;
     const offset=widths.slice(0,col).reduce((sum,value)=>sum+value,0);
     const cx=lastAlone?left+width/2:left+(width-total)/2+offset+widths[col]/2;
     ctx.fillStyle=color(person);
     ctx.fillText(person.id,cx,top+(row+.5)*line+.5,Math.max(1,widths[col]-padding+2));
   });
   if(id){ctx.fillStyle=color(o);ctx.fillText(id,left+width/2,top+height-line/2+.5)}
 }
 const power=10**Math.floor(Math.log10(54/scale));
 const blocks=+[1,2,2.5,5,10].map(v=>power*v).find(b=>scale*b>=53.99).toPrecision(4);
 $('ruler').textContent=blocks+' бл.';$('ruler').style.width=clamp(blocks*scale,1,w)+'px';
 $('clock').textContent=current.clock;
 $('zoom').textContent=Math.round(view.zoom*100)+'%';
 $('elapsed').textContent=clock(time,true);$('frame').textContent='Кадр '+(current.i+1)+' / '+(match.last+1);
 $('seek').value=time;$('seek').style.setProperty('--progress',time/(match.duration||1)*100+'%');
 $('following').hidden=!selected;
 if(selected){
   const o=current.objects.get(selected);
   $('following').textContent=(o?(o.kind==='P'?o.id:nameOf(o.type)+' #'+o.id):'Вне кадра')+'   ×';
 }
 hover();updateList();balance()
}
function hit(pos){return units.findLast(p=>!p.riding&&Math.hypot(p.x-pos.x,p.y-pos.y)<p.s.size/2+4)}
function hover(){
 const tip=$('tip');tip.hidden=true;
 $('pos').textContent='';
 canvas.style.cursor=drag?'grabbing':'grab';
 if(!cursor||drag)return;
 const {x,y}=cursor,X=Math.floor(layout.x+(x-geo.left)/geo.scale),Z=Math.floor(layout.z+(y-geo.top)/geo.scale);
 const name=cell(X,Z);
 $('pos').textContent=(name?name+'  ·  ':'')+'X '+X+'  Z '+Z;
 const p=hit(cursor);
 if(!p){
  const shot=nearestTrace(x,y);
  if(shot){
   tip.textContent=describeShot(shot);tip.hidden=false;
   tip.style.left=clamp(x+17,4,geo.w-tip.offsetWidth-5)+'px';
   tip.style.top=clamp(y+17,4,geo.h-tip.offsetHeight-5)+'px';
   return;
  }
  if(name&&cfg.territory&&current.owner){
   const side=getSide(current.owner,name);
   $('pos').textContent+='  ·  '+({BLUE:'Синие',RED:'Красные',EMPTY:'Пусто'})[side];
  }
  return
 }
 canvas.style.cursor='pointer';const o=p.o;
 tip.textContent=(o.kind==='P'?o.id+' · '+teamName(o.team):nameOf(o.type)+' #'+o.id+'\n'+o.type)+'\nX '+Math.round(o.x)+'   Z '+Math.round(o.z)+'   '+Math.round(o.yaw)+'°';
 tip.hidden=false;tip.style.left=clamp(x+17,4,geo.w-tip.offsetWidth-5)+'px';tip.style.top=clamp(y+17,4,geo.h-tip.offsetHeight-5)+'px';
}
function zoomBy(mult,x=geo.w/2,y=geo.h/2){
 const z=clamp(view.zoom*mult,.35,64),k=z/view.zoom;
 view.dx=(view.dx-x+geo.w/2)*k+x-geo.w/2;view.dy=(view.dy-y+geo.h/2)*k+y-geo.h/2;
 view.zoom=z;dirty=true
}
function follow(k){
 if(selected===k||!k){selected='';invalidate();return}
 selected=k;view.zoom=Math.max(view.zoom,2.5);
 if(innerWidth<=820)document.querySelector('aside').hidden=true;
 invalidate()
}
$('following').onclick=()=>follow('');
$('plus').onclick=()=>zoomBy(1.35);$('minus').onclick=()=>zoomBy(1/1.35);$('fit').onclick=fit;
canvas.onwheel=e=>{e.preventDefault();zoomBy(Math.exp(clamp(-e.deltaY*.0018,-.45,.45)),e.offsetX,e.offsetY)};
canvas.onpointerdown=e=>{
 if(e.button)return;
 canvas.setPointerCapture(e.pointerId);drag={x:e.offsetX,y:e.offsetY,dx:view.dx,dy:view.dy,moved:false};dirty=true
};
canvas.onpointermove=e=>{
 cursor={x:e.offsetX,y:e.offsetY};
 if(drag){
   const x=e.offsetX-drag.x,y=e.offsetY-drag.y;
   if(drag.moved||Math.hypot(x,y)>4){
     drag.moved=true;selected='';view.dx=drag.dx+x;view.dy=drag.dy+y;
   }
 }
 dirty=true;
};
canvas.onpointerup=e=>{
 if(drag&&!drag.moved)follow(hit({x:e.offsetX,y:e.offsetY})?.o.key||'');
 drag=null;dirty=true
};
canvas.onpointercancel=()=>{drag=null;dirty=true};
canvas.onpointerleave=()=>{cursor=null;dirty=true};
let currentOwner,gridCount;
function balance(){
 const el=$('territory'),owner=current.owner;
 el.hidden=!owner||!cfg.territory;
 if(el.hidden)return;
 const n=Math.ceil(size()/tile()-1e-10);
 if(owner===currentOwner&&n===gridCount)return;
 currentOwner=owner;gridCount=n;
 let red=0,empty=0;
 for(const [cell,side] of owner){
  const pair=cell.match(/^([A-Z]+)(\d+)$/);if(!pair)continue;
  let col=0;for(const c of pair[1])col=col*26+c.charCodeAt(0)-64;
  if(col>n||+pair[2]>n)continue;
  if(side==='RED')red++;else if(side==='EMPTY')empty++;
 }
 const blue=Math.max(0,n*n-red-empty);
 const k=[red,blue,empty].join('/');
 if(el.dataset.last===k)return;el.dataset.last=k;
 el.innerHTML=`<div class="sub">Контроль территории</div><div class="sides">
 <span><i class="dot" style="background:var(--blue)"></i>Синие <b>${blue}</b></span>
 ${empty?'<span>Пустые '+empty+'</span>':''}
 <span>Красные <b>${red}</b> <i class="dot" style="background:var(--red)"></i></span></div>
 <div class="bar"><span style="background:var(--blue);flex:${blue}"></span><span style="background:var(--red);flex:${red}"></span></div>`;
}
function setTab(events,chat=false){
 chatTab=chat;$('chat').classList.toggle('active',chat);
 eventTab=events;$('events').classList.toggle('active',events);$('objects').classList.toggle('active',!events&&!chat);
 $('searchBox').hidden=events||chat;$('list').scrollTop=0;invalidate()
}
$('chat').onclick=()=>setTab(false,true);
$('events').onclick=()=>setTab(true);$('objects').onclick=()=>setTab(false);
$('query').oninput=invalidate;
function eventName(e){
 if(e.kind==='B'||e.kind==='G')return e.shooter+' · '+(e.kind==='B'?'Пули':'РПГ')+' × '+e.count;
 if(e.kind==='C')return 'Захват '+e.cell+' · '+(e.side==='RED'?'Красные':'Синие');
 if(e.kind==='T')return 'Обновление территории';
 return nameOf(e.type)+(e.count>1?' × '+e.count:'');
}
function updateList(){
 const list=$('list'),q=$('query').value.toLowerCase().trim();
 $('objCount').textContent=units.length+traces.length;
 const k=chatTab?'chat':eventTab?'events':JSON.stringify([current.i,selected,q,traces.length,traces.filter(p=>p.shot.kind==='G').map(p=>[p.shot.i,p.shot.progress<1])]);
 if(listKey===k)return;
 listKey=k;
 if(chatTab){
   list.innerHTML=match.chat.map((c,j)=>{
     const channel=c.channel==='global'?'Общий':teamName(c.channel);
     return `<button class="row chatRow" data-chat="${j}"><span class="name"><small>${c.clock} · ${channel}</small><strong style="color:${color(c)}">${esc(c.sender)}</strong> ${esc(c.text)}</span></button>`
   }).join('');
   return
 }
 if(eventTab){
  list.innerHTML=match.events.map((e,j)=>`<button class="row" data-event="${j}"><em style="color:${markerColor(e)}">${clock(e.i*match.dt,true)}</em><span class="name">${esc(eventName(e))}<small>${({B:teamName(e.team)+' · Стрельба',G:e.count===1?rpgInfo({ticks:e.ticks,hit:e.explosions}):'Взрывов · '+e.explosions,C:'Захват',T:'Территория',R:'Появление ракеты',V:'Появление техники'})[e.kind]}</small></span></button>`).join('')||'<div class="empty">В записи нет отмеченных событий.</div>';
  return;
 }
 let html='';
 for(const [kind,title] of [['P','Игроки'],['V','Техника'],['R','Ракеты']]){
  if(!cfg[kind])continue;
  const items=units.filter(({o})=>o.kind===kind&&[o.id,o.type,nameOf(o.type),'#'+o.id].join(' ').toLowerCase().includes(q));
  if(!items.length&&q)continue;
  html+=`<div class="sub">${title} <span>${items.length}</span></div>`;
  if(!items.length)html+='<div class="empty">Нет в кадре</div>';
  for(const item of items){
   const o=match.get(current.i).objects.get(item.o.key),player=kind==='P',iconKey=objectIcon(o);
   const src=sources.get(iconKey),c=color(o);
   const detail=(player?teamName(o.team):'#'+o.id)+' · '+o.x+', '+o.z;
   html+=`<button class="row ${o.key===selected?'selected':''}" data-key="${esc(o.key)}" title="${esc(o.type)} · Следить"><span class="badge" style="background:${c}1c">${src?'<img alt="" src="'+esc(src)+'">':kind}</span><span class="name cut" style="color:${player?c:'inherit'}">${esc(player?o.id:nameOf(o.type))}<small>${esc(detail)}</small></span><em>${cell(o.x,o.z)||'—'}</em></button>`;
  }
 }
 html+=shotRows(q);
 list.innerHTML=html||'<div class="empty">'+(q?'Ничего не найдено':'Слои объектов выключены')+'</div>';
}
$('list').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.chat!==undefined){
   const msg=match.chat[+b.dataset.chat];stop();seek(msg.i*match.dt);
   if(innerWidth<=820)aside.hidden=true;
   return
 }
 if(b.dataset.shot!==undefined){stop();const o=current.shots[+b.dataset.shot];if(o)focusShots([o]);return}
 if(b.dataset.key){follow(b.dataset.key);return}
 const ev=match.events[+b.dataset.event];if(!ev)return;
 stop();fit();seek(ev.i*match.dt);
 if(ev.kind==='B'||ev.kind==='G'){
   const group=match.get(ev.i).shots.filter(o=>o.kind===ev.kind&&o.shooter===ev.shooter&&o.team===ev.team);
   focusShots(group);
   if(!cfg[ev.kind]||!style(traceKey(ev)).visible)notify('Отображение выстрелов выключено в настройках')
 }
 if(innerWidth<=820)document.querySelector('aside').hidden=true
};
const aside=document.querySelector('aside');
aside.hidden=innerWidth<=820;
$('panel').onclick=()=>{aside.hidden=!aside.hidden};
$('full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{notify('Используйте полноэкранный режим браузера')}
};
new ResizeObserver(()=>{dirty=true;ticks()}).observe(canvas);
window.addEventListener('resize',ticks);
const tabs=[...$('tabs').children];
tabs.forEach((b,i)=>b.onclick=()=>{tab=i;renderOptions()});
$('settings').onclick=()=>{stop();$('prefs').showModal();renderOptions()};
$('help').onclick=()=>{stop();$('manual').showModal()};
document.querySelectorAll('dialog').forEach(d=>{
 d.querySelectorAll('.close').forEach(b=>b.onclick=()=>d.close());
 d.onclick=e=>{if(e.target===d&&!(e.clientX>=d.offsetLeft&&e.clientX<=d.offsetLeft+d.offsetWidth&&e.clientY>=d.offsetTop&&e.clientY<=d.offsetTop+d.offsetHeight))d.close()};
 d.onclose=()=>{$('notice').hidden=true;invalidate()}
});
const layers={P:'Игроки',V:'Техника',R:'Ракеты',B:'Пули и их траектории',G:'Ракеты РПГ и их траектории',names:'Ники игроков',ids:'Номера техники и ракет',grid:'Сетка и координаты квадратов',territory:'Контроль территории',trails:'Следы игроков и ракет',reverseTeams:'Атака синим, оборона красным'};
function field(text,control){return `<label class="field"><span>${text}</span>${control}</label>`}
function check(k,t,obj=cfg){return field(t,`<input type="checkbox" data-field="${k}" ${obj[k]?'checked':''}>`)}
function num(k,t,v,min,max){return field(t,`<input type="number" step="1" min="${min}" max="${max}" value="${v}" data-field="${k}">`)}
function sizeSlider(key,label,min,max,unit){
 return `<label class="field iconScale"><span>${label}</span>
  <input type="range" min="${min}" max="${max}" value="${cfg[key]}" data-field="${key}">
  <output>${cfg[key]}${unit}</output></label>`;
}
function renderOptions(){
 const el=$('options');el.scrollTop=0;tabs.forEach((b,i)=>b.classList.toggle('active',i===tab));
 if(tab===0&&!match){
  el.innerHTML='<p>Сначала откройте запись. Здесь появятся координаты из её заголовка, размер сетки.</p>';
 }else if(tab===0){
  const orig=getLayout();
  el.innerHTML='<div class="hint">Северо-западный угол в записи · X '+orig.x+' &nbsp; Z '+orig.z+'</div>'+
    num('x','Координата X',layout.x,-30000000,30000000)+num('z','Координата Z',layout.z,-30000000,30000000)+
    num('size','Сторона карты, блоков',layout.size,1,10000000)+num('tile','Сторона квадрата, блоков · 0 = авто',layout.tile,0,10000000)+
    '<p>По умолчанию карта занимает 2500 × 2500 блоков. Если в записи нет grid_tile_size, сетка делится на 25 × 25 квадратов. В режиме «Авто» используется 1/25 стороны.</p>';
 }else if(tab===1){
  el.innerHTML=Object.entries(layers).map(([k,v])=>check(k,v)).join('')+
   num('bulletMs','Затухание пуль, мс',cfg.bulletMs,50,500)+
   num('alpha','Непрозрачность территорий, %',cfg.alpha,0,100)+num('trail','Длина следа, с',cfg.trail,1,30);
 }else if(tab===3){
  el.innerHTML=sizeSlider('iconScale','Все иконки',50,200,'%')+
   '<p class="hint">Размеры при масштабе 100 %. Настройки сохраняются в этом браузере.</p>'+
   Object.entries(iconGroups).map(([key,[label]])=>sizeSlider(key,label,5,64,' px')).join('');
  el.querySelectorAll('input').forEach(input=>input.oninput=()=>{
    const key=input.dataset.field;
    cfg[key]=input.valueAsNumber;
    input.nextElementSibling.textContent=input.value+(key==='iconScale'?'%':' px');
    invalidate();
  });
 }else{
  el.innerHTML=field('Скорость воспроизведения','<select id="speedOpt">'+rates.map(n=>`<option value="${n}" ${n===cfg.rate?'selected':''}>${n}×</option>`).join('')+'</select>')+
   check('smooth','Плавное движение и повороты')+check('loop','Повтор записи')+
   (match?`<p>Кадров · ${match.last+1} &nbsp; Интервал · ${match.dt*20} тиков &nbsp; Длина · ${clock(match.duration,true)}</p>`:'')+`<p>Воспроизведение идёт по игровым тикам (20 тиков в секунду). Часы в углу показывают время сервера из файла.</p>`;
  $('speedOpt').onchange=e=>setRate(+e.target.value)
 }
 $('reset').hidden=tab===0&&!match;
 $('reset').textContent=tab===0?'Из записи':'Сбросить раздел';
 el.querySelectorAll('[data-field]').forEach(input=>{
   input.onchange=()=>{
    const field=input.dataset.field,checkbox=input.type==='checkbox';
    if(!checkbox&&(!input.value||!Number.isFinite(+input.value))){renderOptions();return}
    const v=checkbox?input.checked:clamp(Math.round(+input.value),+input.min,+input.max);
    if(!checkbox)input.value=v;
    if(tab===0){layout[field]=v;cfg.maps[mapID]={...layout};fit()}
    else cfg[field]=v;
    if(field==='reverseTeams')renderMarks();
    if(field==='visible'||['V','R','P'].includes(field))selected='';
    invalidate();save()
   };
 });
}
$('reset').onclick=()=>{
 if(tab===0&&match){delete cfg.maps[mapID];layout=getLayout();fit()}
 if(tab===1){for(const k of [...Object.keys(layers),'alpha','trail','bulletMs'])cfg[k]=defaults[k];renderMarks()}
 if(tab===3)Object.assign(cfg,iconDefaults);
 if(tab===2){setRate(1);cfg.smooth=true;cfg.loop=false}
 save();invalidate();renderOptions()
};
document.addEventListener('keydown',e=>{
 if(!match||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target===$('query'))return;
 const actions={Space:toggle,KeyF:()=>$('full').click(),Home:fit,ArrowLeft:()=>seek(time-5),ArrowRight:()=>seek(time+5),Comma:()=>step(-1),Period:()=>step(1),Escape:()=>{follow('');$('rates').hidden=$('files').hidden=true}};
 if(actions[e.code]){e.preventDefault();if(!e.repeat||!['Space','KeyF'].includes(e.code))actions[e.code]()}
});
showGames();
setRate(cfg.rate);stop();requestAnimationFrame(tick);
