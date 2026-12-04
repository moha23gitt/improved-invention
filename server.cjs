const http=require('node:http');
const fs=require('node:fs');
const {randomBytes}=require('node:crypto');
const rooms=new Map();
const id=()=>randomBytes(12).toString('hex');
const assets=new Map([['/','index.html'],['/juego','game.html']].map(([url,file])=>[url,fs.readFileSync(require('node:path').join(__dirname,file))]));
function prune(){
 for(const [code,room] of rooms){
  for(const [token,p] of room)if(Date.now()-p.seen>45000)room.delete(token);
  if(!room.size)rooms.delete(code);
 }
}
setInterval(prune,10000).unref();
const server=http.createServer(async(req,res)=>{
 function reply(status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 const url=req.url.split('?')[0];
 if(req.method==='GET'&&assets.has(url)){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(assets.get(url))}
 if(req.method!=='POST'||!['/create','/join','/sync','/leave'].includes(url))return reply(404,{error:'Ruta desconocida'});
 try{
  let text='';for await(const chunk of req){text+=chunk;if(text.length>4096)return reply(413,{error:'Mensaje demasiado grande'})}
  const m=JSON.parse(text);prune();
  const code=url==='/create'?randomBytes(6).toString('hex'):m.code;
  if(url==='/create'){if(rooms.size>=100)return reply(503,{error:'Salas ocupadas'});rooms.set(code,new Map())}
  const room=rooms.get(code);if(!room)return reply(404,{error:'Sala cerrada. Pide una invitación nueva.'});
  if(url==='/create'||url==='/join'){
   if(room.size>=15)return reply(409,{error:'Sala completa · 15 jugadores'});
   const token=id();
   room.set(token,{id:id(),name:String(m.name||'Jugador').replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,20)||'Jugador',seen:Date.now(),hp:100,k:0,d:0,streak:0,life:1,state:null,lastHit:0});
   return reply(200,{code,token,id:room.get(token).id});
  }
  const p=room.get(m.token);if(!p)return reply(403,{error:'Sesión caducada. Vuelve a unirte.'});
  if(url==='/leave'){room.delete(m.token);return reply(200,{})}
  p.seen=Date.now();
  if(p.hp<=0&&p.seen-p.died>=3000){p.life++;p.hp=100;p.state=null}
  if(m.state&&m.life===p.life&&p.hp>0){
   const {x,y,z,yaw,w}=m.state;
   if([x,y,z,yaw].every(Number.isFinite)&&Math.abs(x)<100&&Math.abs(z)<100&&Number.isInteger(w)&&w>=0&&w<10)p.state={x,y,z,yaw,w};
   for(const hit of (Array.isArray(m.hits)?m.hits:[]).slice(0,12)){
    const target=[...room.values()].find(q=>q.id===hit.id);
    if(!target||target===p||!target.state||target.hp<=0||target.life!==hit.life||!Number.isFinite(hit.damage))continue;
    target.hp=Math.max(0,target.hp-Math.min(100,Math.max(0,hit.damage)));
    if(!target.hp){target.d++;target.streak=0;target.died=p.seen;p.k++;p.streak++}
   }
  }
  reply(200,{players:[...room.values()].map(({id,name,hp,k,d,streak,life,state})=>({id,name,hp,k,d,streak,life,state}))});
 }catch{reply(400,{error:'Petición incorrecta'})}
});
server.listen(Number(process.env.PORT)||8765,'0.0.0.0');