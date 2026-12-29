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
 const groups=Array.from({length:data.groups},(_,i)=>({name:`Grupo ${String.fromCharCode( A_CODE+i)}`,teams:[],rounds:[]}));
 names.sort(()=>Math.random()-.5).forEach((name,i)=>groups[i%data.groups].teams.push({id:uid(),name}));
 groups.forEach(g=>g.rounds=roundRobin(g.teams.map(x=>x.id)));
 const t={id:uid(),name:data.name,teams:names,groups,scoringMode:data.scoringMode||'standard',maxPoints:data.maxPoints||5,winPoints:data.win,drawPoints:data.draw,qualifiers:data.qualifiers,tieBreakers:data.tieBreakers||['gd','gf','wins'],fillMode:data.fillMode||'best',knockout:[],updated:Date.now()};
 tournaments.push(t);persist();showTournament(t.id);
}
const A_CODE=65;
function teamName(t,id){return t.groups.flatMap(g=>g.teams).find(x=>x.id===id)?.name||'Por definir'}
function standings(t,g){
 const rows=g.teams.map(team=>({id:team.id,name:team.name,pj:0,pg:0,pe:0,pp:0,gf:0,gc:0,pts:0}));
 const map=Object.fromEntries(rows.map(r=>[r.id,r]));
 g.rounds.flat().forEach(m=>{if(m.homeScore===null||m.awayScore===null)return;const h=map[m.home],a=map[m.away];h.pj++;a.pj++;h.gf+=m.homeScore;h.gc+=m.awayScore;a.gf+=m.awayScore;a.gc+=m.homeScore;if(m.homeScore>m.awayScore){h.pg++;a.pp++;if(t.scoringMode!=='score')h.pts+=t.winPoints}else if(m.homeScore<m.awayScore){a.pg++;h.pp++;if(t.scoringMode!=='score')a.pts+=t.winPoints}else{h.pe++;a.pe++;if(t.scoringMode!=='score'){h.pts+=t.drawPoints;a.pts+=t.drawPoints}}if(t.scoringMode==='score'){h.pts+=m.homeScore;a.pts+=m.awayScore}});
 const criteria=t.tieBreakers||['gd','gf','wins'];
 const headToHead=(a,b)=>{
  let ap=0,bp=0,agf=0,bgf=0,agc=0,bgc=0;
  g.rounds.flat().forEach(m=>{
   if(!completed(m)||!((m.home===a.id&&m.away===b.id)||(m.home===b.id&&m.away===a.id)))return;
   if(m.home===a.id){agf+=m.homeScore;agc+=m.awayScore;bgf+=m.awayScore;bgc+=m.homeScore}
   else{agf+=m.awayScore;agc+=m.homeScore;bgf+=m.homeScore;bgc+=m.awayScore}
   if(t.scoringMode==='score'){
    if(m.home===a.id){ap+=m.homeScore;bp+=m.awayScore}else{ap+=m.awayScore;bp+=m.homeScore}
   }else if(m.homeScore>m.awayScore){if(m.home===a.id)ap+=t.winPoints;else bp+=t.winPoints}
   else if(m.homeScore<m.awayScore){if(m.home===a.id)bp+=t.winPoints;else ap+=t.winPoints}
   else{ap+=t.drawPoints;bp+=t.drawPoints}
  });
  return {points:bp-ap,diff:(bgf-bgc)-(agf-agc),for:bgf-agf};
 };
 return rows.sort((a,b)=>{
  if(b.pts!==a.pts)return b.pts-a.pts;
  for(const criterion of criteria){
   let result=0;
   if(criterion==='h2h'){const h=headToHead(a,b);result=h.points||h.diff||h.for}
   else if(criterion==='gd')result=(b.gf-b.gc)-(a.gf-a.gc);
   else if(criterion==='gf')result=b.gf-a.gf;
   else if(criterion==='wins')result=b.pg-a.pg;
   else if(criterion==='name')result=a.name.localeCompare(b.name);
   if(result!==0)return result;
  }
  return a.name.localeCompare(b.name);
 });
}
function tieBreakLabel(key){return ({h2h:'Directo',gd:'Diferencia',gf:'A favor',wins:'Victorias',name:'Alfabético'})[key]||key}
function completed(m){return m.homeScore!==null&&m.awayScore!==null}
function scoreText(m){return completed(m)?`${m.homeScore} – ${m.awayScore}`:'Por jugar'}
function randomInt(min,max){return Math.floor(Math.random()*(max-min+1))+min}
function randomMatchScore(t,cap,allowDraw=true){
 if(t.scoringMode==='score'){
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
 t.updated=Date.now();persist();renderTournament();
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
 t.updated=Date.now();persist();renderTournament();
}
function randomRoundButton(round,ri){
 if(round.matches.every(m=>m.bye||completed(m)))return '';
 const ready=playableMatches(round).length>0;
 return `<button class="secondary-btn round-random-btn" data-random-round="${ri}" ${ready?'':'disabled'}>${ready?'Generar resultados aleatorios':'Esperando a la ronda anterior'}</button>`;
}
function renderTournament(){
 const t=current();if(!t)return showHome();
 $('#tournamentTitle').textContent=t.name;$('#tournamentMeta').textContent=`${t.teams.length} EQUIPOS · ${t.groups.length} ${t.groups.length===1?'GRUPO':'GRUPOS'}`;
 $$('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===activeTab));renderTab();
}
function renderTab(){
 const t=current(),root=$('#tabContent');if(!t)return;
 if(activeTab==='overview'){
  const matches=allMatches(t),played=matches.filter(completed).length;
  root.innerHTML=`<div class="stats-grid"><div class="stat"><strong>${t.teams.length}</strong><span>Equipos</span></div><div class="stat"><strong>${t.groups.length}</strong><span>Grupos</span></div><div class="stat"><strong>${matches.length}</strong><span>Partidos</span></div><div class="stat"><strong>${played}</strong><span>Jugados</span></div></div><div class="group-grid">${t.groups.map(g=>`<div class="panel"><div class="group-title"><h3>${esc(g.name)}</h3><span class="status">${g.teams.length} EQUIPOS</span></div>${g.teams.map(x=>`<span class="team-chip">${esc(x.name)}</span>`).join('')}</div>`).join('')}</div><div class="two-col"><div class="panel"><h3>Próximos partidos</h3>${nextMatches(t).slice(0,4).map(m=>miniMatch(t,m)).join('')||'<p class="muted">No quedan partidos pendientes.</p>'}</div><div class="panel"><h3>Formato del torneo</h3><div class="mini-list">${t.scoringMode==='score'?`<div class="mini-item"><span>Sistema de puntuación</span><b>Puntos según marcador</b></div><div class="mini-item"><span>Final de cada partido</span><b>Al llegar a ${t.maxPoints} puntos</b></div>`:`<div class="mini-item"><span>Victoria</span><b>${t.winPoints} puntos</b></div><div class="mini-item"><span>Empate</span><b>${t.drawPoints} punto(s)</b></div>`}<div class="mini-item"><span>Clasificados por grupo</span><b>${t.qualifiers||'Sin eliminatorias'}</b></div>${fillOverview(t)}<div class="mini-item"><span>Desempates</span><b>${(t.tieBreakers||['gd','gf','wins']).map(tieBreakLabel).join(' → ')}</b></div></div></div></div>`;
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
 const pointsHeading=t.scoringMode==='score'?'PUNTOS':'PTS';
 return `<div class="table-wrap"><table class="standings"><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>DG</th><th>${pointsHeading}</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="rank ${i<qual?'qualified':''}">${i+1}</td><td>${esc(r.name)} ${i<qual?'<span class="qualified">●</span>':''}</td><td>${r.pj}</td><td>${r.pg}</td><td>${r.pe}</td><td>${r.pp}</td><td>${r.gf-r.gc}</td><td class="points">${r.pts}</td></tr>`).join('')}</tbody></table></div>`;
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
// The qualifiers already make a complete bracket.
function directFirstRound(t){
 const q=t.qualifiers,qualified=t.groups.map(g=>standings(t,g).slice(0,q).map(x=>x.id));
 let seeds=[];
 if(t.groups.length===2)for(let i=0;i<q;i++)seeds.push(qualified[0][i],qualified[1][i]);
 else seeds=qualified.flat();
 return seeds.slice(0,seeds.length/2).map((home,i)=>newMatch(home,seeds[seeds.length-1-i]));
}
// The bracket has empty places: fill them with the best remaining teams or with byes.
function filledFirstRound(t,plan){
 const rows=t.groups.flatMap((g,gi)=>standings(t,g).map((r,pos)=>({...r,pos,group:gi}))).sort((a,b)=>compareAcrossGroups(t,a,b));
 const seeds=rows.slice(0,plan.total+(fillModeFor(t,plan)==='best'?plan.missing:0));
 // Standard seeding (1-8, 4-5, 2-7, 3-6): the best seeds get the byes and meet as late as possible.
 let order=[0];while(order.length<plan.size){const n=order.length*2;order=order.flatMap(x=>[x,n-1-x])}
 const pairs=[];for(let i=0;i<order.length;i+=2)pairs.push([seeds[order[i]],seeds[order[i+1]]]);
 // Avoid first-round matches between teams of the same group when a swap allows it.
 const clash=(a,b)=>a.group===b.group,played=pairs.filter(p=>p[1]);
 played.forEach(p=>{
  if(!clash(...p))return;
  const other=played.find(o=>o!==p&&!clash(p[0],o[1])&&!clash(o[0],p[1]));
  if(other)[p[1],other[1]]=[other[1],p[1]];
 });
 return pairs.map(([a,b])=>b?newMatch(a.id,b.id):{...newMatch(a.id),bye:true});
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
function firstRound(t){
 const plan=bracketPlan(t.groups.length*t.qualifiers,t.teams.length);
 if(plan.size<2)return [];
 return plan.missing?filledFirstRound(t,plan):directFirstRound(t);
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
 next[i%2?'away':'home']=null;next.homeScore=next.awayScore=null;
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
 Object.assign(m,{homeScore,awayScore,roundName:rounds[ri].name});
 const deleted=winnerOf(m)===before?[]:releaseWinner(t,rounds,ri,i);
 if(!confirmDeleted(deleted))return false;
 t.knockout=rounds;advanceWinners(t);return true;
}
function saveGroupScore(t,m,homeScore,awayScore){
 dropProvisionalBracket(t);
 if(!t.knockout?.length){Object.assign(m,{homeScore,awayScore});return true}
 const previous={homeScore:m.homeScore,awayScore:m.awayScore};
 const same=(a,b)=>!!a.bye===!!b.bye&&[a.home,a.away].sort().join()===[b.home,b.away].sort().join();
 const before=firstRound(t);Object.assign(m,{homeScore,awayScore});const after=firstRound(t);
 if(before.every((x,i)=>same(x,after[i])))return true;
 let rounds=structuredClone(t.knockout),deleted=[];
 if(rounds[0].matches.length===after.length)rounds[0].matches.forEach((old,i)=>{
  if(same(old,after[i]))return;
  if(completed(old))deleted.push(resultLabel(t,rounds[0],old));
  deleted.push(...releaseWinner(t,rounds,0,i));
  rounds[0].matches[i]=after[i];
 });
 else{ // Bracket created by an older version with a different size: rebuild it.
  deleted=rounds.flatMap(r=>r.matches.filter(completed).map(x=>resultLabel(t,r,x)));
  rounds=buildRounds(t,after);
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
 return `<div class="panel"><div class="group-title"><h3>Cuadro eliminatorio</h3><button class="secondary-btn" id="resetKO">Regenerar cuadro</button></div><p class="section-note">Los ganadores avanzan automáticamente a la siguiente ronda. Puedes ajustar el máximo de puntos de cada ronda antes de jugarla.</p><div class="bracket">${t.knockout.map((r,ri)=>`<div class="bracket-round"><h3>${esc(r.name)}</h3>${t.scoringMode==='score'?`<label class="round-cap-label">PUNTOS PARA GANAR<input class="round-cap-input" type="number" min="1" max="99" value="${r.maxPoints??t.maxPoints}" data-round-cap="${ri}" ${VIEW_ID||r.matches.some(completed)?'disabled':''}><span class="label-note">${r.matches.some(completed)?'Ronda ya iniciada':'Configúralo antes de jugar esta ronda'}</span></label>`:''}${randomRoundButton(r,ri)}${r.matches.map(m=>`<div class="bracket-match"><div class="bracket-team ${m.bye||completed(m)&&m.homeScore>m.awayScore?'winner':''}"><span>${esc(m.home?teamName(t,m.home):'Por definir')}</span><em>${m.homeScore??'—'}</em></div><div class="bracket-team ${completed(m)&&m.awayScore>m.homeScore?'winner':''}"><span>${esc(m.bye?'Exento':m.away?teamName(t,m.away):'Por definir')}</span><em>${m.awayScore??'—'}</em></div>${m.home&&m.away?`<button class="match-action" style="width:100%;border-radius:0" data-score="${m.id}" data-stage="ko">${completed(m)?'Editar resultado':'Añadir resultado'}</button>`:''}</div>`).join('')}</div>`).join('')}</div></div>`;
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
 if(count<2||count>64||groups<1||groups>Math.min(16,count)){return $('#createError').textContent='Revisa el número de equipos y grupos.'}
 const min=Math.floor(count/groups);if(qual>min){return $('#createError').textContent=`Con esta distribución, el máximo inicial recomendado es ${min} clasificados por grupo.`}
 if(groups>count){return $('#createError').textContent='No puede haber más grupos que equipos.'}
 $('#createError').textContent='';
 const scoringMode=$('#scoringMode').value,maxPoints=+$('#maxPoints').value;
 if(scoringMode==='score'&&(!Number.isInteger(maxPoints)||maxPoints<1||maxPoints>99)){return $('#createError').textContent='El máximo de puntos debe estar entre 1 y 99.'}
 const tieBreakers=[$('#tieBreak1').value,$('#tieBreak2').value,$('#tieBreak3').value];
 if(new Set(tieBreakers).size!==tieBreakers.length){return $('#createError').textContent='Selecciona criterios de desempate diferentes en cada prioridad.'}
 createTournament({name:$('#tName').value.trim(),count,groups,names,win:+$('#winPoints').value,draw:+$('#drawPoints').value,scoringMode,maxPoints,qualifiers:qual,tieBreakers,fillMode:$('#fillMode').value});
 $('#createDialog').close();e.target.reset();
});
$('#teamCount').addEventListener('change',()=>{if(!$('#teamNames').value.trim())$('#teamNames').value=Array.from({length:Math.min(+$ ('#teamCount').value||8,64)},(_,i)=>`Equipo ${i+1}`).join('\n')});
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
$$('.tab').forEach(b=>b.addEventListener('click',()=>{activeTab=b.dataset.tab;renderTournament()}));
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
 if(e.target.id==='generateKO'){const t=current(),choice=$('#fillModeChoice');if(choice)t.fillMode=choice.value;t.updated=Date.now();generateKnockout(t);renderTab()}
 if(e.target.id==='resetKO'&&confirm('¿Regenerar el cuadro? Se borrarán los resultados eliminatorios.')){
  // If the bracket needs filling, go back to the panel so the option can be changed.
  const t=current();t.knockout=[];t.updated=Date.now();persist();
  if(!fillChoiceHTML(t))generateKnockout(t);
  renderTab();
 }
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
  if(homeScore>cap||awayScore>cap||Math.max(homeScore,awayScore)!==cap){
   alert(`Este partido termina cuando un equipo alcanza ${cap} puntos. El marcador debe tener ese máximo en uno de los dos equipos.`);
   return;
  }
 }
 const saved=stage==='ko'?saveKnockoutScore(t,id,homeScore,awayScore):saveGroupScore(t,m,homeScore,awayScore);
 if(!saved)return;
 t.updated=Date.now();persist();$('#scoreDialog').close();renderTournament();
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