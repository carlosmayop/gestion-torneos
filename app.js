const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
// Tournaments are stored per account; without an account they use the plain key.
const DB_KEY='tm_tournaments_v1',ACCOUNT_KEY='tm_account_v1';
let account=localStorage.getItem(ACCOUNT_KEY);
const storeKey=(id=account)=>id?`${DB_KEY}:${id}`:DB_KEY;
// Shared link (#ver=ID): read-only view of one tournament that never touches this device's data.
const VIEW_ID=new URLSearchParams(location.hash.slice(1)).get('ver');
let tournaments=load(), currentId=null, activeTab='overview', deferredPrompt=null;
function load(){if(VIEW_ID)return [];try{return JSON.parse(localStorage.getItem(storeKey())||'[]')}catch{return []}}
function persist(){if(VIEW_ID)return;localStorage.setItem(storeKey(),JSON.stringify(tournaments));const s=$('#saveStatus');if(s)s.textContent='Guardado automáticamente · '+new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});window.dispatchEvent(new Event('tm:change'));}
function uid(){return Math.random().toString(36).slice(2,10)}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function current(){return tournaments.find(t=>t.id===currentId)}
function showHome(){currentId=null;$('#homeView').hidden=false;$('#tournamentView').hidden=true;renderHome()}
function showTournament(id){currentId=id;activeTab='overview';$('#homeView').hidden=true;$('#tournamentView').hidden=false;renderTournament()}
function renderHome(){
 const list=$('#tournamentList');list.innerHTML='';
 $('#emptyState').hidden=tournaments.length>0;
 tournaments.slice().sort((a,b)=>b.updated-a.updated).forEach(t=>{
  const done=allMatches(t).filter(m=>m.homeScore!==null).length, total=allMatches(t).length;
  const b=document.createElement('button');b.className='tournament-card';b.innerHTML=`<div class="card-top"><span class="trophy-icon">🏆</span><span class="status">● GUARDADO</span></div><h3>${esc(t.name)}</h3><div class="card-meta">${t.teams.length} equipos · ${t.groups.length} ${t.groups.length===1?'grupo':'grupos'}</div><div class="card-bottom"><span>${done}/${total} partidos jugados</span><span>ABRIR →</span></div>`;b.onclick=()=>showTournament(t.id);list.append(b)
 })
}
function roundRobin(ids){
 let a=[...ids];if(a.length%2)a.push(null);const n=a.length, rounds=[];
 for(let r=0;r<n-1;r++){const games=[];for(let i=0;i<n/2;i++){const x=a[i],y=a[n-1-i];if(x&&y)games.push({id:uid(),home:x,away:y,homeScore:null,awayScore:null})}rounds.push(games);a=[a[0],a[n-1],...a.slice(1,n-1)]}
 return rounds;
}
function allMatches(t){return t.groups.flatMap(g=>g.rounds.flat());}
function createTournament(data){
 const names=data.names.slice(0,data.count);while(names.length<data.count)names.push(`Equipo ${names.length+1}`);
 const groups=Array.from({length:data.groups},(_,i)=>({name:`Grupo ${groupLetter(i)}`,teams:[],rounds:[]}));
 names.sort(()=>Math.random()-.5).forEach((name,i)=>groups[i%data.groups].teams.push({id:uid(),name}));
 groups.forEach(g=>g.rounds=roundRobin(g.teams.map(x=>x.id)));
 const t={id:uid(),name:data.name,teams:names,groups,scoringMode:data.scoringMode||'standard',maxPoints:data.maxPoints||5,winPoints:data.win,drawPoints:data.draw,qualifiers:data.qualifiers,tieBreakers:data.tieBreakers||['gd','gf','wins'],fillMode:data.fillMode||'best',knockout:[],updated:Date.now()};
 setCourtCount(t,data.courts||2);tournaments.push(t);commit(t);showTournament(t.id);
}
// A, B... Z, AA, AB...
function groupLetter(i){return (i>=26?groupLetter(Math.floor(i/26)-1):'')+String.fromCharCode(65+i%26)}
// The match limit keeps a tournament well below the 1 MiB that a cloud document can hold.
const MAX_TEAMS=256,MAX_GROUPS=64,MAX_QUALIFIED=128,MAX_GROUP_MATCHES=4000;
function groupMatchCount(count,groups){let sum=0;for(let i=0;i<groups;i++){const n=Math.floor(count/groups)+(i<count%groups?1:0);sum+=n*(n-1)/2}return sum}
function teamName(t,id){return t.groups.flatMap(g=>g.teams).find(x=>x.id===id)?.name||'Por definir'}
function standings(t,g){
 const rows=g.teams.map(team=>({id:team.id,name:team.name,pj:0,pg:0,pe:0,pp:0,gf:0,gc:0,pts:0}));
 const map=Object.fromEntries(rows.map(r=>[r.id,r]));
 g.rounds.flat().forEach(m=>{if(m.homeScore===null||m.awayScore===null)return;const h=map[m.home],a=map[m.away];h.pj++;a.pj++;h.gf+=m.homeScore;h.gc+=m.awayScore;a.gf+=m.awayScore;a.gc+=m.homeScore;if(m.homeScore>m.awayScore){h.pg++;a.pp++;if(t.scoringMode!=='score')h.pts+=t.winPoints}else if(m.homeScore<m.awayScore){a.pg++;h.pp++;if(t.scoringMode!=='score')a.pts+=t.winPoints}else{h.pe++;a.pe++;if(t.scoringMode!=='score'){h.pts+=t.drawPoints;a.pts+=t.drawPoints}}if(t.scoringMode==='score'){h.pts+=m.homeScore;a.pts+=m.awayScore}});
 const criteria=t.tieBreakers||['gd','gf','wins'];
 const values={gd:r=>r.gf-r.gc,gf:r=>r.gf,wins:r=>r.pg};
 // Teams with the same value stay together; the groups are returned from best to worst.
 const split=(list,compare)=>{
  const sorted=[...list].sort(compare),out=[];
  sorted.forEach((r,i)=>{if(i&&compare(sorted[i-1],r)===0)out.at(-1).push(r);else out.push([r])});
  return out;
 };
 // Head-to-head: a small league with only the matches between the tied teams. Comparing them in pairs
 // would not give a valid order when A beats B, B beats C and C beats A.
 const headToHead=list=>{
  const mini=new Map(list.map(r=>[r.id,{pts:0,gf:0,gc:0}]));
  g.rounds.flat().forEach(m=>{
   const h=mini.get(m.home),a=mini.get(m.away);if(!h||!a||!completed(m))return;
   h.gf+=m.homeScore;h.gc+=m.awayScore;a.gf+=m.awayScore;a.gc+=m.homeScore;
   if(t.scoringMode==='score'){h.pts+=m.homeScore;a.pts+=m.awayScore}
   else if(m.homeScore>m.awayScore)h.pts+=t.winPoints;
   else if(m.homeScore<m.awayScore)a.pts+=t.winPoints;
   else{h.pts+=t.drawPoints;a.pts+=t.drawPoints}
  });
  return split(list,(x,y)=>{const a=mini.get(x.id),b=mini.get(y.id);return b.pts-a.pts||(b.gf-b.gc)-(a.gf-a.gc)||b.gf-a.gf});
 };
 const byName=(a,b)=>a.name.localeCompare(b.name);
 const untie=(list,level)=>{
  if(list.length<2)return list;
  const criterion=criteria[level];if(!criterion||criterion==='name')return [...list].sort(byName);
  if(criterion==='h2h'){
   const parts=headToHead(list);
   // If it separates some of them, it is applied again among those that are still tied.
   return parts.flatMap(p=>untie(p,parts.length>1?level:level+1));
  }
  return split(list,(a,b)=>values[criterion](b)-values[criterion](a)).flatMap(p=>untie(p,level+1));
 };
 return split(rows,(a,b)=>b.pts-a.pts).flatMap(p=>untie(p,0));
}
function tieBreakLabel(key){return ({h2h:'Directo',gd:'Diferencia',gf:'A favor',wins:'Victorias',name:'Alfabético'})[key]||key}
function completed(m){return m.homeScore!==null&&m.awayScore!==null}
function scoreText(m){return completed(m)?`${m.homeScore} – ${m.awayScore}`:'Por jugar'}
function randomInt(min,max){return Math.floor(Math.random()*(max-min+1))+min}
function randomMatchScore(t,cap,allowDraw=true){
 if(t.scoringMode==='score'){
  if(allowDraw&&Math.random()<.2){const goals=randomInt(0,Math.max(0,cap-1));return [goals,goals]}
  const winnerHome=Math.random()<0.5,loser=randomInt(0,Math.max(0,cap-1));
  return winnerHome?[cap,loser]:[loser,cap];
 }
 let a=randomInt(0,5),b=randomInt(0,5);
 if(!allowDraw&&a===b){if(a===5)b--;else b++}
 return [a,b];
}
function fillRandomGroupResults(t){
 // Fill only unplayed group matches; existing manually entered results are preserved.
 dropProvisionalBracket(t);
 allMatches(t).filter(m=>!completed(m)).forEach(m=>{
  [m.homeScore,m.awayScore]=randomMatchScore(t,t.maxPoints,true);
 });
 commit(t);renderTournament();
}
function playableMatches(round){return round.matches.filter(m=>m.home&&m.away&&!completed(m))}
function fillRandomRoundResults(t,ri){
 // Fill only this round's unplayed matches whose two teams are already known.
 const round=t.knockout?.[ri];if(!round)return;
 playableMatches(round).forEach(m=>{
  [m.homeScore,m.awayScore]=randomMatchScore(t,round.maxPoints??t.maxPoints,false);
  m.roundName=round.name;
 });
 advanceWinners(t);
 commit(t);renderTournament();
}
function randomRoundButton(round,ri){
 if(round.matches.every(m=>m.bye||completed(m)))return '';
 const ready=playableMatches(round).length>0;
 return `<button class="secondary-btn round-random-btn" data-random-round="${ri}" title="${ready?'Generar resultados aleatorios en esta ronda':'Esperando a la ronda anterior'}" ${ready?'':'disabled'}>Aleatorios</button>`;
}
// ---- Courts and order of play ----
// t.courts=[{id,name,active,match}]: match is the id of the match being played there.
// t.plan: ids of the pending group matches in playing order, computed for t.planCourts courts.
// Everything here changes only after a user action, never while rendering, so that
// two synchronized devices do not write different versions of the same tournament.
const MAX_COURTS=32;
const activeCourts=t=>(t.courts||[]).filter(c=>c.active);
function newCourt(t){
 const names=new Set((t.courts||[]).map(c=>c.name));let n=1;while(names.has(`Campo ${n}`))n++;
 return {id:uid(),name:`Campo ${n}`,active:true,match:null};
}
function setCourtCount(t,count){t.courts=[];while(t.courts.length<count)t.courts.push(newCourt(t))}
// Pending matches whose two teams are known: groups first, then the knockout rounds in order.
function schedulable(t){
 const pending=nextMatches(t);
 return pending.length?pending:(t.knockout||[]).flatMap(playableMatches);
}
function courtMatches(t){
 const byId=new Map(schedulable(t).map(m=>[m.id,m]));
 return (t.courts||[]).filter(c=>c.active&&byId.has(c.match)).map(court=>({court,match:byId.get(court.match)}));
}
function waitingMatches(t){
 const playing=new Set(courtMatches(t).map(x=>x.match.id)),list=schedulable(t).filter(m=>!playing.has(m.id));
 if(!nextMatches(t).length)return list;
 const order=new Map((t.plan||[]).map((id,i)=>[id,i]));
 return list.map((m,i)=>[order.get(m.id)??order.size+i,m]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
function upcomingMatches(t){return [...courtMatches(t).map(x=>x.match),...waitingMatches(t)]}
// Round number of every group match, and the group it belongs to.
function roundIndex(t){return new Map(t.groups.flatMap((g,gi)=>g.rounds.flatMap((r,ri)=>r.map(m=>[m.id,{group:gi,round:ri}]))))}
const PLAN_VERSION=2; // 2: every group plays its rounds in order
// Frees the courts whose match has ended and gives each free court the next match in the order.
function assignCourts(t){
 if(!t.courts)return;
 const valid=new Set(schedulable(t).map(m=>m.id)),where=roundIndex(t),returned=[],outdated=t.planVersion!==PLAN_VERSION;
 const pending=nextMatches(t),playing=new Set(t.courts.map(c=>c.match));
 // An order made by the previous version could have a round being played before an earlier one.
 const early=id=>outdated&&where.has(id)&&pending.some(m=>!playing.has(m.id)&&where.get(m.id).group===where.get(id).group&&where.get(m.id).round<where.get(id).round);
 const release=t.courts.filter(c=>c.match&&!(c.active&&valid.has(c.match)&&!early(c.match)));
 release.forEach(c=>{
  if(valid.has(c.match)&&!early(c.match))returned.push(c.match); // its court was closed: back to the head of the queue
  c.match=null;
 });
 const courts=activeCourts(t).length;
 if(!pending.length)t.plan=[];
 else{
  const known=new Set([...(t.plan||[]),...t.courts.map(c=>c.match),...returned]);
  if(outdated||t.planCourts!==courts||pending.some(m=>!known.has(m.id)))t.plan=buildPlan(t,Math.max(1,courts));
  returned.sort((a,b)=>where.get(a).round-where.get(b).round);
  t.plan=[...returned,...t.plan.filter(id=>valid.has(id)&&!returned.includes(id))];
 }
 t.planCourts=courts;t.planVersion=PLAN_VERSION;
 const busy=new Set(courtMatches(t).flatMap(x=>[x.match.home,x.match.away]));
 activeCourts(t).forEach(c=>{
  if(c.match)return;
  const waiting=waitingMatches(t),blocked=new Map(); // group -> first round that is still waiting
  const next=waiting.find(m=>{
   const w=where.get(m.id),free=!busy.has(m.home)&&!busy.has(m.away);
   if(!w||!pending.length)return free;
   if(!blocked.has(w.group))blocked.set(w.group,w.round);
   return free&&w.round===blocked.get(w.group);
  });
  if(!next)return;
  c.match=next.id;busy.add(next.home).add(next.away);
 });
 t.plan=t.plan.filter(id=>!t.courts.some(c=>c.match===id));
}
// Repeatable random numbers: two devices with the same tournament compute the same order.
function seededRandom(text){
 let a=0;for(const c of text)a=Math.imul(a^c.charCodeAt(0),2654435761)>>>0;
 return ()=>{a=a+0x6D2B79F5|0;let x=Math.imul(a^a>>>15,1|a);x=x+Math.imul(x^x>>>7,61|x)^x;return ((x^x>>>14)>>>0)/4294967296};
}
// Order of the pending group matches. Each group always plays its rounds in order. Within that rule
// it looks for the lowest cost of:
// - rest: with C courts, a team should have at least 2C matches between two of its own
//   (less than C would mean playing two matches at the same time);
// - balance: every group should advance in proportion to its size, so that all end together.
function buildPlan(t,C){
 const random=seededRandom(t.id),pick=n=>Math.floor(random()*n);
 const all=allMatches(t),onCourt=courtMatches(t).map(x=>x.match),busy=new Set(onCourt.map(m=>m.id)),where=roundIndex(t);
 const total=t.groups.map(g=>g.rounds.flat().length),started=total.map(()=>0);
 const done=all.filter(completed);[...done,...onCourt].forEach(m=>started[where.get(m.id).group]++);
 const offset=done.length+onCourt.length,last0=new Map();
 // Latest known matches, so that the plan also respects the rest of those who have just played.
 const recent=[...done.filter(m=>m.doneAt).sort((a,b)=>a.doneAt-b.doneAt).slice(-2*C),...onCourt];
 recent.forEach((m,i)=>{last0.set(m.home,i-recent.length);last0.set(m.away,i-recent.length)});
 const rest=gap=>gap<C?100+10*(C-gap):gap<2*C?10+10*(2*C-gap)/C:0;
 const lag=(g,k,pos)=>(pos+offset+.5)/all.length*total[g]-(k+.5); // >0: the group is late
 // An order is the sequence of groups (turns) plus the matches of each group, sorted by round (lists).
 const lists=t.groups.map(g=>g.rounds.flat().filter(m=>!completed(m)&&!busy.has(m.id))),turns=[];
 const cost=()=>{
  const last=new Map(last0),k=[...started],used=total.map(()=>0);let sum=0;
  for(let pos=0;pos<turns.length;pos++){
   const g=turns[pos],m=lists[g][used[g]++],l=lag(g,k[g]++,pos);sum+=l*l;
   for(const id of [m.home,m.away]){if(last.has(id))sum+=rest(pos-last.get(id));last.set(id,pos)}
  }
  return sum;
 };
 const sameRound=(g,a,b)=>where.get(lists[g][a].id).round===where.get(lists[g][b].id).round;
 // Start from a greedy order...
 const n=lists.reduce((sum,l)=>sum+l.length,0),used=total.map(()=>0),last=new Map(last0);
 for(let pos=0;pos<n;pos++){
  let best=null,bestScore=Infinity;
  lists.forEach((list,g)=>{
   for(let i=used[g];i<list.length&&sameRound(g,i,used[g]);i++){
    const gap=id=>last.has(id)?rest(pos-last.get(id)):0;
    const score=gap(list[i].home)+gap(list[i].away)-3*lag(g,started[g]+used[g],pos)+1e-3*g;
    if(score<bestScore){best=[g,i];bestScore=score}
   }
  });
  const [g,i]=best,list=lists[g],u=used[g]++;[list[u],list[i]]=[list[i],list[u]];
  turns.push(g);last.set(list[u].home,pos);last.set(list[u].away,pos);
 }
 // ...and improve it by exchanging turns, or matches of the same round.
 let current=cost();const tries=n<3?0:Math.min(12000,Math.round(2.5e6/n));
 for(let i=0;i<tries&&current>0;i++){
  let undo;const a=pick(n),b=pick(n),kind=random();
  if(kind<.4){
   const g=turns[a],list=lists[g],x=pick(list.length),y=pick(list.length);if(x===y||!sameRound(g,x,y))continue;
   undo=()=>{[list[x],list[y]]=[list[y],list[x]]};undo();
  }else{
   if(turns[a]===turns[b])continue;
   const move=(x,y)=>turns.splice(y,0,turns.splice(x,1)[0]);
   if(kind<.75){undo=()=>{[turns[a],turns[b]]=[turns[b],turns[a]]};undo()}else{move(a,b);undo=()=>move(b,a)}
  }
  const next=cost();if(next<=current)current=next;else undo();
 }
 const taken=total.map(()=>0);return turns.map(g=>lists[g][taken[g]++].id);
}
function commit(t){assignCourts(t);t.updated=Date.now();persist()}
function matchInfo(t,m){
 for(const g of t.groups){const i=g.rounds.findIndex(r=>r.includes(m));if(i>=0)return {label:`${g.name} · Jornada ${i+1}`,stage:'group'}}
 return {label:t.knockout.find(r=>r.matches.includes(m))?.name||'',stage:'ko'};
}
let courtsOpen=false;
function courtsPanelHTML(t){
 if(VIEW_ID)return '';
 return `<details class="panel up-panel courts-panel" ${courtsOpen?'open':''}><summary>Campos <span class="status">${activeCourts(t).length} DE ${t.courts.length} DISPONIBLES</span></summary><p class="muted">Si cierras un campo, su partido pasa a ser el siguiente de la lista.</p>${t.courts.map(c=>`<div class="court-row"><input type="text" maxlength="30" value="${esc(c.name)}" data-court-name="${c.id}" aria-label="Nombre del campo"><label class="court-toggle"><input type="checkbox" data-court-active="${c.id}" ${c.active?'checked':''}> Disponible</label><button class="danger-ghost" data-court-remove="${c.id}" aria-label="Quitar ${esc(c.name)}" ${t.courts.length===1?'disabled':''}>Quitar</button></div>`).join('')}<button class="secondary-btn" id="addCourt" ${t.courts.length>=MAX_COURTS?'disabled':''}>＋ Añadir campo</button></details>`;
}
function upcomingHTML(t){
 if(!t.courts)return VIEW_ID?'<div class="result-empty">El orden de los partidos todavía no está disponible.</div>':`<div class="panel"><h3>¿Cuántos campos hay?</h3><p class="muted">Con este dato se reparten los partidos y se calcula el orden de juego. Después podrás añadir, cerrar o renombrar campos.</p><label class="fill-choice">Número de campos<input id="courtSetup" type="number" min="1" max="${MAX_COURTS}" value="2"></label><button class="primary-btn" id="courtSetupBtn">Organizar partidos →</button></div>`;
 const playing=new Map(courtMatches(t).map(x=>[x.court.id,x.match])),waiting=waitingMatches(t),active=activeCourts(t);
 const versus=m=>`<div class="up-teams"><b>${esc(teamName(t,m.home))}</b><span>vs</span><b>${esc(teamName(t,m.away))}</b></div>`;
 if(!playing.size&&!waiting.length){
  const text=!t.qualifiers?'No quedan partidos por jugar.':!t.knockout?.length?`La fase de grupos ha terminado.${VIEW_ID?'':' Genera el cuadro en la pestaña Eliminatorias para ver los siguientes partidos.'}`:t.knockout.at(-1).matches.every(completed)&&winnerOf(t.knockout.at(-1).matches[0])?`Torneo terminado. Campeón: ${teamName(t,winnerOf(t.knockout.at(-1).matches[0]))}.`:'No hay partidos con los dos equipos definidos. Revisa si alguna eliminatoria ha quedado en empate.';
  return `<div class="result-empty">${esc(text)}</div>${courtsPanelHTML(t)}`;
 }
 // As many matches as twice the courts, and never fewer than 4.
 const next=waiting.slice(0,Math.max(4,active.length*2)-playing.size);
 const court=c=>{
  const m=playing.get(c.id),info=m&&matchInfo(t,m);
  return `<article class="court-card ${m?'':'idle'}"><header><strong>${esc(c.name)}</strong>${m?`<span>${esc(info.label)}</span>`:'<span>Libre</span>'}</header>${m?`${versus(m)}<button class="match-action" data-score="${m.id}" data-stage="${info.stage}">Añadir resultado</button>`:`<p>${waiting.length?'Esperando a que terminen de jugar los equipos de los siguientes partidos.':'No quedan partidos en espera.'}</p>`}</article>`;
 };
 return `<section class="panel up-panel"><div class="group-title"><h3>En juego</h3><span class="status">${playing.size} ${playing.size===1?'PARTIDO':'PARTIDOS'}</span></div>${active.length?`<div class="court-grid">${active.map(court).join('')}</div>`:'<div class="result-empty">No hay ningún campo disponible.</div>'}</section><section class="panel up-panel"><div class="group-title"><h3>Siguientes</h3><span class="status">${waiting.length} EN ESPERA</span></div>${next.length?`<ol class="up-list">${next.map((m,i)=>`<li><span class="up-order">${i+1}</span>${versus(m)}<small>${esc(matchInfo(t,m).label)}</small></li>`).join('')}</ol>`:'<div class="result-empty">No hay más partidos en espera.</div>'}</section>${courtsPanelHTML(t)}`;
}
function renderTournament(){
 const t=current();if(!t)return showHome();
 $('#tournamentTitle').textContent=t.name;$('#tournamentMeta').textContent=`${t.teams.length} EQUIPOS · ${t.groups.length} ${t.groups.length===1?'GRUPO':'GRUPOS'}`;
 $$('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===activeTab));renderTab();
}
function renderTab(){
 // Rendering again must not lose the place in the bracket.
 const box=$('.bracket-scroll'),place=box&&[box.scrollLeft,box.scrollTop];
 drawTab();
 if(place)$('.bracket-scroll')?.scrollTo(...place);
}
function drawTab(){
 const t=current(),root=$('#tabContent');if(!t)return;
 if(activeTab==='overview'){
  const matches=allMatches(t),played=matches.filter(completed).length;
  root.innerHTML=`<div class="stats-grid"><div class="stat"><strong>${t.teams.length}</strong><span>Equipos</span></div><div class="stat"><strong>${t.groups.length}</strong><span>Grupos</span></div><div class="stat"><strong>${matches.length}</strong><span>Partidos</span></div><div class="stat"><strong>${played}</strong><span>Jugados</span></div></div><div class="group-grid">${t.groups.map(g=>`<div class="panel"><div class="group-title"><h3>${esc(g.name)}</h3><span class="status">${g.teams.length} EQUIPOS</span></div>${g.teams.map(x=>`<span class="team-chip">${esc(x.name)}</span>`).join('')}</div>`).join('')}</div><div class="two-col"><div class="panel"><h3>Próximos partidos</h3>${(t.courts?upcomingMatches(t):nextMatches(t)).slice(0,4).map(m=>miniMatch(t,m)).join('')||'<p class="muted">No quedan partidos pendientes.</p>'}</div><div class="panel"><h3>Formato del torneo</h3><div class="mini-list">${t.scoringMode==='score'?`<div class="mini-item"><span>Sistema de puntuación</span><b>Puntos según marcador</b></div><div class="mini-item"><span>Final de cada partido</span><b>Al llegar a ${t.maxPoints} puntos (o empate en grupos)</b></div>`:`<div class="mini-item"><span>Victoria</span><b>${t.winPoints} puntos</b></div><div class="mini-item"><span>Empate</span><b>${t.drawPoints} punto(s)</b></div>`}${t.courts?`<div class="mini-item"><span>Campos disponibles</span><b>${activeCourts(t).length} de ${t.courts.length}</b></div>`:''}<div class="mini-item"><span>Clasificados por grupo</span><b>${t.qualifiers||'Sin eliminatorias'}</b></div>${fillOverview(t)}<div class="mini-item"><span>Desempates</span><b>${(t.tieBreakers||['gd','gf','wins']).map(tieBreakLabel).join(' → ')}</b></div></div></div></div>`;
 }else if(activeTab==='upcoming'){
  root.innerHTML=upcomingHTML(t);
 }else if(activeTab==='matches'){
  const pending=nextMatches(t).length;
  root.innerHTML=`<div class="panel test-tools"><div><h3>Resultados aleatorios</h3><p class="muted">${pending?'Rellena los partidos de grupo pendientes. No modifica resultados ya introducidos ni las eliminatorias.':'Todos los partidos de la fase de grupos tienen resultado.'}</p></div><button class="secondary-btn" id="randomGroups" ${pending?'':'disabled'}>Generar resultados de grupos</button></div>`+t.groups.map(g=>`<div class="panel"><div class="group-title"><h3>${esc(g.name)}</h3><span class="status">${g.rounds.length} JORNADAS</span></div>${g.rounds.map((round,i)=>`<div class="round-block"><div class="round-head"><h3>Jornada ${i+1}</h3><span>${round.filter(completed).length}/${round.length} partidos</span></div><div class="match-list">${round.map(m=>matchHTML(t,m,'group')).join('')||'<div class="result-empty">Jornada de descanso</div>'}</div></div>`).join('')}</div>`).join('');
 }else if(activeTab==='table'){
  root.innerHTML=`<p class="section-note">${t.scoringMode==='score'?'Cada equipo suma en la clasificación los puntos que consigue en el marcador de cada partido.':'Clasificación calculada automáticamente según victorias, empates y derrotas.'} Desempates según el orden configurado al crear el torneo.</p><div class="group-grid">${t.groups.map(g=>`<div class="panel"><h3>${esc(g.name)}</h3>${tableHTML(t,g)}</div>`).join('')}</div>`;
 }else if(activeTab==='knockout'){
  root.innerHTML=knockoutHTML(t);
 }else if(activeTab==='results'){
  const played=allMatches(t).filter(completed);const ko=(t.knockout||[]).flatMap(r=>r.matches).filter(completed);
  root.innerHTML=`<div class="panel"><div class="group-title"><h3>Historial de resultados</h3><span class="status">${played.length+ko.length} RESULTADOS</span></div>${played.length+ko.length?`<h3 class="eyebrow">FASE DE GRUPOS</h3>${t.groups.map(g=>g.rounds.flat().filter(completed).map(m=>resultRow(t,m,g.name)).join('')).join('')}<h3 class="eyebrow" style="margin-top:22px">ELIMINATORIAS</h3>${ko.map(m=>resultRow(t,m,m.roundName||'Fase final')).join('')}`:`<div class="result-empty">Todavía no hay resultados.${VIEW_ID?'':' Introduce marcadores en la pestaña Partidos.'}</div>`}</div>`;
 }
}
function fillOverview(t){
 if(!t.qualifiers)return '';
 const plan=bracketPlan(t.groups.length*t.qualifiers,t.teams.length);
 return plan.missing?`<div class="mini-item"><span>Completar cuadro</span><b>${fillLabel(fillModeFor(t,plan))}</b></div>`:'';
}
function nextMatches(t){return allMatches(t).filter(m=>!completed(m))}
function miniMatch(t,m){return `<div class="mini-item"><span>${esc(teamName(t,m.home))} – ${esc(teamName(t,m.away))}</span><span>${scoreText(m)}</span></div>`}
function matchHTML(t,m,stage){return `<div class="match-row"><span class="match-team">${esc(teamName(t,m.home))}</span><strong class="score ${completed(m)?'':'pending'}">${scoreText(m)}</strong><span class="match-team">${esc(teamName(t,m.away))}</span><button class="match-action" data-score="${m.id}" data-stage="${stage}">${completed(m)?'Editar':'Añadir resultado'}</button></div>`}
function tableHTML(t,g){
 const rows=standings(t,g),qual=t.qualifiers;
 // When points come from the score, wins, draws, losses and difference are not relevant.
 if(t.scoringMode==='score')return `<div class="table-wrap"><table class="standings compact"><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>PUNTOS</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="rank ${i<qual?'qualified':''}">${i+1}</td><td>${esc(r.name)} ${i<qual?'<span class="qualified">●</span>':''}</td><td>${r.pj}</td><td class="points">${r.pts}</td></tr>`).join('')}</tbody></table></div>`;
 return `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>DG</th><th>PTS</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="rank ${i<qual?'qualified':''}">${i+1}</td><td>${esc(r.name)} ${i<qual?'<span class="qualified">●</span>':''}</td><td>${r.pj}</td><td>${r.pg}</td><td>${r.pe}</td><td>${r.pp}</td><td>${r.gf-r.gc}</td><td class="points">${r.pts}</td></tr>`).join('')}</tbody></table></div>`;
}
function resultRow(t,m,label){return `<div class="mini-item"><span><b>${esc(label)}</b> · ${esc(teamName(t,m.home))} – ${esc(teamName(t,m.away))}</span><b>${m.homeScore} – ${m.awayScore}</b></div>`}
// Size of the bracket and how many places the direct qualifiers leave empty.
function bracketPlan(total,teamCount){
 let size=1;while(size<total)size*=2;
 const missing=size-total;
 return {total,size,missing,canBest:teamCount-total>=missing};
}
function fillModeFor(t,plan){return plan.canBest&&t.fillMode!=='byes'?'best':'byes'}
function fillLabel(mode){return mode==='byes'?'Exentos en la primera ronda':'Mejores no clasificados'}
function newMatch(home=null,away=null){return {id:uid(),home,away,homeScore:null,awayScore:null}}
// Compares teams of different groups: position first, then averages per match,
// because groups may have different sizes. Head-to-head does not apply here.
function compareAcrossGroups(t,a,b){
 if(a.pos!==b.pos)return a.pos-b.pos;
 const avg=f=>f(b)/(b.pj||1)-f(a)/(a.pj||1);
 const values={gd:r=>r.gf-r.gc,gf:r=>r.gf,wins:r=>r.pg};
 for(const f of [r=>r.pts,...(t.tieBreakers||['gd','gf','wins']).map(c=>values[c]).filter(Boolean)]){
  const result=avg(f);if(Math.abs(result)>1e-9)return result;
 }
 return a.name.localeCompare(b.name);
}
// Teams that enter the bracket, best first: by position in their group and then by averages.
// The first plan.total are the direct qualifiers; the rest, the ones that fill the empty places.
function qualifiedRows(t,plan){
 const rows=t.groups.flatMap((g,gi)=>standings(t,g).map((r,pos)=>({...r,pos,group:gi}))).sort((a,b)=>compareAcrossGroups(t,a,b));
 return rows.slice(0,plan.total+(plan.missing&&fillModeFor(t,plan)==='best'?plan.missing:0));
}
function firstRound(t){
 const plan=bracketPlan(t.groups.length*t.qualifiers,t.teams.length);
 if(plan.size<2)return [];
 const seeds=qualifiedRows(t,plan).map((r,rank)=>({...r,rank})),byes=plan.size-seeds.length;
 // Standard seeding (1-8, 4-5, 2-7, 3-6): the best seeds get the byes and meet as late as possible.
 let order=[0];while(order.length<plan.size){const n=order.length*2;order=order.flatMap(x=>[x,n-1-x])}
 const slot=[];order.forEach((rank,i)=>slot[rank]=i);
 // Teams with the same position are exchanged among themselves to get, in this order of priority:
 // 1) first and second of a group in opposite halves, so that they can only meet in the final;
 // 2) group winners in their standard places; 3) byes for the best ones;
 // 4) teams of the same group meeting as late as possible.
 const lastRound=Math.log2(plan.size)-1,ranks=t.groups.map(()=>[]);
 seeds.forEach((s,rank)=>ranks[s.group].push(rank));
 const groupCost=g=>{
  let sum=0;const list=ranks[g];
  for(const rank of list)if(!seeds[rank].pos)sum+=1e7*Math.abs(seeds[rank].rank-rank);
  for(const rank of list)if(rank<byes&&seeds[rank].rank>=byes)sum+=1e6*(1+seeds[rank].rank-byes);
  for(let i=0;i<list.length;i++)for(let k=i+1;k<list.length;k++){
   const a=list[i],b=list[k],round=31-Math.clz32(slot[a]^slot[b]); // round in which they would meet
   if(round<lastRound)sum+=seeds[a].pos+seeds[b].pos===1?1e9:4**(lastRound-round);
  }
  return sum;
 };
 const swap=(a,b)=>{
  const ga=seeds[a].group,gb=seeds[b].group;
  if(ga!==gb){ranks[ga][ranks[ga].indexOf(a)]=b;ranks[gb][ranks[gb].indexOf(b)]=a}[seeds[a],seeds[b]]=[seeds[b],seeds[a]];
 };
 // Group winners are only moved if there is no other way to meet the first condition.
 const improve=winners=>{for(let improved=true,pass=0;improved&&pass<20;pass++){
  improved=false;
  for(let a=0;a<seeds.length;a++)for(let b=a+1;b<seeds.length&&seeds[b].pos===seeds[a].pos;b++){
   if(!winners&&!seeds[a].pos)continue;
   const ga=seeds[a].group,gb=seeds[b].group,before=groupCost(ga)+groupCost(gb);swap(a,b);
   if(groupCost(ga)+groupCost(gb)<before)improved=true;else swap(a,b);
  }
 }};
 improve(false);if(ranks.some((r,g)=>groupCost(g)>=1e9))improve(true);
 // Last resort for a first-round match inside a group: exchange its lower seed with that of another match.
 const last=plan.size-1,clash=rank=>last-rank<seeds.length&&seeds[rank].group===seeds[last-rank].group;
 const apart=()=>ranks.every((r,g)=>groupCost(g)<1e9),wasApart=apart();
 for(let rank=byes;rank<plan.size/2;rank++){
  if(!clash(rank))continue;
  for(let d=1;d<plan.size/2;d++){
   const other=[rank+d,rank-d].find(o=>{
    if(o<byes||o>=plan.size/2)return false;
    swap(last-rank,last-o);if(!clash(rank)&&!clash(o)&&(!wasApart||apart()))return true;
    swap(last-rank,last-o);return false;
   });
   if(other!==undefined)break;
  }
 }
 const first=[];
 for(let i=0;i<order.length;i+=2){const a=seeds[order[i]],b=seeds[order[i+1]];first.push(b?newMatch(a.id,b.id):{...newMatch(a.id),bye:true})}
 return first;
}
// Who takes each place of the bracket: "group-position" for direct qualifiers, plus the extra teams.
function bracketPlaces(t){
 const plan=bracketPlan(t.groups.length*t.qualifiers,t.teams.length),rows=qualifiedRows(t,plan);
 return {direct:new Map(rows.slice(0,plan.total).map(r=>[`${r.group}-${r.pos}`,r.id])),extra:rows.slice(plan.total).map(r=>r.id)};
}
function fillChoiceHTML(t){
 const plan=bracketPlan(t.groups.length*t.qualifiers,t.teams.length);if(plan.size<2||!plan.missing)return '';
 const mode=fillModeFor(t,plan);
 return `<label class="fill-choice">Cómo completar el cuadro<select id="fillModeChoice"><option value="best" ${mode==='best'?'selected':''} ${plan.canBest?'':'disabled'}>${fillLabel('best')}</option><option value="byes" ${mode==='byes'?'selected':''}>${fillLabel('byes')}</option></select><span class="label-note">${fillNote(plan)}</span></label>`;
}
function fillNote(plan){
 const places=plan.missing===1?'falta 1 equipo':`faltan ${plan.missing} equipos`;
 return `Hay ${plan.total} clasificados y ${places} para un cuadro de ${plan.size}. ${plan.canBest?'Pueden entrar los mejores no clasificados, o pasar la primera ronda sin jugar los mejores clasificados.':'No quedan suficientes equipos sin clasificar, así que los mejores clasificados pasan la primera ronda sin jugar.'}`;
}
function generateKnockout(t){
 const q=t.qualifiers;if(!q||!allMatches(t).every(completed))return [];
 const first=firstRound(t);if(!first.length)return [];
 t.knockout=buildRounds(t,first);persist();
}
function buildRounds(t,first){
 const rounds=[{name:roundName(first.length),matches:first,maxPoints:t.maxPoints}];
 while(rounds[rounds.length-1].matches.length>1){const prev=rounds[rounds.length-1].matches;const next=[];for(let i=0;i<prev.length/2;i++)next.push({id:uid(),home:null,away:null,homeScore:null,awayScore:null});rounds.push({name:roundName(next.length),matches:next,maxPoints:t.maxPoints})}
 return rounds;
}
function roundName(n){return n===1?'Final':n===2?'Semifinales':n===4?'Cuartos de final':n===8?'Octavos de final':`Ronda de ${n*2}`}
function winnerOf(m){
 if(m.bye)return m.home;
 if(!completed(m)||m.homeScore===m.awayScore)return null;
 return m.homeScore>m.awayScore?m.home:m.away;
}
function advanceWinners(t){
 const rounds=t.knockout||[];
 rounds.slice(0,-1).forEach((r,ri)=>r.matches.forEach((m,i)=>{
  const winner=winnerOf(m);if(winner)rounds[ri+1].matches[Math.floor(i/2)][i%2?'away':'home']=winner;
 }));
}
// Removes from the next round the team that came out of match i, together with every
// result that depended on it. Returns a description of each deleted result.
function releaseWinner(t,rounds,ri,i){
 const next=rounds[ri+1]?.matches[Math.floor(i/2)];if(!next)return [];
 const deleted=completed(next)?[resultLabel(t,rounds[ri+1],next),...releaseWinner(t,rounds,ri+1,Math.floor(i/2))]:[];
 next[i%2?'away':'home']=null;next.homeScore=next.awayScore=null;delete next.doneAt;
 return deleted;
}
function resultLabel(t,round,m){return `${round.name}: ${teamName(t,m.home)} ${m.homeScore} – ${m.awayScore} ${teamName(t,m.away)}`}
function confirmDeleted(deleted){
 return !deleted.length||confirm(`Este cambio altera los cruces de las eliminatorias. Se ${deleted.length===1?'borrará este resultado':`borrarán estos ${deleted.length} resultados`}:\n\n${deleted.map(x=>'· '+x).join('\n')}\n\n¿Continuar?`);
}
// Both functions return false, leaving the tournament untouched, if the user cancels.
function saveKnockoutScore(t,id,homeScore,awayScore){
 const rounds=structuredClone(t.knockout),ri=rounds.findIndex(r=>r.matches.some(x=>x.id===id));
 const i=rounds[ri].matches.findIndex(x=>x.id===id),m=rounds[ri].matches[i],before=winnerOf(m);
 if(!completed(m))m.doneAt=Date.now();
 Object.assign(m,{homeScore,awayScore,roundName:rounds[ri].name});
 const deleted=winnerOf(m)===before?[]:releaseWinner(t,rounds,ri,i);
 if(!confirmDeleted(deleted))return false;
 t.knockout=rounds;advanceWinners(t);return true;
}
function saveGroupScore(t,m,homeScore,awayScore){
 dropProvisionalBracket(t);if(!completed(m))m.doneAt=Date.now();
 if(!t.knockout?.length){Object.assign(m,{homeScore,awayScore});return true}
 const previous={homeScore:m.homeScore,awayScore:m.awayScore};
 // Each place of the bracket keeps its position; only the team that takes it can change.
 const before=bracketPlaces(t);Object.assign(m,{homeScore,awayScore});const after=bracketPlaces(t),replace=new Map();
 before.direct.forEach((id,place)=>replace.set(id,after.direct.get(place)));
 const incoming=after.extra.filter(id=>!before.extra.includes(id));
 before.extra.forEach(id=>replace.set(id,after.extra.includes(id)?id:incoming.shift()));
 if([...replace].every(([id,next])=>id===next))return true;
 let rounds=structuredClone(t.knockout),deleted=[];
 const teams=rounds[0].matches.flatMap(x=>x.bye?[x.home]:[x.home,x.away]);
 if(teams.length===replace.size&&teams.every(id=>replace.has(id)))rounds[0].matches.forEach((old,i)=>{
  const home=replace.get(old.home),away=old.bye?null:replace.get(old.away);
  if(home===old.home&&away===old.away)return;
  if(completed(old))deleted.push(resultLabel(t,rounds[0],old));
  deleted.push(...releaseWinner(t,rounds,0,i));
  rounds[0].matches[i]={...newMatch(home,away),...(old.bye?{bye:true}:{})};
 });
 else{ // The bracket does not match the previous standings (made by an older version): rebuild it.
  deleted=rounds.flatMap(r=>r.matches.filter(completed).map(x=>resultLabel(t,r,x)));
  rounds=buildRounds(t,firstRound(t));
 }
 if(!confirmDeleted(deleted)){Object.assign(m,previous);return false}
 t.knockout=rounds;advanceWinners(t);return true;
}
// A bracket built before the groups ended (older versions allowed it) is provisional.
function dropProvisionalBracket(t){if(t.knockout?.length&&nextMatches(t).length)t.knockout=[]}
function knockoutHTML(t){
 if(!t.qualifiers)return '<div class="result-empty">Este torneo está configurado sin fase eliminatoria.</div>';
 if(VIEW_ID&&(nextMatches(t).length||!t.knockout?.length))return '<div class="result-empty">El cuadro aparecerá aquí cuando se genere, al terminar la fase de grupos.</div>';
 const pending=nextMatches(t).length;
 if(pending&&t.knockout?.length){dropProvisionalBracket(t);persist()}
 if(pending)return `<div class="panel"><h3>Fase eliminatoria</h3><p class="muted">Para generar los cruces, primero completa todos los partidos de la fase de grupos. ${pending===1?'Queda 1 partido':`Quedan ${pending} partidos`} por jugar.</p><p class="section-note">Clasificados por grupo: ${t.qualifiers}.</p><button class="primary-btn" id="generateKO" disabled>Generar eliminatorias →</button></div>`;
 if(!t.knockout?.length)return `<div class="panel"><h3>Fase eliminatoria</h3><p class="muted">La fase de grupos ha terminado. Ya puedes generar los cruces.</p>${fillChoiceHTML(t)}<button class="primary-btn" id="generateKO">Generar eliminatorias →</button></div>`;
 advanceWinners(t);persist();
 return bracketHTML(t);
}
// ---- Bracket drawing ----
// view: from = first round shown (null: automatic); zoom = scale of the drawing.
const BRACKET={card:204,gap:52,row:32,head:78,top:18};
let bracketView={id:null,from:null,zoom:1};
function bracketFrom(t){
 if(bracketView.id!==t.id)bracketView={id:t.id,from:null,zoom:1};
 if(bracketView.from!==null&&bracketView.from<t.knockout.length)return bracketView.from;
 // A very tall first round is only useful while it is being played.
 if(t.knockout[0].matches.length<=16)return 0;
 const current=t.knockout.findIndex(r=>r.matches.some(m=>!m.bye&&!completed(m)));
 return current<0?Math.max(0,t.knockout.length-4):current;
}
function bracketHTML(t){
 const from=bracketFrom(t),rounds=t.knockout.slice(from),{card:W,gap:G,row:R,head:H,top}=BRACKET;
 const n=rounds[0].matches.length,step=R*2+(n>16?16:30),width=(rounds.length+1)*W+rounds.length*G+4,height=H+top*2+n*step;
 const x=c=>c*(W+G)+2,y=(c,i)=>H+top+(i+.5)*step*2**c; // vertical centre of match i in column c
 const courts=new Map(courtMatches(t).map(o=>[o.match.id,o.court.name])),champion=winnerOf(rounds.at(-1).matches[0]);
 const lines={off:'',on:''},arrow=(c,i,toY)=>{
  const x1=x(c)+W,mid=x1+G/2-3;lines[winnerOf(rounds[c].matches[i])?'on':'off']+=`M${x1} ${y(c,i)}H${mid}V${toY}H${x(c+1)-7}`;
 };
 rounds.forEach((r,c)=>r.matches.forEach((m,i)=>arrow(c,i,c===rounds.length-1?y(c,i):y(c+1,Math.floor(i/2))+(i%2?R/2:-R/2))));
 const team=(m,side)=>{
  const id=m[side],bye=m.bye&&side==='away',name=id?teamName(t,id):bye?'Exento':'Por definir',score=m[side+'Score'];
  return `<span class="bk-team ${id&&winnerOf(m)===id?'winner':''} ${id?'':'empty'} ${winnerOf(m)&&winnerOf(m)!==id?'loser':''}"><span>${esc(name)}</span><b>${score??''}</b></span>`;
 };
 const cell=(m,c,i)=>{
  const open=m.home&&m.away&&!VIEW_ID,tag=open?'button':'div',court=courts.get(m.id);
  const label=open?` data-score="${m.id}" data-stage="ko" title="${completed(m)?'Editar resultado':'Añadir resultado'}" aria-label="${completed(m)?'Editar resultado':'Añadir resultado'}: ${esc(teamName(t,m.home))} – ${esc(teamName(t,m.away))}"`:'';
  return `<${tag} class="bk-match ${m.bye?'bye':''} ${m.home&&m.away&&!completed(m)?'ready':''}" style="left:${x(c)}px;top:${y(c,i)-R}px"${label}>${court?`<span class="bk-court">${esc(court)}</span>`:''}${team(m,'home')}${team(m,'away')}</${tag}>`;
 };
 const head=(r,c)=>{
  const ri=from+c,played=r.matches.filter(m=>!m.bye),locked=VIEW_ID||r.matches.some(completed);
  const cap=t.scoringMode==='score'?`<label class="bk-cap" title="${locked?'Ronda ya iniciada':'Puntos para ganar en esta ronda'}">A <input class="round-cap-input" type="number" min="1" max="99" value="${r.maxPoints??t.maxPoints}" data-round-cap="${ri}" aria-label="Puntos para ganar en ${esc(r.name)}" ${locked?'disabled':''}> puntos</label>`:'';
  return `<div class="bk-head" style="left:${x(c)}px;width:${W}px"><div><strong>${esc(r.name)}</strong><small>${played.filter(completed).length}/${played.length}</small></div><div>${cap}${randomRoundButton(r,ri)}</div></div>`;
 };
 const options=t.knockout.map((r,i)=>`<button class="view-btn ${i===from?'active':''}" data-bracket-from="${i}" aria-pressed="${i===from}">${i===0?'Cuadro completo':'Desde '+esc(r.name.toLowerCase())}</button>`).slice(0,Math.max(1,t.knockout.length-1)).join('');
 const zoom=Math.round(bracketView.zoom*100);
 return `<div class="panel bracket-panel"><div class="group-title"><h3>Cuadro eliminatorio</h3><button class="secondary-btn" id="resetKO">Regenerar cuadro</button></div><p class="section-note">Pulsa un partido para añadir o editar su resultado. El ganador avanza siguiendo la flecha.</p><div class="bracket-tools"><div class="view-group">${options}</div><div class="view-group"><button class="view-btn" data-zoom="out" aria-label="Alejar" ${zoom<=30?'disabled':''}>−</button><span>${zoom}%</span><button class="view-btn" data-zoom="in" aria-label="Acercar" ${zoom>=150?'disabled':''}>＋</button><button class="view-btn" data-zoom="fit">Ajustar al ancho</button></div></div><div class="bracket-scroll" tabindex="0" role="region" aria-label="Cuadro eliminatorio"><div class="bracket" data-width="${width}" style="width:${width}px;height:${height}px;zoom:${bracketView.zoom}"><div class="bk-heads" style="height:${H}px">${rounds.map(head).join('')}<div class="bk-head" style="left:${x(rounds.length)}px;width:${W}px"><div><strong>Campeón</strong></div></div></div><svg class="bk-lines" width="${width}" height="${height}" aria-hidden="true"><defs>${['off','on'].map(k=>`<marker id="bk-${k}" class="${k}" viewBox="0 0 8 8" refX="2" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker>`).join('')}</defs>${['off','on'].map(k=>lines[k].split(/(?=M)/).filter(Boolean).map(d=>`<path class="${k}" d="${d}" marker-end="url(#bk-${k})"/>`).join('')).join('')}</svg>${rounds.map((r,c)=>r.matches.map((m,i)=>cell(m,c,i)).join('')).join('')}<div class="bk-champion ${champion?'won':''}" style="left:${x(rounds.length)}px;top:${y(rounds.length-1,0)-R}px"><span>🏆</span><b>${champion?esc(teamName(t,champion)):'Por decidir'}</b></div></div></div></div>`;
}
function setBracketZoom(action){
 const box=$('.bracket-scroll'),steps=[.3,.4,.5,.6,.7,.8,.9,1,1.25,1.5],now=bracketView.zoom;
 if(action==='fit')bracketView.zoom=Math.max(.3,Math.min(1,Math.floor((box.clientWidth-34)/$('.bracket').dataset.width*100)/100));
 else bracketView.zoom=action==='in'?steps.find(z=>z>now+.001)??1.5:steps.findLast(z=>z<now-.001)??.3;
 // Keep the same area in view.
 const k=bracketView.zoom/now,left=box.scrollLeft*k,top=box.scrollTop*k;renderTab();$('.bracket-scroll').scrollTo(left,top);
}
function openScore(matchId,stage){
 const t=current();let m,group;
 if(stage==='group'){for(const g of t.groups){m=g.rounds.flat().find(x=>x.id===matchId);if(m){group=g;break}}}
 else m=t.knockout.flatMap(r=>r.matches).find(x=>x.id===matchId);
 if(!m)return;
 $('#scoreTitle').textContent=stage==='ko'?'Partido eliminatorio':'Partido de grupo';
 $('#scoreHomeName').textContent=teamName(t,m.home);$('#scoreAwayName').textContent=teamName(t,m.away);
 $('#scoreHome').value=m.homeScore??'';$('#scoreAway').value=m.awayScore??'';
 if(t.scoringMode==='score'){const round=stage==='ko'?t.knockout.find(r=>r.matches.includes(m)):null;const cap=stage==='ko'?(round.maxPoints??t.maxPoints):t.maxPoints;$('#scoreHome').max=cap;$('#scoreAway').max=cap}else{$('#scoreHome').removeAttribute('max');$('#scoreAway').removeAttribute('max')}
 $('#scoreMatchId').value=matchId;$('#scoreStage').value=stage;$('#scoreDialog').showModal();
}
$('#createForm').addEventListener('submit',e=>{
 e.preventDefault();const count=+$('#teamCount').value,groups=+$('#groupCount').value,qual=+$('#qualifiers').value;
 const names=$('#teamNames').value.split('\n').map(x=>x.trim()).filter(Boolean);
 if(count<2||count>MAX_TEAMS||groups<1||groups>Math.min(MAX_GROUPS,count)){return $('#createError').textContent='Revisa el número de equipos y grupos.'}
 const min=Math.floor(count/groups);if(qual>min){return $('#createError').textContent=`Con esta distribución, el máximo inicial recomendado es ${min} clasificados por grupo.`}
 if(groups>count){return $('#createError').textContent='No puede haber más grupos que equipos.'}
 $('#createError').textContent='';
 const scoringMode=$('#scoringMode').value,maxPoints=+$('#maxPoints').value;
 if(scoringMode==='score'&&(!Number.isInteger(maxPoints)||maxPoints<1||maxPoints>99)){return $('#createError').textContent='El máximo de puntos debe estar entre 1 y 99.'}
 if(qual*groups>MAX_QUALIFIED){return $('#createError').textContent=`Como máximo pueden pasar ${MAX_QUALIFIED} equipos a las eliminatorias, y con esta configuración pasarían ${qual*groups}.`}
 if(groupMatchCount(count,groups)>MAX_GROUP_MATCHES){return $('#createError').textContent=`Saldrían ${groupMatchCount(count,groups)} partidos de grupo. Usa más grupos para que sean menos.`}
 const courts=+$('#courtCount').value;
 if(!Number.isInteger(courts)||courts<1||courts>MAX_COURTS){return $('#createError').textContent=`El número de campos debe estar entre 1 y ${MAX_COURTS}.`}
 const tieBreakers=[$('#tieBreak1').value,$('#tieBreak2').value,$('#tieBreak3').value];
 if(new Set(tieBreakers).size!==tieBreakers.length){return $('#createError').textContent='Selecciona criterios de desempate diferentes en cada prioridad.'}
 createTournament({name:$('#tName').value.trim(),count,groups,names,win:+$('#winPoints').value,draw:+$('#drawPoints').value,scoringMode,maxPoints,qualifiers:qual,tieBreakers,courts,fillMode:$('#fillMode').value});
 $('#createDialog').close();e.target.reset();
});
$('#teamCount').addEventListener('change',()=>{if(!$('#teamNames').value.trim())$('#teamNames').value=Array.from({length:Math.min(+$ ('#teamCount').value||8,MAX_TEAMS)},(_,i)=>`Equipo ${i+1}`).join('\n')});
$('#newTournamentBtn').onclick=$('#emptyCreateBtn').onclick=()=>{$('#createError').textContent='';syncFillField();$('#createDialog').showModal()};
// Only show the fill option when the qualifiers do not make a complete bracket.
function syncFillField(){
 const count=+$('#teamCount').value,groups=+$('#groupCount').value,q=+$('#qualifiers').value;
 const valid=groups>=1&&q>=1&&q<=Math.floor(count/groups),plan=valid?bracketPlan(groups*q,count):null;
 $('#fillField').hidden=!plan?.missing;if(!plan?.missing)return;
 $('#fillNote').textContent=fillNote(plan);
 $('#fillMode').options[0].disabled=!plan.canBest;
 if(!plan.canBest)$('#fillMode').value='byes';
}
['#teamCount','#groupCount','#qualifiers'].forEach(s=>$(s).addEventListener('input',syncFillField));
$('#scoringMode').addEventListener('change',()=>{
 const scoreMode=$('#scoringMode').value==='score';
 $('#standardScoringFields').hidden=scoreMode;
 $('#maxPointsField').hidden=!scoreMode;
});
$$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());
$('#backBtn').onclick=showHome;
$('#deleteTournamentBtn').onclick=()=>{if(confirm('¿Eliminar este torneo y todos sus resultados?')){tournaments=tournaments.filter(t=>t.id!==currentId);window.dispatchEvent(new CustomEvent('tm:delete',{detail:currentId}));persist();showHome()}};
$$('.tab').forEach(b=>b.addEventListener('click',()=>{activeTab=b.dataset.tab;
 // Order made by a previous version: redo it. The result is the same on every device.
 const t=current();if(activeTab==='upcoming'&&!VIEW_ID&&t?.courts&&t.planVersion!==PLAN_VERSION){assignCourts(t);persist()}
 renderTournament()}));
