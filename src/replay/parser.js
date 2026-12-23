import { crewTracker } from './crew.js';

// Keep original lines and decode only nearby frames during playback.
export function column(n){
  let s='';
  do{s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)-1}while(n>=0);
  return s;
}
const split=s=>s?s.split(';').filter(Boolean):[];
function frame(line){
  const fields=Object.create(null), objects=new Map();
  for(const part of line.split(/\s+/).slice(1)){
    const i=part.indexOf('=');
    if(i>0) fields[part.slice(0,i)]=part.slice(i+1);
  }
  let invalid=0;
  for(const kind of ['P','V','R']){
    for(const entry of split(fields[kind])){
      const a=entry.split(','), id=a.shift(), type=kind==='P'?'player':a.shift();
      if(!id||!type||a.length<3||a.slice(0,3).some(s=>!s||!Number.isFinite(+s))){invalid++;continue}
      const [x,z,yaw,team]=a,key=kind+':'+id;
      objects.set(key,{kind,key,type,id,x:+x,z:+z,yaw:+yaw,team:team||'none'});
    }
  }
  // These are per-frame segments, not tracked entity IDs. Keep duplicate shots.
  const shots=[];
  for(const kind of ['B','G']){
    for(const entry of split(fields[kind])){
      const [shooter,team,...values]=entry.split(',');
      const xy=values.slice(0,4);
      if(!shooter||xy.length<4||xy.some(v=>!v.trim()||!Number.isFinite(+v))){invalid++;continue}
      const [x0,z0,x,z]=xy.map(Number);
      const type=kind==='B'?'bullet':'rpg';
      if(kind==='G'&&(!/^\d+$/.test(values[4])||!Number.isSafeInteger(+values[4])||!['0','1'].includes(values[5]))){invalid++;continue}
      const ticks=kind==='G'?+values[4]:0,hit=kind==='G'&&values[5]==='1';
      shots.push({kind,type,shooter,team:team||'none',x0,z0,x,z,
        yaw:Math.atan2(x0-x,z-z0)*180/Math.PI,ticks,hit});
    }
  }
  return {clock:line.slice(0,8),objects,fields,shots,invalid};
}
// Use replay time, so pause, stepping and scrubbing reproduce the same flash.
function bulletOpacity(age,dt,ms=220){
  const life=Math.min(dt,ms/1000);
  if(age>=life-1e-9)return 0;
  const hold=Math.min(.025,life*.15);
  if(age<=hold)return 1;
  return Math.pow((life-age)/(life-hold),1.35);
}
export function parse(text){
  const meta=Object.create(null),lines=[],territories=[],events=[],chat=[],flights=[],types=new Map(),cache=new Map();
  const crew=crewTracker();
  let prev=new Map(),owner=null,skipped=0,invalid=0;
  for(let line of text.split(/\r?\n/)){
    line=line.trimStart();
    if(!line)continue;
    if(line.startsWith('#')){
      if(!lines.length)for(const m of line.matchAll(/(\w+)=([^\s]*)/g))meta[m[1]]=m[2];
      continue;
    }
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\s|$)/.test(line)){skipped++;continue}
    // A chat message is its own line. The tail can contain spaces, commas
    // or even text like "P=..." and must never reach the frame decoder.
    if(/^\d\d:\d\d:\d\d\s+CHAT=/.test(line)){
      const c=line.match(/^(\d\d:\d\d:\d\d)\s+CHAT=([^,]*),([^,]*),([^,]*),(.*)$/);
      if(c)chat.push({clock:c[1],channel:c[2],sender:c[3],team:c[4],text:c[5],i:Math.max(0,lines.length-1)});
      else invalid++;
      continue
    }
    const i=lines.length,{objects,shots,fields:f,invalid:bad}=frame(line);
    invalid+=bad;
    lines.push(line);
    crew.record(objects);
    // TR and TE can both be empty. Unlisted cells in a snapshot belong to BLUE.
    if('TR' in f||'TE' in f){
      owner=new Map();
      for(const c of split(f.TR))owner.set(c,'RED');
      for(const c of split(f.TE))owner.set(c,'EMPTY');
      if(i)events.push({i,kind:'T'});
    }
    if(f.C){
      owner=new Map(owner);
      for(const entry of split(f.C)){
        const [cell,side]=entry.split(',');
        if(!/^[A-Z]+\d+$/.test(cell)||!['RED','BLUE'].includes(side)){invalid++;continue}
        owner.set(cell,side);
        events.push({i,kind:'C',cell,side});
      }
    }
    territories.push(owner);
    const added=new Map();
    for(const o of objects.values()){
      types.set(o.kind+':'+o.type,{kind:o.kind,type:o.type});
      if((i||o.kind==='R')&&o.kind!=='P'&&!prev.has(o.key)){
        const k=o.kind+':'+o.type;
        if(!added.has(k))added.set(k,{i,kind:o.kind,type:o.type,key:o.key,count:0});
        added.get(k).count++;
      }
    }
    for(const shot of shots){
      const {kind,type,shooter,team}=shot;
      if(kind==='G')flights.push({...shot,i});
      const k=JSON.stringify([kind,shooter,team]);
      if(!added.has(k))added.set(k,{i,kind,type,shooter,team,count:0,explosions:0,ticks:shot.ticks});
      added.get(k).count++;
      if(shot.hit)added.get(k).explosions++;
    }
    events.push(...added.values());
    prev=objects;
  }
  if(!lines.length)throw Error('В записи нет кадров.');
  const dt=Number.isFinite(+meta.period)&&+meta.period>0?+meta.period/20:0.5;
  const last=lines.length-1;
  // stop() can emit an additional event-only line with no entity snapshot.
  const tail=last>0&&/^\d\d:\d\d:\d\d(?:\s+[BG]=\S+)+\s*$/.test(lines[last]);
  const maxFlight=flights.reduce((n,f)=>Math.max(n,f.ticks/20),0);
  // Endpoints are logged on resolution. Only the enclosing snapshot is timed.
  // Index by end time so rewinding always produces the same result.
  function activeRpg(t){
    const active=[];
    let lo=0,hi=flights.length;
    while(lo<hi){
      const m=(lo+hi)>>1;
      if(flights[m].i*dt+dt<=t+1e-9)lo=m+1;else hi=m;
    }
    for(let j=lo;j<flights.length;j++){
      const f=flights[j],end=f.i*dt,duration=f.ticks/20;
      if(end>t+maxFlight+1e-9)break;
      if(t<end-duration-1e-9)continue;
      const progress=duration?Math.min(1,Math.max(0,1+(t-end)/duration)):1;
      active.push({...f,progress,age:t-end});
    }
    return active;
  }
  function get(i){
    if(!cache.has(i)){
      if(cache.size>=80)cache.delete(cache.keys().next().value);
      const decoded=frame(lines[i]);
      if(i===last&&tail)decoded.objects=get(i-1).objects;
      cache.set(i,decoded);
    }
    return cache.get(i);
  }
  // Give bullets flushed on stop a final interval in which to disappear.
  const duration=(last+Number(get(last).shots.some(s=>s.kind==='B')))*dt;
  function sample(t,smooth=true,bulletMs=220){
    t=Math.max(0,Math.min(duration,t));
    const p=Math.min(last,Math.max(0,t/dt)),i=Math.min(last,Math.floor(p+1e-8)),a=get(i);
    const opacity=bulletOpacity(t-i*dt,dt,bulletMs);
    const shots=opacity?a.shots.filter(o=>o.kind==='B').concat(activeRpg(t)):activeRpg(t);
    if(!smooth||i===last||p-i<1e-8)return {...a,i,shots,opacity,owner:territories[i]};
    const b=get(i+1),objects=new Map(),u=p-i;
    for(const [k,o] of a.objects){
      const n=b.objects.get(k);
      if(!n||o.type!==n.type){objects.set(k,o);continue}
      const delta=((n.yaw-o.yaw)%360+540)%360-180;
      objects.set(k,{...o,x:o.x+(n.x-o.x)*u,z:o.z+(n.z-o.z)*u,yaw:(o.yaw+delta*u+540)%360-180});
    }
    return {i,clock:a.clock,objects,shots,opacity,owner:territories[i]};
  }
  return {seats:i=>crew.frames[tail&&i===last?i-1:i],meta,dt,last,get,sample,events,chat,tail,types,skipped,invalid,duration};
}
