import {fresh,nextDelivery,randomOutcome,bucketFor,pointsFor,MAX_OVERS,commentaryOptions} from './cricket.js';
import {transaction} from './db.js';
export class Match{
 constructor(db,hub,ai){
  this.db=db;this.hub=hub;this.ai=ai;
  const last=db.prepare('SELECT seq,event FROM balls WHERE match_id=? ORDER BY seq DESC LIMIT 1').get('demo');
  this.last=last?{...JSON.parse(last.event),type:'ball',seq:last.seq}:null;
  this.pendingAI=0;
 }
 get state(){return this.last?.score||fresh();}
 readBalls(since=0){
  return this.db.prepare('SELECT seq,event FROM balls WHERE match_id=? AND seq>? ORDER BY seq').all('demo',since).map(row=>({...JSON.parse(row.event),type:'ball',seq:row.seq}));
 }
 summary(){return {id:'demo',name:'Meteors vs Falcons',status:'live',score:this.state,seq:this.last?.seq||0,nextPrediction:this.nextPrediction()};}
 nextPrediction(){
  const s=this.state;
  if(s.ended)return {innings:s.innings+1,over:1};
  const started=this.last&&this.last.innings===s.innings&&!this.last.overEnded;
  const over=Math.floor(s.legalBalls/6)+1+(started?1:0);
  return over>MAX_OVERS?{innings:s.innings+1,over:1}:{innings:s.innings,over};
 }
 leaderboard(){
  return this.db.prepare(`SELECT u.id AS userId,u.name,COALESCE(SUM(p.points),0) AS points,COUNT(p.points) AS scored
    FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id='demo' GROUP BY u.id ORDER BY points DESC,u.id ASC LIMIT 100`).all().map((p,i)=>({...p,rank:i+1}));
 }
 tick(outcome=randomOutcome()){
  const ball=nextDelivery(this.last?.score,outcome);
  ball.commentary=commentaryOptions(ball)[0];ball.commentarySource='template';ball.timestamp=Date.now();
  const event=transaction(this.db,()=>{
   const {lastInsertRowid}=this.db.prepare('INSERT INTO balls(match_id,event) VALUES(?,?)').run('demo',JSON.stringify(ball));
   if(ball.overEnded){
    const actual=bucketFor(ball.overRuns);
    const predictions=this.db.prepare('SELECT user_id,bucket FROM predictions WHERE match_id=? AND innings=? AND over=? AND points IS NULL').all('demo',ball.innings,ball.over);
    const update=this.db.prepare('UPDATE predictions SET points=? WHERE user_id=? AND match_id=? AND innings=? AND over=?');
    for(const p of predictions)update.run(pointsFor(p.bucket,actual),p.user_id,'demo',ball.innings,ball.over);
   }
   // Predictions for unplayed overs of an early-ended innings are voided.
   if(ball.inningsEnded)this.db.prepare('DELETE FROM predictions WHERE match_id=? AND innings=? AND over>? AND points IS NULL').run('demo',ball.innings,ball.over);
   return {...ball,type:'ball',seq:Number(lastInsertRowid)};
  });
  this.last=event;this.hub.broadcast(event);
  if(ball.overEnded)this.hub.broadcast({type:'leaderboard',leaderboard:this.leaderboard()});
  if(ball.inningsEnded){
   const best=[...ball.score.batters].sort((a,b)=>b.runs-a.runs)[0];
   this.hub.broadcast({type:'innings_summary',innings:ball.innings,highlights:[ball.score.team+' finished on '+ball.score.runs+'/'+ball.score.wickets,best.name+' scored '+best.runs+' runs','Run rate: '+ball.score.runRate]});
  }
  // Never await the AI on the simulator path. Limit concurrent calls.
  if(this.ai.enabled&&this.pendingAI<4){
   this.pendingAI++;
   void this.ai.commentary(ball).then(line=>{
    const updated={...ball,commentary:line,commentarySource:'ai-assisted'};
    this.db.prepare('UPDATE balls SET event=? WHERE seq=?').run(JSON.stringify(updated),event.seq);
    if(this.last.seq===event.seq)this.last={...updated,type:'ball',seq:event.seq};
    this.hub.broadcast({type:'commentary',ballSeq:event.seq,text:line});
   }).catch(console.error).finally(()=>this.pendingAI--);
  }
  return event;
 }
 prediction(userId,innings,over,bucket){
  const next=this.nextPrediction();
  if(innings!==next.innings||over!==next.over)return {error:'Prediction locked or not yet open',status:409};
  try{
   this.db.prepare('INSERT INTO predictions(user_id,match_id,innings,over,bucket) VALUES(?,?,?,?,?)').run(userId,'demo',innings,over,bucket);
   return {innings,over,bucket};
  }catch(e){if(String(e.message).includes('UNIQUE'))return {error:'One prediction per over',status:409};throw e;}
 }
 facts(){
  if(!this.last)return {refusal:'No deliveries have been recorded yet.'};
  const s=this.state, best=[...s.batters].sort((a,b)=>b.runs-a.runs)[0];
  const events=this.db.prepare("SELECT event FROM balls WHERE match_id=? AND json_extract(event,'$.innings')=?").all('demo',s.innings).map(row=>JSON.parse(row.event));
  const fours=events.filter(b=>b.legal&&b.runs===4).length,sixes=events.filter(b=>b.legal&&b.runs===6).length;
  return {top:best.name+' is the current innings top scorer with '+best.runs+' runs.',
   score:s.team+' are '+s.runs+'/'+s.wickets+' in '+s.overs+' overs.',
   rate:'The current run rate is '+s.runRate+' runs per over.',
   wickets:s.wickets+' wickets have fallen in the current innings.',
   overs:s.overs+' overs ('+s.legalBalls+' legal balls) have been bowled.',
   last:this.last.commentary,
   boundaries:'This innings has '+fours+' fours and '+sixes+' sixes.',
   refusal:'I can only answer from recorded match data. I do not have enough verified information for that question.'};
 }
 chatHistory(){return this.db.prepare(`SELECT c.id,c.text,c.created_at AS timestamp,u.name,u.id AS userId FROM chat c JOIN users u ON u.id=c.user_id WHERE match_id='demo' ORDER BY c.id DESC LIMIT 100`).all().reverse();}
 addChat(user,text){
  const timestamp=Date.now(), row=this.db.prepare('INSERT INTO chat(match_id,user_id,text,created_at) VALUES(?,?,?,?)').run('demo',user.id,text,timestamp);
  const message={id:Number(row.lastInsertRowid),text,timestamp,name:user.name,userId:user.id};
  this.hub.broadcast({type:'chat',message});return message;
 }
}