$('#tabContent').addEventListener('click',e=>{
 const score=e.target.closest('[data-score]');if(score)openScore(score.dataset.score,score.dataset.stage);
 if(e.target.id==='randomGroups'){
  if(confirm('Se generarán marcadores aleatorios en los partidos de grupo pendientes. Los resultados existentes se conservarán. ¿Continuar?'))fillRandomGroupResults(current());
 }
 const randomRound=e.target.closest('[data-random-round]');
 if(randomRound){
  const t=current(),ri=+randomRound.dataset.randomRound;
  if(confirm(`Se generarán marcadores aleatorios en los partidos pendientes de esta ronda (${t.knockout[ri].name}). Los resultados existentes se conservarán. ¿Continuar?`))fillRandomRoundResults(t,ri);
 }
 if(e.target.id==='generateKO'){const t=current(),choice=$('#fillModeChoice');if(choice)t.fillMode=choice.value;generateKnockout(t);advanceWinners(t);commit(t);renderTab()}
 if(e.target.id==='resetKO'&&confirm('¿Regenerar el cuadro? Se borrarán los resultados eliminatorios.')){
  // If the bracket needs filling, go back to the panel so the option can be changed.
  const t=current();t.knockout=[];
  if(!fillChoiceHTML(t)){generateKnockout(t);advanceWinners(t)}
  commit(t);
  renderTab();
 }
});
$('#tabContent').addEventListener('click',e=>{
 const t=current();if(!t)return;
 const start=e.target.closest('[data-bracket-from]'),zoom=e.target.closest('[data-zoom]');
 if(start){bracketView.from=+start.dataset.bracketFrom;renderTab();$('.bracket-scroll').scrollTo(0,0)}
 if(zoom)setBracketZoom(zoom.dataset.zoom);
 if(e.target.id==='courtSetupBtn'){
  const count=+$('#courtSetup').value;
  if(!Number.isInteger(count)||count<1||count>MAX_COURTS)return alert(`El número de campos debe estar entre 1 y ${MAX_COURTS}.`);
  setCourtCount(t,count);commit(t);renderTab();
 }
 if(e.target.id==='addCourt'){t.courts.push(newCourt(t));commit(t);renderTab()}
 const remove=e.target.closest('[data-court-remove]');
 if(remove&&t.courts.length>1){
  const court=t.courts.find(c=>c.id===remove.dataset.courtRemove);if(!court||!confirm(`¿Quitar «${court.name}»? Si solo no está disponible ahora, basta con desmarcarlo.`))return;
  court.active=false;assignCourts(t);t.courts=t.courts.filter(c=>c!==court);commit(t);renderTab();
 }
});
$('#tabContent').addEventListener('toggle',e=>{if(e.target.matches('.courts-panel'))courtsOpen=e.target.open},true);
$('#tabContent').addEventListener('change',e=>{
 const field=e.target,court=current()?.courts?.find(c=>c.id===(field.dataset.courtName||field.dataset.courtActive));if(!court)return;
 if(field.dataset.courtName){if(field.value.trim())court.name=field.value.trim()}else court.active=field.checked;
 commit(current());renderTab();
});
$('#tabContent').addEventListener('change',e=>{
 const input=e.target.closest('[data-round-cap]');if(!input)return;
 const t=current(),ri=+input.dataset.roundCap,round=t.knockout?.[ri],cap=+input.value;
 if(!round)return;
 if(!Number.isInteger(cap)||cap<1||cap>99){alert('El máximo de puntos debe estar entre 1 y 99.');renderTab();return}
 if(round.matches.some(completed)){alert('No se puede cambiar el máximo después de introducir resultados en esta ronda.');renderTab();return}
 round.maxPoints=cap;t.updated=Date.now();persist();renderTab();
});
$('#scoreForm').addEventListener('submit',e=>{
 e.preventDefault();const t=current();if(!t)return $('#scoreDialog').close();const id=$('#scoreMatchId').value,stage=$('#scoreStage').value;
 let m=stage==='group'?allMatches(t).find(x=>x.id===id):t.knockout.flatMap(r=>r.matches).find(x=>x.id===id);
 if(!m){$('#scoreDialog').close();alert('Este partido ha cambiado en otro dispositivo. Vuelve a abrirlo.');return}
 const homeScore=+$('#scoreHome').value,awayScore=+$('#scoreAway').value;
 if(t.scoringMode==='score'){
  const round=stage==='ko'?t.knockout.find(r=>r.matches.includes(m)):null;
  const cap=stage==='ko'?(round.maxPoints??t.maxPoints):t.maxPoints;
  // Group matches can also end in a draw without anyone reaching the maximum (1-1 when playing to 2).
  const draw=stage==='group'&&homeScore===awayScore;
  if(homeScore>cap||awayScore>cap||Math.max(homeScore,awayScore)!==cap&&!draw){
   alert(stage==='group'?`Un equipo debe llegar a ${cap} puntos o el partido debe acabar en empate. Ningún equipo puede pasar de ${cap}.`:`Este partido termina cuando un equipo alcanza ${cap} puntos. El marcador debe tener ese máximo en uno de los dos equipos.`);
   return;
  }
 }
 const saved=stage==='ko'?saveKnockoutScore(t,id,homeScore,awayScore):saveGroupScore(t,m,homeScore,awayScore);
 if(!saved)return;
 commit(t);$('#scoreDialog').close();renderTournament();
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;$('#installBtn').hidden=false});
$('#installBtn').onclick=async()=>{if(!deferredPrompt)return;deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$('#installBtn').hidden=true};
if('serviceWorker'in navigator && location.protocol.startsWith('http'))window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
// Interface used by sync.js.
window.tm={
 viewId:VIEW_ID,get:()=>tournaments,currentId:()=>currentId,
 // Replaces the tournaments with the ones received from the cloud or from another tab.
 replace(list){localStorage.setItem(storeKey(),JSON.stringify(list));refresh(list)},
 account:()=>account,storeKey,
 // Shows the tournaments of an account (null: the ones saved without an account).
 useAccount(id){account=id;if(id)localStorage.setItem(ACCOUNT_KEY,id);else localStorage.removeItem(ACCOUNT_KEY);refresh(load())},
 showShared(t){if(!isSafeShared(t))return tm.viewerMessage('No se puede mostrar este torneo.');tournaments=[t];$('#viewerMessage').hidden=true;if(currentId)renderTournament();else showTournament(t.id)},
 viewerMessage(text){currentId=null;$('#tournamentView').hidden=true;$('#viewerMessage').textContent=text;$('#viewerMessage').hidden=false}
};
// A shared tournament is written by someone else: names are escaped when shown, and any other
// text (ids, modes, criteria) must be a plain identifier so that it cannot inject HTML.
function isSafeShared(value,key=''){
 if(typeof value==='string')return ['name','roundName','teams'].includes(key)||/^[\w-]*$/.test(value);
 if(Array.isArray(value))return value.every(x=>isSafeShared(x,key));
 if(value&&typeof value==='object')return Object.entries(value).every(([k,x])=>isSafeShared(x,k));
 return true;
}
function refresh(list){
 const before=JSON.stringify(current());tournaments=list;
 if(!currentId)return renderHome();
 if(!current()){$$('dialog[open]').forEach(d=>d.close());return showHome()}
 if(JSON.stringify(current())!==before)renderTournament();
}
window.addEventListener('storage',e=>{if(e.key===storeKey()&&!VIEW_ID)refresh(load())});
window.addEventListener('hashchange',()=>{if(new URLSearchParams(location.hash.slice(1)).get('ver')!==VIEW_ID)location.reload()});
if(VIEW_ID){document.body.classList.add('viewer');$('#homeView').hidden=true;tm.viewerMessage('Cargando torneo…')}
else renderHome();