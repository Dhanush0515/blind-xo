'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const E=require('./public/engine');
const {createBattleship}=require('./battleship');
const battleship=createBattleship();
const connectRooms=require('./connect-rooms').createConnectRooms();
const rooms=new Map(), PORT=Number(process.env.PORT)||3000;
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token=()=>crypto.randomBytes(24).toString('hex');
function code(){let c;do{c=Array.from({length:6},()=>alphabet[crypto.randomInt(alphabet.length)]).join('');}while(rooms.has(c));return c;}
const durations=[60,120,180];
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',d=>{s+=d;if(s.length>8192){reject(new Error('Request too large'));req.destroy();}});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(new Error('Invalid JSON'));}});req.on('error',reject);});}
function state(r,p){const now=Date.now();return {code:r.code,waiting:!r.game,round:r.round,ready:{you:r.ready.has(p),opponent:r.ready.has(E.other(p))},game:r.game?E.view(r.game,p,now):null,seconds:r.seconds,you:p};}
const server=http.createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://localhost');
    if(u.pathname.startsWith('/api/connect-four/'))return await connectRooms.handle(req,res,u.pathname.slice('/api/connect-four/'.length),json);
    if(u.pathname.startsWith('/api/battleship/'))return await battleship.handle(req,res,u.pathname.slice('/api/battleship/'.length),json);
    if(u.pathname.startsWith('/api/')){
      const method=req.method,route=u.pathname;
      if(route==='/api/health'&&method==='GET')return json(res,200,{ok:true});
      if(method!=='POST')return json(res,405,{error:'Method not allowed'});
      const b=await body(req);if(!b||typeof b!=='object'||Array.isArray(b))return json(res,400,{error:'Invalid request'});
      if(route==='/api/create'){
        if(rooms.size>=1000)return json(res,503,{error:'Server is full. Try later.'});
        if(!durations.includes(b.seconds))return json(res,400,{error:'Invalid time control'});
        const c=code(),r={code:c,seconds:b.seconds,players:{X:token(),O:null},game:null,ready:new Set(),round:0,last:Date.now()};rooms.set(c,r);return json(res,200,{token:r.players.X,...state(r,'X')});
      }
      const c=typeof b.code==='string'?b.code.toUpperCase():'';const r=rooms.get(c);if(!r)return json(res,404,{error:'Room not found or expired'});
      if(route==='/api/join'){
        if(r.players.O)return json(res,409,{error:'Room is full'});
        r.players.O=token();r.round=1;r.game=E.create(r.seconds);r.last=Date.now();return json(res,200,{token:r.players.O,...state(r,'O')});
      }
      const p=typeof b.token==='string'&&b.token===r.players.X?'X':typeof b.token==='string'&&b.token===r.players.O?'O':null;
      if(!p)return json(res,403,{error:'Invalid player session'});
      r.last=Date.now();if(r.game)E.tick(r.game);
      if(route==='/api/state')return json(res,200,state(r,p));
      if(route==='/api/move'){
        if(!r.game)return json(res,409,{error:'Waiting for a friend'});
        if(b.round!==r.round||b.ply!==r.game.ply)return json(res,409,{error:'Board has changed',...state(r,p)});
        const result=E.move(r.game,p,b.to,b.from??null);return json(res,200,{...result,...state(r,p)});
      }
      if(route==='/api/resign'){
        if(r.game&&r.game.active&&b.round===r.round)E.finish(r.game,E.other(p),'resign');return json(res,200,state(r,p));
      }
      if(route==='/api/rematch'){
        if(!r.game||r.game.active||b.round!==r.round)return json(res,409,{error:'Rematch unavailable',...state(r,p)});
        r.ready.add(p);if(r.ready.size===2){r.ready.clear();r.round++;r.game=E.create(r.seconds);}return json(res,200,state(r,p));
      }
      return json(res,404,{error:'Unknown endpoint'});
    }
    if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
    const legacyInvite=(u.pathname==='/'||u.pathname==='/index.html')&&u.searchParams.has('room');
    const files={
      '/':'index.html','/index.html':'index.html','/blind-xo':'xo.html','/blind-xo/':'xo.html',
      '/battleship':'battleship.html','/battleship/':'battleship.html',
      '/connect-four':'connect-four.html','/connect-four/':'connect-four.html',
      '/connect-four.css':'connect-four.css','/connect-art.css':'connect-art.css','/connect-art.js':'connect-art.js','/connect-engine.js':'connect-engine.js','/connect-ui.js':'connect-ui.js','/connect-worker.js':'connect-worker.js',
      '/style.css':'style.css','/engine.js':'engine.js','/app.js':'app.js',
      '/arcade.css':'arcade.css','/arcade.js':'arcade.js','/hub.css':'hub.css','/hub.js':'hub.js','/fleet.css':'fleet.css','/fleet.js':'fleet.js','/naval.js':'naval.js',
    };const file=legacyInvite?'xo.html':Object.hasOwn(files,u.pathname)?files[u.pathname]:null;if(!file)return json(res,404,{error:'Not found'});
    const ext=path.extname(file);res.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'}[ext],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});if(req.method==='HEAD')return res.end();fs.createReadStream(path.join(__dirname,'public',file)).pipe(res);
  }catch(e){if(!res.headersSent&&!res.destroyed)json(res,400,{error:e.message==='Invalid JSON'?'Invalid JSON':'Request failed'});}
});
setInterval(()=>{const now=Date.now();battleship.tick(now);connectRooms.prune(now);for(const [c,r] of rooms){if(r.game)E.tick(r.game,now);if(now-r.last>60*60*1000)rooms.delete(c);}},1000).unref();
if(require.main===module)server.listen(PORT,'0.0.0.0',()=>console.log(`Blind XO: http://localhost:${PORT}`));
module.exports={server,rooms};
