const $=id=>document.getElementById(id);
const saved=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const store=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
let session=saved('krikbuzz-session',null),balls=saved('krikbuzz-balls',[]),score=balls.at(-1)?.score||null,lastSeq=balls.at(-1)?.seq||0,next=null,ws,retry=1000,authMode='login',predictions=[],chatIds=new Set(),connectTimer;
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function status(id,msg,error=false){const e=$(id);e.textContent=msg;e.classList.toggle('error',error);}
async function api(path,options={}){
 const headers={...options.headers};if(options.body)headers['Content-Type']='application/json';if(session?.token)headers.Authorization='Bearer '+session.token;
 const res=await fetch('/api'+path,{...options,headers,body:options.body?JSON.stringify(options.body):undefined});
 const data=await res.json();if(!res.ok){if(res.status===401&&session){session=null;store('krikbuzz-session',null);renderUser();}throw Error(data.error||'Request failed');}return data;
}
function renderUser(){$('auth-button').textContent=session?session.user.name+' · Sign out':'Sign in';}
const chip=b=>element('span','ball-chip '+(b.wicket?'wicket':b.wide?'wide':b.runs===4||b.runs===6?'boundary':''),b.wicket?'W':b.wide?'Wd':String(b.runs));
function renderScore(){
 if(!score)return;
 $('team').textContent=score.team;$('team-icon').textContent=score.teamShort;$('innings').textContent='INNINGS '+((score.innings-1)%2+1)+' · MATCH '+score.cycle;
 $('score').textContent=score.runs+'/'+score.wickets;$('overs').textContent=score.overs+' overs';$('rate').textContent=score.runRate.toFixed(2);
 $('score-status').textContent=score.ended?'Innings complete · Next innings shortly':'Ball '+lastSeq+' · '+score.legalBalls+' legal deliveries';
 $('recent').replaceChildren(...balls.slice(-6).map(chip));
 $('scorecard-innings').textContent=score.teamShort;
 const rows=score.batters.map((b,i)=>{const tr=element('tr');for(const val of [b.name+(i===score.striker&&!score.ended?' *':''),b.runs,b.balls,b.balls?(100*b.runs/b.balls).toFixed(1):'—'])tr.append(element('td','',String(val)));return tr;});
 $('batters').replaceChildren(...rows);
}
function renderFeed(){
 if(!balls.length)return;
 $('delivery-count').textContent='Latest '+Math.min(balls.length,40)+' deliveries';
 $('feed').replaceChildren(...balls.slice(-40).reverse().map(b=>{
  const row=element('div','feed-row');row.append(element('time','',(b.over-1)+'.'+b.ball),chip(b));
  const detail=element('div');detail.append(element('p','',b.commentary),element('span','small',b.score.teamShort+' '+b.score.runs+'/'+b.score.wickets+(b.overEnded?' · End of over':'')));row.append(detail);return row;
 }));
}
function nextTarget(b){if(b.score.ended)return {innings:b.innings+1,over:1};const over=Math.floor(b.score.legalBalls/6)+1+(!b.overEnded?1:0);return over>4?{innings:b.innings+1,over:1}:{innings:b.innings,over};}
function renderPrediction(){
 if(!next)return;$('prediction-target').textContent='Innings '+next.innings+' · Over '+next.over;
 const pick=predictions.find(p=>p.innings===next.innings&&p.over===next.over);
 for(const btn of document.querySelectorAll('[data-bucket]')){btn.classList.toggle('selected',pick?.bucket===btn.dataset.bucket);btn.disabled=Boolean(pick);}
 if(pick)status('prediction-status','Prediction locked: '+pick.bucket+' runs');
}
function ingest(b){
 if(b.seq<=lastSeq)return;
 if(lastSeq&&b.seq!==lastSeq+1){ws?.close();return;}
 lastSeq=b.seq;balls.push(b);balls=balls.slice(-60);score=b.score;
 const target=nextTarget(b);if(next?.innings!==target.innings||next?.over!==target.over)status('prediction-status','');
 next=target;store('krikbuzz-balls',balls);renderScore();renderFeed();renderPrediction();
}
function leaderboard(rows){$('leaderboard').replaceChildren(...(rows.length?rows.map(r=>{const row=element('div','rank');row.append(element('span','place','#'+r.rank),element('span','',r.name),element('strong','',r.points+' pts'));return row;}):[element('p','empty','No predictions yet. Be the first!')]));}
function addChat(m){if(chatIds.has(m.id))return;chatIds.add(m.id);const log=$('chat');log.querySelector('.empty')?.remove();const div=element('div','message');div.append(element('strong','',m.name),element('p','',m.text));log.append(div);while(log.children.length>100)log.firstChild.remove();log.scrollTop=log.scrollHeight;}
function connect(){
 clearTimeout(connectTimer);
 const scheme=location.protocol==='https:'?'wss:':'ws:';ws=new WebSocket(scheme+'//'+location.host+'/ws?matchId=demo&since='+lastSeq);
 ws.onopen=()=>{$('connection').textContent='Connected';$('connection').classList.add('online');retry=1000;refreshChat();};
 ws.onmessage=e=>{try{const event=JSON.parse(e.data);if(event.type==='ball')ingest(event);if(event.type==='commentary'){const b=balls.find(x=>x.seq===event.ballSeq);if(b){b.commentary=event.text;store('krikbuzz-balls',balls);renderFeed();}}if(event.type==='leaderboard')leaderboard(event.leaderboard);if(event.type==='chat')addChat(event.message);}catch(err){console.warn(err);}};
 ws.onclose=()=>{$('connection').textContent='Reconnecting…';$('connection').classList.remove('online');connectTimer=setTimeout(connect,retry);retry=Math.min(retry*2,10000);};
 ws.onerror=()=>ws.close();
}
async function refreshChat(){try{const {messages}=await api('/matches/demo/chat');for(const m of messages)addChat(m);}catch{}}
async function refreshPredictions(){if(session)try{predictions=(await api('/matches/demo/predictions')).predictions;}catch{}else predictions=[];renderPrediction();}
async function boot(){
 renderUser();renderScore();renderFeed();
 try{
  const {matches}=await api('/matches');const match=matches[0];
  // A newly opened view only needs recent history. An established socket always resumes from lastSeq.
  const {balls:recent}=await api('/matches/demo/balls?since='+Math.max(0,match.seq-40));
  balls=recent.slice(-60);lastSeq=balls.at(-1)?.seq||0;score=balls.at(-1)?.score||match.score;next=balls.length?nextTarget(balls.at(-1)):match.nextPrediction;renderScore();renderFeed();renderPrediction();store('krikbuzz-balls',balls);
  leaderboard((await api('/matches/demo/leaderboard')).leaderboard);
 }catch{$('connection').textContent='Offline · cached score';}
 connect();void refreshPredictions();
}
function dialog(){ $('auth-dialog').showModal(); }
$('auth-button').onclick=()=>{if(session){session=null;store('krikbuzz-session',null);renderUser();void refreshPredictions();}else dialog();};
$('close-auth').onclick=()=>$('auth-dialog').close();
$('toggle-auth').onclick=()=>{authMode=authMode==='login'?'signup':'login';$('auth-title').textContent=authMode==='login'?'Sign in':'Create an account';$('name-label').hidden=authMode==='login';$('name').required=authMode==='signup';$('password').autocomplete=authMode==='login'?'current-password':'new-password';$('toggle-auth').textContent=authMode==='login'?'Create an account':'Already have an account?';};
$('auth-form').onsubmit=async(e)=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;status('auth-error','Signing in…');try{session=await api('/auth/'+authMode,{method:'POST',body:{name:$('name').value,email:$('email').value,password:$('password').value}});store('krikbuzz-session',session);renderUser();$('auth-dialog').close();$('auth-form').reset();status('auth-error','');void refreshPredictions();}catch(err){status('auth-error',err.message,true);}finally{btn.disabled=false;}};
for(const btn of document.querySelectorAll('[data-bucket]'))btn.onclick=async()=>{if(!session)return dialog();if(!next)return;btn.disabled=true;try{const result=await api('/matches/demo/predictions',{method:'POST',body:{...next,bucket:btn.dataset.bucket}});predictions.push(result);renderPrediction();}catch(e){status('prediction-status',e.message,true);btn.disabled=false;}};
$('chat-form').onsubmit=async e=>{e.preventDefault();if(!session)return dialog();const btn=e.submitter;btn.disabled=true;try{await api('/matches/demo/chat',{method:'POST',body:{text:$('chat-text').value}});$('chat-text').value='';status('chat-status','Message sent');}catch(err){status('chat-status',err.message,true);}finally{btn.disabled=false;}};
$('ask-form').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;status('answer','Checking stored match data…');try{const {answer}=await api('/matches/demo/ask',{method:'POST',body:{question:$('question').value}});status('answer',answer);}catch(err){status('answer',err.message,true);}finally{btn.disabled=false;}};
for(const btn of document.querySelectorAll('[data-question]'))btn.onclick=()=>{$('question').value=btn.dataset.question;$('ask-form').requestSubmit();};
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/sw.js').catch(console.warn);
void boot();
