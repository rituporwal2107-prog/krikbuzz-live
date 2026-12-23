// A short synthetic match repeats indefinitely. Innings IDs never repeat.
export const TEAMS=[{name:'Mumbai Meteors',short:'MM',players:['Arjun Rao','Kabir Shah','Rohan Das','Dev Patel','Ishan Mehta','Neil Joshi']},{name:'Delhi Falcons',short:'DF',players:['Vikram Sen','Aman Gill','Yash Verma','Ravi Khan','Kunal Suri','Manav Roy']}];
export const MAX_OVERS=4;
export const BUCKETS=['0-5','6-10','11+'];
export const bucketFor=r=>r<=5?BUCKETS[0]:r<=10?BUCKETS[1]:BUCKETS[2];
export const pointsFor=(guess,actual)=>guess===actual?10:Math.abs(BUCKETS.indexOf(guess)-BUCKETS.indexOf(actual))===1?3:0;
export function fresh(innings=1){
 const team=TEAMS[(innings-1)%2];
 return {innings,cycle:Math.ceil(innings/2),team:team.name,teamShort:team.short,runs:0,wickets:0,legalBalls:0,overs:'0.0',runRate:0,overRuns:0,batters:team.players.map(name=>({name,runs:0,balls:0})),striker:0,nonStriker:1,nextBatter:2,ended:false,lastOver:0};
}
export function nextDelivery(previous, outcome){
 const state=structuredClone(!previous?fresh():previous.ended?fresh(previous.innings+1):previous);
 const over=Math.floor(state.legalBalls/6)+1, ball=state.legalBalls%6+1;
 const batter=state.batters[state.striker].name;
 const legal=!outcome.wide;
 const runs=outcome.wide?1:outcome.runs;
 const wicket=legal&&Boolean(outcome.wicket);
 state.runs+=runs;state.overRuns+=runs;
 if(legal){
   state.legalBalls++;state.batters[state.striker].balls++;state.batters[state.striker].runs+=runs;
   if(wicket){state.wickets++;if(state.nextBatter<state.batters.length)state.striker=state.nextBatter++;}
   else if(runs%2)[state.striker,state.nonStriker]=[state.nonStriker,state.striker];
 }
 const overEnded=legal&&state.legalBalls%6===0;
 state.ended=state.legalBalls===MAX_OVERS*6||state.wickets===state.batters.length-1;
 const completedOver=overEnded||state.ended;
 const totalOverRuns=state.overRuns;
 if(completedOver){
  state.lastOver=over;state.overRuns=0;
  if(!state.ended)[state.striker,state.nonStriker]=[state.nonStriker,state.striker];
 }
 state.overs=Math.floor(state.legalBalls/6)+'.'+state.legalBalls%6;
 state.runRate=state.legalBalls?Number((state.runs*6/state.legalBalls).toFixed(2)):0;
 return {innings:state.innings,over,ball,batter,runs,wicket,wide:!legal,legal,overEnded:completedOver,overRuns:totalOverRuns,inningsEnded:state.ended,score:state};
}
export function randomOutcome(random=Math.random){
 const n=random();
 if(n<.05)return {wide:true};
 if(n<.105)return {runs:0,wicket:true};
 const values=[0,0,1,1,1,2,2,3,4,4,6];
 return {runs:values[Math.floor(random()*values.length)]};
}
export function commentaryOptions(ball){
 const b=ball.batter;
 if(ball.wide)return ['Wide delivery; one extra to the batting side.','The ball is wide and adds one extra.'];
 if(ball.wicket)return [b+' is out! A wicket falls.', 'Wicket! '+b+' departs.'];
 if(ball.runs===6)return [b+' clears the boundary for six!', 'Six runs for '+b+' — maximum!'];
 if(ball.runs===4)return [b+' finds the boundary for four!', 'Four runs to '+b+'!'];
 if(ball.runs===0)return ['Dot ball to '+b+'.','No run for '+b+'.'];
 return [b+' scores '+ball.runs+' run'+(ball.runs===1?'':'s')+'.',ball.runs+' run'+(ball.runs===1?'':'s')+' added by '+b+'.'];
}
