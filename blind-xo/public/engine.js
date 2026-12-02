(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BlindXO=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  const LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const other=p=>p==='X'?'O':'X';
  const win=(board,p)=>LINES.find(l=>l.every(i=>board[i]===p))||null;
  function create(seconds=120,now=Date.now()){
    const ms=seconds*1000;
    return {board:Array(9).fill(null),turn:'X',clock:{X:ms,O:ms},seconds,startedAt:now,active:true,winner:null,reason:null,line:null,ply:0,collisions:{X:[],O:[]}};
  }
  function remaining(g,p,now=Date.now()){return Math.max(0,g.clock[p]-(g.active&&g.turn===p?Math.max(0,now-g.startedAt):0));}
  function finish(g,winner,reason,now=Date.now(),line=null){if(!g.active)return;g.clock[g.turn]=remaining(g,g.turn,now);g.active=false;g.winner=winner;g.reason=reason;g.line=line;}
  function tick(g,now=Date.now()){if(g.active&&remaining(g,g.turn,now)<=0)finish(g,other(g.turn),'timeout',now);return g;}
  function move(g,p,to,from=null,now=Date.now()){
    tick(g,now);
    if(!g.active)return {ok:false,error:'Game is over'};
    if(p!==g.turn)return {ok:false,error:'Not your turn'};
    if(!Number.isInteger(to)||to<0||to>8)return {ok:false,error:'Invalid square'};
    const count=g.board.filter(x=>x===p).length;
    if(count===3){if(!Number.isInteger(from)||from<0||from>8||g.board[from]!==p||from===to)return {ok:false,error:'Select one of your pieces to move'};}
    else if(from!==null)return {ok:false,error:'Place your remaining pieces first'};
    if(g.board[to]===p)return {ok:false,error:'That is your own piece'};
    if(g.board[to]===other(p)){if(!g.collisions[p].includes(to))g.collisions[p].push(to);return {ok:false,collision:true,to};}
    if(from!==null)g.board[from]=null;
    g.board[to]=p;g.ply++;
    const line=win(g.board,p);
    if(line){finish(g,p,'line',now,line);return {ok:true};}
    g.clock[p]=remaining(g,p,now);g.turn=other(p);g.startedAt=now;g.collisions[g.turn]=[];
    return {ok:true};
  }
  function view(g,p,now=Date.now()){
    tick(g,now);
    return {you:p,board:g.board.map(v=>!g.active||v===p?v:null),turn:g.turn,active:g.active,winner:g.winner,reason:g.reason,line:g.line,ply:g.ply,counts:{X:g.board.filter(x=>x==='X').length,O:g.board.filter(x=>x==='O').length},clock:{X:remaining(g,'X',now),O:remaining(g,'O',now)},seconds:g.seconds};
  }
  // AI only receives its own masked board and the cells it has probed on this turn.
  function choose(v,blocked=[],difficulty='medium',random=Math.random){
    const p=v.you,own=v.board.flatMap((x,i)=>x===p?[i]:[]),known=new Set(blocked),choices=[];
    for(const from of own.length===3?own:[null])for(let to=0;to<9;to++){
      if(own.includes(to)||known.has(to))continue;
      const next=v.board.slice();if(from!==null)next[from]=null;next[to]=p;
      const victory=!!win(next,p);let score=victory?100:0;
      for(const l of LINES){if(l.some(i=>known.has(i)))continue;const n=l.filter(i=>next[i]===p).length;score+=n===2?9:n===1?1.6:0;}
      score+=to===4?2:[0,2,6,8].includes(to)?1:0;
      if(difficulty==='hard'){
        // Enumerate all opponent boards consistent with public count and current collision evidence.
        const pool=Array.from({length:9},(_,i)=>i).filter(i=>!own.includes(i));const hypotheses=[];
        function comb(start,arr){if(arr.length===v.counts[other(p)]){if([...known].every(i=>arr.includes(i)))hypotheses.push(arr.slice());return;}for(let j=start;j<pool.length;j++)comb(j+1,[...arr,pool[j]]);}
        comb(0,[]);const possible=hypotheses.filter(h=>!h.includes(to));
        if(possible.length){let threats=0;for(const h of possible){const b=next.slice();for(const i of h)b[i]=other(p);for(const l of LINES){if(l.filter(i=>b[i]===other(p)).length===2&&l.some(i=>b[i]===null)&& (h.length<3||h.some(i=>!l.includes(i))))threats++;}}score-=5*threats/possible.length;}
      }
      choices.push({from,to,score:score+random()*(difficulty==='easy'?130:difficulty==='medium'?8:2)});
    }
    choices.sort((a,b)=>b.score-a.score);return choices.length?{from:choices[0].from,to:choices[0].to}:null;
  }
  return {LINES,other,win,create,remaining,finish,tick,move,view,choose};
});
