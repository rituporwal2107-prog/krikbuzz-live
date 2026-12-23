import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openDb} from './db.js';
import {hashPassword,verifyPassword,signToken,verifyToken,publicUser} from './auth.js';
import {Hub} from './hub.js';
import {Match} from './match.js';
import {createAI} from './ai.js';
import {BUCKETS} from './cricket.js';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const fail=(status,message)=>Object.assign(new Error(message),{status});
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req){
 let total=0;const chunks=[];
 for await(const chunk of req){total+=chunk.length;if(total>16384)throw fail(413,'Request too large');chunks.push(chunk);}
 try{const obj=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(!obj||Array.isArray(obj)||typeof obj!=='object')throw Error();return obj;}catch{throw fail(400,'Invalid JSON body');}
}
function sinceValue(value){if(value===null)return 0;if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw fail(400,'Invalid sequence');return Number(value);}
const clean=(x,max)=>typeof x==='string'?x.trim().slice(0,max+1):'';
export async function createApp(options={}){
 const db=openDb(options.dbPath||process.env.DB_PATH||'./data/krikbuzz.sqlite');
 let secret=options.secret||process.env.JWT_SECRET;
 if(!secret){
  // Persist local-development secret so tokens survive restarts. Render config supplies its own.
  secret=db.prepare("SELECT value FROM settings WHERE key='jwt'").get()?.value;
  if(!secret){secret=randomBytes(32).toString('hex');db.prepare('INSERT INTO settings VALUES(?,?)').run('jwt',secret);}
 }
 const ai=options.ai||createAI(),hub=new Hub(),match=new Match(db,hub,ai);
 const adminEmail=(options.adminEmail||process.env.ADMIN_EMAIL||'').trim().toLowerCase();
 const adminPassword=options.adminPassword||process.env.ADMIN_PASSWORD;
 if(adminEmail&&adminPassword&&adminPassword.length>=12){
  const existing=db.prepare('SELECT * FROM users WHERE email=?').get(adminEmail);
  if(!existing)db.prepare('INSERT INTO users(email,name,password,role) VALUES(?,?,?,?)').run(adminEmail,'Match Admin',await hashPassword(adminPassword),'admin');
  else if(existing.role!=='admin')throw Error('Configured admin email is already registered as a fan');
 }
 const limits=new Map();
 function rate(key,max,window){const now=Date.now();const times=(limits.get(key)||[]).filter(t=>now-t<window);if(times.length>=max)throw fail(429,'Too many requests. Try again shortly.');times.push(now);limits.set(key,times);}
 const cleanup=setInterval(()=>{const cutoff=Date.now()-600000;for(const [k,v] of limits)if(v.at(-1)<cutoff)limits.delete(k);},60000);cleanup.unref();
 function auth(req,role){const header=req.headers.authorization||'';const id=header.startsWith('Bearer ')?verifyToken(header.slice(7),secret):null;const user=id&&db.prepare('SELECT * FROM users WHERE id=?').get(id);if(!user)throw fail(401,'Sign in required');if(role&&user.role!==role)throw fail(403,'Admin access required');return user;}
 const loginResponse=user=>({token:signToken(user,secret),user:publicUser(user)});
 const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; frame-ancestors 'none'");
  try{
   const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
   if(m==='GET'&&p==='/api/health')return json(res,200,{status:'ok'});
   if(m==='POST'&&p==='/api/auth/signup'){
    rate('signup:'+req.socket.remoteAddress,15,600000);
    const data=await body(req),email=clean(data.email,254).toLowerCase(),name=clean(data.name,50),password=data.password;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>50||typeof password!=='string'||password.length<8||password.length>128)throw fail(400,'Valid email, name and password of 8–128 characters required');
    const hash=await hashPassword(password);
    try{
     const row=db.prepare('INSERT INTO users(email,name,password,role) VALUES(?,?,?,?)').run(email,name,hash,'fan');
     return json(res,201,loginResponse(db.prepare('SELECT * FROM users WHERE id=?').get(row.lastInsertRowid)));
    }catch(e){if(String(e.message).includes('UNIQUE'))throw fail(409,'Email already registered');throw e;}
   }
   if(m==='POST'&&p==='/api/auth/login'){
    rate('login:'+req.socket.remoteAddress,30,600000);
    const data=await body(req),email=clean(data.email,254).toLowerCase(),password=data.password;
    if(typeof password!=='string'||password.length>128)throw fail(401,'Invalid credentials');
    const user=db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if(!user||!await verifyPassword(password,user.password))throw fail(401,'Invalid credentials');
    return json(res,200,loginResponse(user));
   }
   if(m==='GET'&&p==='/api/matches')return json(res,200,{matches:[match.summary()]});
   const route=p.match(/^\/api\/matches\/([^/]+)\/([^/]+)$/);
   if(route){
    if(route[1]!=='demo')throw fail(404,'Match not found');
    const action=route[2];
    if(m==='GET'&&action==='balls')return json(res,200,{balls:match.readBalls(sinceValue(url.searchParams.get('since')))});
    if(m==='GET'&&action==='leaderboard')return json(res,200,{leaderboard:match.leaderboard()});
    if(m==='GET'&&action==='chat')return json(res,200,{messages:match.chatHistory()});
    if(m==='GET'&&action==='predictions'){const user=auth(req);return json(res,200,{predictions:db.prepare('SELECT innings,over,bucket,points FROM predictions WHERE user_id=? AND match_id=? ORDER BY innings DESC,over DESC LIMIT 50').all(user.id,'demo')});}
    if(m==='POST'&&action==='predictions'){
     const user=auth(req),data=await body(req);
     if(!Number.isInteger(data.innings)||!Number.isInteger(data.over)||!BUCKETS.includes(data.bucket))throw fail(400,'Valid innings, over and bucket required');
     const result=match.prediction(user.id,data.innings,data.over,data.bucket);if(result.error)throw fail(result.status,result.error);return json(res,201,result);
    }
    if(m==='POST'&&action==='chat'){
     const user=auth(req),data=await body(req),message=clean(data.text,300);
     if(!message||message.length>300)throw fail(400,'Enter 1–300 characters');
     rate('chat:'+user.id,5,10000);
     let allowed;try{allowed=await ai.moderate(message);}catch{throw fail(503,'Moderation temporarily unavailable; try again');}
     if(!allowed)throw fail(422,'Message blocked by moderation');
     return json(res,201,{message:match.addChat(user,message)});
    }
    if(m==='POST'&&action==='ask'){
     const data=await body(req),question=clean(data.question,250);
     if(!question||question.length>250)throw fail(400,'Enter a question of 1–250 characters');
     rate('ask:'+req.socket.remoteAddress,15,60000);
     return json(res,200,{answer:await ai.answer(question,match.facts())});
    }
    if(m==='POST'&&action==='simulate'){auth(req,'admin');return json(res,200,{ball:match.tick()});}
   }
   if(p.startsWith('/api/'))throw fail(404,'Endpoint not found');
   if(m==='GET'){
    const files={'/':'index.html','/app.js':'app.js','/styles.css':'styles.css','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js','/icon.svg':'icon.svg'};
    if(files[p]){const name=files[p];const ext=name.split('.').at(-1);const types={html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',svg:'image/svg+xml'};res.writeHead(200,{'Content-Type':types[ext]+'; charset=utf-8','Cache-Control':'no-cache'});return res.end(readFileSync(resolve(root,name)));}
   }
   throw fail(404,'Not found');
  }catch(e){if(!res.headersSent){if(!e.status)console.error(e);json(res,e.status||500,{error:e.status?e.message:'Internal server error'});}else res.end();}
 });
 server.on('upgrade',(req,socket,head)=>{
  try{const url=new URL(req.url,'http://localhost');if(url.pathname!=='/ws'||url.searchParams.get('matchId')!=='demo')throw fail(404,'Not found');hub.upgrade(req,socket,head,match.readBalls(sinceValue(url.searchParams.get('since'))));}
  catch{socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');}
 });
 const interval=options.intervalMs??Number(process.env.BALL_INTERVAL_MS||2800);
 let timer;
 if(interval>0){if(!match.last)match.tick();timer=setInterval(()=>{try{match.tick();}catch(e){console.error(e);}},Math.min(3000,Math.max(250,interval)));timer.unref();}
 return {server,match,db,async close(){clearInterval(timer);clearInterval(cleanup);hub.close();await new Promise(resolve=>server.close(resolve));db.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=await createApp();
 const port=Number(process.env.PORT||3000);
 app.server.listen(port,'0.0.0.0',()=>console.log('Krikbuzz Live listening on '+port+' | Gemini '+(process.env.GEMINI_API_KEY?'configured':'fallback mode')));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{void app.close().then(()=>process.exit(0));});
}
