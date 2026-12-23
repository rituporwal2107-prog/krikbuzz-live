// Run after deployment: node scripts/load-live.mjs https://YOUR-SERVICE.onrender.com
import assert from 'node:assert/strict';
const base=process.argv[2]?.replace(/\/$/,'');
if(!base)throw Error('Provide deployed base URL');
const response=await fetch(base+'/api/matches');if(!response.ok)throw Error('Live API unavailable');
const seq=(await response.json()).matches.find(m=>m.id==='demo').seq;
const sockets=[],times=new Map(),num=50,events=5;
let openCount=0;
function connection(since){
 const ws=new WebSocket(base.replace(/^http/,'ws')+'/ws?matchId=demo&since='+since);
 const seen=[];
 const opened=new Promise((resolve,reject)=>{ws.addEventListener('open',()=>{openCount++;resolve();},{once:true});ws.addEventListener('error',reject,{once:true});});
 ws.addEventListener('message',e=>{const b=JSON.parse(e.data);if(b.type!=='ball')return;seen.push(b.seq);if(openCount>=num){if(!times.has(b.seq))times.set(b.seq,[]);times.get(b.seq).push(performance.now());}});
 sockets.push(ws);return{ws,seen,opened};
}
const wait=async(fn,ms=30000)=>{const start=performance.now();while(!fn()){if(performance.now()-start>ms)throw Error('Timeout');await new Promise(r=>setTimeout(r,20));}};
try{
 const clients=Array.from({length:num},()=>connection(seq));await Promise.all(clients.map(c=>c.opened));
 await wait(()=>[...times.values()].filter(t=>t.length===num).length>=events);
 const complete=[...times.entries()].filter(([,t])=>t.length===num).slice(0,events);
 for(const [s,t] of complete){const spread=Math.max(...t)-Math.min(...t);assert.ok(spread<1000);console.log('Seq',s,'clients',t.length,'fan-out arrival spread',spread.toFixed(1),'ms');}
 for(const c of clients)assert.ok(c.seen.every((v,i)=>i===0||v===c.seen[i-1]+1),'Gap detected');
 const last=clients[0].seen.at(-1);clients[0].ws.close();
 await wait(()=>clients[1].seen.at(-1)>=last+2);
 const re=connection(last);await re.opened;await wait(()=>re.seen.length>=2);
 assert.deepEqual(re.seen.slice(0,2),[last+1,last+2]);
 console.log('PASS: 50 live clients, arrival spread and ordered reconnect replay (not server-to-client one-way latency).');
}finally{for(const s of sockets)s.close();}
