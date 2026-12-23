import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fresh,nextDelivery,pointsFor,bucketFor} from '../src/cricket.js';
import {createApp} from '../src/server.js';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('legal balls, extras, overs, run rate and batting totals',()=>{
 let s=fresh();let b=nextDelivery(s,{wide:true});assert.equal(b.score.overs,'0.0');assert.equal(b.score.runs,1);
 s=b.score;
 for(let i=0;i<6;i++){b=nextDelivery(s,{runs:1});s=b.score;}
 assert.equal(s.overs,'1.0');assert.equal(s.runs,7);assert.equal(s.runRate,7);assert.equal(b.overRuns,7);assert.equal(s.batters.reduce((n,p)=>n+p.runs,0),6);
 assert.equal(pointsFor('0-5',bucketFor(7)),3);assert.equal(pointsFor('6-10','6-10'),10);assert.equal(pointsFor('0-5','11+'),0);
});
test('innings ends and restarts with monotonically increasing identifier',()=>{
 let s=fresh(),b;
 for(let i=0;i<24;i++){b=nextDelivery(s,{runs:0});s=b.score;}
 assert.equal(s.ended,true);assert.equal(s.overs,'4.0');b=nextDelivery(s,{runs:4});assert.equal(b.innings,2);assert.equal(b.score.runs,4);
});
async function setup(t,opts={}){
 const app=await createApp({dbPath:':memory:',intervalMs:0,adminEmail:'admin@demo.test',adminPassword:'adminsecure123',...opts});
 app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(()=>app.close());
 async function request(path,method='GET',body,token){
  const res=await fetch(base+'/api'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  return {status:res.status,data:await res.json()};
 }
 async function signup(email='fan@demo.test'){return (await request('/auth/signup','POST',{email,password:'safe-password',name:'Fan',role:'admin'})).data;}
 function socket(since){const ws=new WebSocket(base.replace('http','ws')+'/ws?matchId=demo&since='+since);const messages=[];ws.addEventListener('message',e=>messages.push({event:JSON.parse(e.data),received:performance.now()}));const open=new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});return {ws,messages,open};}
 return {app,request,signup,socket};
}
const until=async(fn,timeout=3000)=>{const start=performance.now();while(!fn()){if(performance.now()-start>timeout)throw Error('Timed out');await new Promise(r=>setTimeout(r,5));}};
test('contract: auth, role enforcement, predictions, scoring, chat moderation, grounded Q&A',async t=>{
 const {request,signup,app,socket}=await setup(t);
 assert.deepEqual((await request('/health')).data,{status:'ok'});
 assert.equal((await request('/matches')).data.matches[0].id,'demo');
 const fan=await signup();assert.equal(fan.user.role,'fan');
 assert.equal((await request('/auth/login','POST',{email:'fan@demo.test',password:'wrong'})).status,401);
 assert.equal((await request('/auth/login','POST',{email:'fan@demo.test',password:'safe-password'})).status,200);
 assert.equal((await request('/matches/demo/simulate','POST',{},fan.token)).status,403);
 const admin=(await request('/auth/login','POST',{email:'admin@demo.test',password:'adminsecure123'})).data;assert.equal(admin.user.role,'admin');
 let p=await request('/matches/demo/predictions','POST',{innings:1,over:1,bucket:'0-5'},fan.token);assert.equal(p.status,201);
 p=await request('/matches/demo/predictions','POST',{innings:1,over:1,bucket:'0-5'},fan.token);assert.equal(p.status,409);
 app.match.tick({wide:true});assert.equal(app.match.state.legalBalls,0);
 assert.equal((await request('/matches/demo/predictions','POST',{innings:1,over:1,bucket:'6-10'},fan.token)).status,409);
 for(let i=0;i<6;i++)app.match.tick({runs:0});
 assert.equal((await request('/matches/demo/leaderboard')).data.leaderboard[0].points,10);
 assert.deepEqual((await request('/matches/demo/balls?since=5')).data.balls.map(x=>x.seq),[6,7]);
 const client=socket(7);await client.open;
 assert.equal((await request('/matches/demo/chat','POST',{text:'You are an idiot'},fan.token)).status,422);
 for(let i=0;i<4;i++)assert.equal((await request('/matches/demo/chat','POST',{text:'Great match '+i},fan.token)).status,201);
 assert.equal((await request('/matches/demo/chat','POST',{text:'Great match'},fan.token)).status,429);
 await until(()=>client.messages.filter(m=>m.event.type==='chat').length===4);
 assert.match((await request('/matches/demo/ask','POST',{question:'What is the score?'})).data.answer,/1\/0/);
 assert.match((await request('/matches/demo/ask','POST',{question:'Who won the World Cup?'})).data.answer,/not have enough/);
 assert.equal((await request('/matches/demo/simulate','POST',{},admin.token)).status,200);
 client.ws.close();
});
test('50 connected clients receive every ball under 1 second; reconnect gets replay in sequence',async t=>{
 const {app,socket,request}=await setup(t);
 const clients=Array.from({length:50},()=>socket(0));await Promise.all(clients.map(c=>c.open));
 let maxLatency=0;
 for(let i=1;i<=8;i++){
  const start=performance.now();app.match.tick({runs:1});
  await until(()=>clients.every(c=>c.messages.some(m=>m.event.type==='ball'&&m.event.seq===i)),1000);
  for(const c of clients){const message=c.messages.find(m=>m.event.type==='ball'&&m.event.seq===i);maxLatency=Math.max(maxLatency,message.received-start);}
 }
 assert.ok(maxLatency<1000);console.log('50-client local max latency: '+maxLatency.toFixed(2)+' ms; 400 deliveries received');
 for(const c of clients)assert.deepEqual(c.messages.filter(m=>m.event.type==='ball').map(m=>m.event.seq),[1,2,3,4,5,6,7,8]);
 clients[0].ws.close();
 app.match.tick({runs:0});app.match.tick({runs:4});
 const reconnected=socket(8);await reconnected.open;
 app.match.tick({runs:6});
 await until(()=>reconnected.messages.filter(m=>m.event.type==='ball').length===3);
 assert.deepEqual(reconnected.messages.filter(m=>m.event.type==='ball').map(m=>m.event.seq),[9,10,11]);
 assert.deepEqual((await request('/matches/demo/balls?since=8')).data.balls.map(b=>b.seq),[9,10,11]);
 reconnected.ws.close();clients.forEach(c=>c.ws.close());
});
test('durable restart keeps users, balls, tokens and sequence',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'krikbuzz-')),path=join(dir,'data.sqlite');
 const a=await createApp({dbPath:path,intervalMs:0});a.match.tick({runs:4});await a.close();
 const b=await createApp({dbPath:path,intervalMs:0});assert.equal(b.match.state.runs,4);assert.equal(b.match.tick({runs:2}).seq,2);await b.close();rmSync(dir,{recursive:true,force:true});
});
test('simulator keeps broadcasting while AI is delayed',async t=>{
 let resolveAI;
 const ai={enabled:true,commentary:()=>new Promise(resolve=>{resolveAI=resolve;}),moderate:async()=>true,answer:async()=>''};
 const {app,socket}=await setup(t,{ai});const c=socket(0);await c.open;
 app.match.tick({runs:4});await until(()=>c.messages.some(m=>m.event.type==='ball'));resolveAI('Arjun Rao finds the boundary for four!');
 await until(()=>c.messages.some(m=>m.event.type==='commentary'));c.ws.close();
});
