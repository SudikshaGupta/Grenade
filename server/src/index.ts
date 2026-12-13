import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Server as SocketServer } from 'socket.io';
import { pool } from './db.js';
import { calculateStats } from './stats.js';
import { validDifficulty, validExternalUrl, validInviteCode, validMeetingUrl, validUuid } from './validation.js';

const app = express();
const httpServer = createServer(app);
const production = process.env.NODE_ENV === 'production';
const webOrigins = (process.env.WEB_ORIGIN ?? (production ? '' : 'http://localhost:5173'))
  .split(',').map(origin => origin.trim()).filter(Boolean);
if (production) {
  const required = ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'WEB_ORIGIN'];
  const missing = required.filter(key => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  for (const value of [process.env.SUPABASE_URL!, ...webOrigins]) {
    let url: URL;
    try { url = new URL(value); } catch { throw new Error('SUPABASE_URL and each WEB_ORIGIN entry must be a valid public HTTPS URL.'); }
    if (url.protocol !== 'https:' || /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i.test(url.hostname) || url.hostname.endsWith('.local')) {
      throw new Error('SUPABASE_URL and each WEB_ORIGIN entry must use a public HTTPS host in production.');
    }
  }
}
const allowWebOrigin = (origin: string | undefined, callback: (error: Error | null, allowed?: boolean) => void) => {
  callback(null, !origin || webOrigins.includes(origin));
};
const io = new SocketServer(httpServer, { cors: { origin: allowWebOrigin } });
if(process.env.NODE_ENV==='production')app.set('trust proxy',1);
app.disable('x-powered-by');
app.use((_req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy','same-site');
  if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  next();
});
app.use(cors({ origin: allowWebOrigin }));
app.use(express.json({ limit: '512kb' }));
app.use((req,res,next)=>{
  if(['POST','PUT','PATCH'].includes(req.method)&&req.body!==undefined&&(typeof req.body!=='object'||req.body===null||Array.isArray(req.body)))return fail(res,400,'Request body must be a JSON object.');
  next();
});
type AuthedRequest = Request & { userId?: string; userName?: string; avatarStyle?: string; profileImage?: string | null };
function fail(res: Response, status: number, error: string) { return res.status(status).json({ error }); }
function rateLimit(limit:number,windowMs:number){
  const hits=new Map<string,{count:number;expires:number}>();
  return (req:Request,res:Response,next:NextFunction)=>{
    const now=Date.now(),key=req.ip||req.socket.remoteAddress||'unknown';let entry=hits.get(key);
    if(!entry||entry.expires<=now){entry={count:0,expires:now+windowMs};hits.set(key,entry);}
    entry.count++;
    if(hits.size>5000)for(const [k,v] of hits)if(v.expires<=now)hits.delete(k);
    res.setHeader('RateLimit-Limit',String(limit));res.setHeader('RateLimit-Remaining',String(Math.max(0,limit-entry.count)));
    if(entry.count>limit){res.setHeader('Retry-After',String(Math.ceil((entry.expires-now)/1000)));return fail(res,429,'Too many requests. Please try again shortly.');}
    next();
  };
}
const apiLimit=rateLimit(180,60_000),authLimit=rateLimit(120,60_000);
const defaultUsername = (name: string, id: string) => `${(name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 11) || 'member')}_${id.replaceAll('-', '').slice(-8)}`;
const socketAuthHits=new Map<string,{count:number;expires:number}>();
async function auth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return fail(res, 401, 'Sign in is required.');
  try {
    const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, { signal:AbortSignal.timeout(8_000), headers: { apikey: process.env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` } });
    if (!r.ok) return fail(res, 401, 'Your session is invalid or expired. Please sign in again.');
    const user = await r.json() as { id: string; email?: string; app_metadata?: { provider?: string }; identities?: { provider?: string }[]; user_metadata?: { full_name?: string; name?: string } };
    if (user.app_metadata?.provider !== 'google' && !user.identities?.some(identity => identity.provider === 'google')) return fail(res, 403, 'Sign in with Google to use GRENADE.');
    req.userId = user.id; const googleName = user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email?.split('@')[0] ?? 'Member';
    await pool.query('INSERT INTO profiles(id,display_name,username) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING', [req.userId, googleName, defaultUsername(googleName, user.id)]);
    const profile = await pool.query('SELECT display_name,profile_avatar_style,profile_image FROM profiles WHERE id=$1', [req.userId]);
    req.userName = profile.rows[0].display_name; req.avatarStyle = profile.rows[0].profile_avatar_style; req.profileImage = profile.rows[0].profile_image;
    next();
  } catch { fail(res, 503, 'Authentication service is unavailable.'); }
}
const me = (req: AuthedRequest) => req.userId!;
async function member(roomId: string, userId: string) { return (await pool.query('SELECT 1 FROM room_members WHERE room_id=$1 AND user_id=$2', [roomId,userId])).rowCount! > 0; }
const routeId = (req: Request) => String(req.params.id);
for(const parameter of ['id','pid','memberId'])app.param(parameter,(req,res,next,value)=>validUuid(value)?next():fail(res,400,'Invalid identifier.'));
app.use('/api',apiLimit);
io.use(async (socket,next)=>{
  const token=socket.handshake.auth?.token;
  if(typeof token!=='string'||!process.env.SUPABASE_URL||!process.env.SUPABASE_ANON_KEY)return next(new Error('Sign-in required.'));
  const addr=socket.handshake.address,now=Date.now(),entry=socketAuthHits.get(addr);
  if(entry&&entry.expires>now&&entry.count>=30)return next(new Error('Too many connection attempts. Try again shortly.'));
  if(!entry||entry.expires<=now)socketAuthHits.set(addr,{count:1,expires:now+60_000});else entry.count++;
  try{
    const response=await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`,{signal:AbortSignal.timeout(8_000),headers:{apikey:process.env.SUPABASE_ANON_KEY,authorization:`Bearer ${token}`}});
    if(!response.ok)return next(new Error('Session expired.'));
    const user=await response.json() as {id:string;email?:string;app_metadata?:{provider?:string};identities?:{provider?:string}[];user_metadata?:{full_name?:string;name?:string}};
    if(user.app_metadata?.provider!=='google'&&!user.identities?.some(identity=>identity.provider==='google'))return next(new Error('Sign in with Google.'));
    const googleName=user.user_metadata?.full_name??user.user_metadata?.name??user.email?.split('@')[0]??'Member';
    await pool.query('INSERT INTO profiles(id,display_name,username) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[user.id,googleName,defaultUsername(googleName,user.id)]);
    const profile=await pool.query('SELECT display_name,profile_avatar_style,profile_image FROM profiles WHERE id=$1',[user.id]);
    socket.data.userId=user.id;socket.data.displayName=profile.rows[0].display_name;socket.join(`user:${user.id}`);next();
  }catch{next(new Error('Authentication service unavailable.'));}
});
io.on('connection',socket=>{
  socket.on('room:join',async(roomId:unknown)=>{
    if(!validUuid(roomId))return;
    if(await member(roomId,String(socket.data.userId)))socket.join(`room:${roomId}`);
    else socket.emit('room:error','Room membership required.');
  });
});
app.get('/api/health', async (_req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true,database:'ok'});}catch{res.status(503).json({ok:false,database:'unavailable'});}});
app.use('/api', authLimit, auth);
app.get('/api/profile',async(req:AuthedRequest,res)=>{const q=await pool.query('SELECT id,username,display_name,profile_image,avatar_style,profile_avatar_style,avatar_updated_at,profile_avatar_updated_at FROM profiles WHERE id=$1',[me(req)]);res.json(q.rows[0]);});
app.patch('/api/profile',async(req:AuthedRequest,res)=>{
  const username=String(req.body.username??'').trim();
  if(!/^[a-zA-Z][a-zA-Z0-9_]{2,19}$/.test(username))return fail(res,400,'Usernames must be 3–20 characters, start with a letter, and use only letters, numbers, or underscores.');
  const style=String(req.body.avatarStyle??'');
  if(!['initials','blank','charcoal','pastel','lineface','linecat','crimson','noir','neon','pixelcat','pixelbot','retrofox','meme','glass','glitch','man','woman','boy','girl','cat','fox','frog','robot','alien','ember','orbit','raven','ninja','dragon','ghost','owl','panda','shark','comet','slime'].includes(style))return fail(res,400,'Choose an available profile icon.');
  const profileImage=req.body.profileImage===null?null:req.body.profileImage;
  if(profileImage!==null&&(typeof profileImage!=='string'||profileImage.length>400_000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(profileImage)))return fail(res,400,'Use a JPEG, PNG, or WebP profile image under 300 KB.');
  try{const q=await pool.query('UPDATE profiles SET username=$1,display_name=$1,profile_image=$2,profile_avatar_style=$3,profile_avatar_updated_at=now() WHERE id=$4 RETURNING id,username,display_name,profile_image,profile_avatar_style,profile_avatar_updated_at',[username,profileImage,style,me(req)]);req.userName=username;req.avatarStyle=style;req.profileImage=profileImage;const rooms=await pool.query('SELECT room_id FROM room_members WHERE user_id=$1',[me(req)]);rooms.rows.forEach(row=>io.to(`room:${row.room_id}`).emit('room:updated',{type:'profile_updated'}));res.json(q.rows[0]);}
  catch(error){if((error as {code?:string}).code==='23505')return fail(res,409,'That username is already taken. Choose another one.');throw error;}
});
app.put('/api/profile/avatar',async(req:AuthedRequest,res)=>{const style=req.body.style;if(!['water','fire','earth','wind'].includes(style))return fail(res,400,'Choose one of the elemental companions.');const q=await pool.query('UPDATE profiles SET avatar_style=$1,avatar_updated_at=now() WHERE id=$2 RETURNING avatar_style,avatar_updated_at',[style,me(req)]);res.json(q.rows[0]);});
app.get('/api/dashboard', async(req:AuthedRequest,res)=>{
  const uid=me(req); const rooms=await pool.query('SELECT r.id,r.name,r.description,r.invite_code,r.owner_id,r.created_at, count(distinct rp.problem_id)::int problem_count FROM rooms r JOIN room_members rm ON rm.room_id=r.id LEFT JOIN room_problems rp ON rp.room_id=r.id WHERE rm.user_id=$1 GROUP BY r.id ORDER BY r.created_at DESC',[uid]);
  const completions=await pool.query("SELECT pc.id,pc.completed_at,pc.room_id,p.title,p.platform,p.difficulty FROM problem_completions pc JOIN problems p ON p.id=pc.problem_id WHERE pc.user_id=$1 ORDER BY pc.completed_at DESC",[uid]);
  const stats=calculateStats(completions.rows);
  res.json({rooms:rooms.rows,completions:completions.rows,stats});
});
app.get('/api/solo',async(req:AuthedRequest,res)=>{const q=await pool.query('SELECT p.id,p.title,p.url,p.platform,p.difficulty,sp.added_at,sp.completed_at FROM solo_problems sp JOIN problems p ON p.id=sp.problem_id WHERE sp.user_id=$1 ORDER BY sp.completed_at NULLS FIRST,sp.added_at DESC',[me(req)]);res.json(q.rows);});
app.post('/api/solo/problems',async(req:AuthedRequest,res)=>{const uid=me(req),url=validExternalUrl(req.body.url),title=typeof req.body.title==='string'?req.body.title.trim():'';const difficulty=req.body.difficulty??'';if(!url)return fail(res,400,'Use a supported HTTPS LeetCode or CodeChef problem URL.');if(title.length<2||title.length>180)return fail(res,400,'Enter the problem title.');if(!validDifficulty(difficulty))return fail(res,400,'Choose Easy, Medium, Hard, or leave difficulty blank.');const platform=url.hostname.includes('leetcode')?'LeetCode':'CodeChef';const client=await pool.connect();try{await client.query('BEGIN');const p=await client.query('INSERT INTO problems(url,platform,title,difficulty,created_by,source) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(url) DO UPDATE SET url=EXCLUDED.url RETURNING id',[url.href,platform,title,difficulty||null,uid,'manual']);await client.query('INSERT INTO solo_problems(user_id,problem_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[uid,p.rows[0].id]);await client.query('COMMIT');res.status(201).json({id:p.rows[0].id,title,url:url.href,platform,difficulty:difficulty||null,completed_at:null});}catch{await client.query('ROLLBACK');fail(res,500,'Could not add your solo problem.')}finally{client.release()}});
app.put('/api/solo/problems/:pid/complete',async(req:AuthedRequest,res)=>{const solved=req.body.solved!==false,q=await pool.query('UPDATE solo_problems SET completed_at=$1 WHERE user_id=$2 AND problem_id=$3 RETURNING problem_id,completed_at',[solved?new Date():null,me(req),String(req.params.pid)]);if(!q.rowCount)return fail(res,404,'This problem is not in your solo list.');res.json(q.rows[0]);});
app.post('/api/rooms',async(req:AuthedRequest,res)=>{ const name=typeof req.body.name==='string'?req.body.name.trim():'';const description=req.body.description===undefined?'':req.body.description;if(typeof description!=='string'||description.length>500)return fail(res,400,'Room description must be 500 characters or fewer.');if(name.length<2||name.length>60)return fail(res,400,'Room name must be 2–60 characters.'); const client=await pool.connect(); try{await client.query('BEGIN'); const code=randomBytes(5).toString('hex').toUpperCase(); const r=await client.query('INSERT INTO rooms(name,description,invite_code,owner_id) VALUES($1,$2,$3,$4) RETURNING *',[name,description,code,me(req)]); await client.query('INSERT INTO room_members(room_id,user_id) VALUES($1,$2)',[r.rows[0].id,me(req)]); await client.query('INSERT INTO activity_logs(room_id,actor_id,event_type) VALUES($1,$2,$3)',[r.rows[0].id,me(req),'room_created']); await client.query('COMMIT'); res.status(201).json(r.rows[0]);}catch{await client.query('ROLLBACK');fail(res,500,'Could not create room.')}finally{client.release()} });
app.post('/api/rooms/join',async(req:AuthedRequest,res)=>{ const rawCode=typeof req.body.code==='string'?req.body.code.trim().toUpperCase():'';if(!validInviteCode(rawCode))return fail(res,400,'Enter a valid room invite code.');const code=rawCode; const r=await pool.query('SELECT id FROM rooms WHERE invite_code=$1',[code]); if(!r.rowCount)return fail(res,404,'Invitation code not found. Check the code with the room owner.'); const roomId=r.rows[0].id;const client=await pool.connect();let joined=false;try{await client.query('BEGIN');const result=await client.query('INSERT INTO room_members(room_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING room_id',[roomId,me(req)]);joined=Boolean(result.rowCount);if(joined)await client.query('INSERT INTO activity_logs(room_id,actor_id,event_type) VALUES($1,$2,$3)',[roomId,me(req),'member_joined']);await client.query('COMMIT');}catch{await client.query('ROLLBACK');return fail(res,500,'Could not join the room.')}finally{client.release()}if(joined)io.to(`room:${roomId}`).emit('room:updated',{type:'member_joined'});res.json({id:roomId,joined}); });
app.get('/api/rooms/:id',async(req:AuthedRequest,res)=>{const rid=routeId(req);if(!await member(rid,me(req)))return fail(res,403,'Room membership required.'); const [room,members,problems,activity,contributions,myContributions,contributionBreakdown]=await Promise.all([pool.query('SELECT * FROM rooms WHERE id=$1',[rid]),pool.query('SELECT rm.user_id,rm.joined_at,pr.display_name,pr.username,pr.profile_image,pr.profile_avatar_style FROM room_members rm JOIN profiles pr ON pr.id=rm.user_id WHERE rm.room_id=$1 ORDER BY pr.username',[rid]),pool.query('SELECT p.*,rp.added_at,pr.display_name added_by, (SELECT json_agg(json_build_object(\'user_id\',pc.user_id,\'display_name\',pp.display_name,\'completed_at\',pc.completed_at)) FROM problem_completions pc JOIN profiles pp ON pp.id=pc.user_id WHERE pc.room_id=rp.room_id AND pc.problem_id=p.id) completions FROM room_problems rp JOIN problems p ON p.id=rp.problem_id JOIN profiles pr ON pr.id=rp.added_by WHERE rp.room_id=$1 ORDER BY rp.added_at DESC',[rid]),pool.query('SELECT a.*,p.display_name actor_name FROM activity_logs a LEFT JOIN profiles p ON p.id=a.actor_id WHERE a.room_id=$1 ORDER BY a.created_at DESC LIMIT 50',[rid]),pool.query("SELECT to_char(pc.completed_at::date,'YYYY-MM-DD') AS contribution_day,count(*)::int AS count FROM problem_completions pc WHERE pc.room_id=$1 GROUP BY pc.completed_at::date ORDER BY pc.completed_at::date",[rid]),pool.query("SELECT to_char(pc.completed_at::date,'YYYY-MM-DD') AS contribution_day,count(*)::int AS count FROM problem_completions pc WHERE pc.room_id=$1 AND pc.user_id=$2 GROUP BY pc.completed_at::date ORDER BY pc.completed_at::date",[rid,me(req)]),pool.query("SELECT to_char(pc.completed_at::date,'YYYY-MM-DD') AS contribution_day,pr.username,count(*)::int AS count FROM problem_completions pc JOIN profiles pr ON pr.id=pc.user_id WHERE pc.room_id=$1 GROUP BY pc.completed_at::date,pc.user_id,pr.username ORDER BY pc.completed_at::date,pr.username",[rid])]); res.json({room:room.rows[0],members:members.rows,problems:problems.rows,activity:activity.rows,contributions:contributions.rows,myContributions:myContributions.rows,contributionBreakdown:contributionBreakdown.rows});});
app.get('/api/rooms/:id/messages',async(req:AuthedRequest,res)=>{const rid=routeId(req);if(!await member(rid,me(req)))return fail(res,403,'Room membership required.');const q=await pool.query('SELECT m.id,m.body,m.reply_to,m.user_id,m.created_at,m.edited_at,p.display_name,p.username,p.profile_image,p.profile_avatar_style FROM room_messages m LEFT JOIN profiles p ON p.id=m.user_id WHERE m.room_id=$1 ORDER BY m.created_at DESC LIMIT 75',[rid]);res.json(q.rows.reverse());});
app.post('/api/rooms/:id/messages',async(req:AuthedRequest,res)=>{const rid=routeId(req),uid=me(req);if(!await member(rid,uid))return fail(res,403,'Room membership required.');if(typeof req.body.body!=='string')return fail(res,400,'Message text is required.');const body=req.body.body.trim();if(!body||body.length>4000)return fail(res,400,'Messages must be 1–4000 characters.');const replyTo=typeof req.body.replyTo==='string'?req.body.replyTo:null;if(replyTo){const parent=await pool.query('SELECT 1 FROM room_messages WHERE id=$1 AND room_id=$2',[replyTo,rid]);if(!parent.rowCount)return fail(res,404,'Reply target not found in this room.');}const q=await pool.query('INSERT INTO room_messages(room_id,user_id,reply_to,body) VALUES($1,$2,$3,$4) RETURNING id,body,reply_to,user_id,created_at,edited_at',[rid,uid,replyTo,body]);const row={...q.rows[0],display_name:req.userName,username:req.userName,profile_image:req.profileImage,profile_avatar_style:req.avatarStyle};await pool.query("INSERT INTO activity_logs(room_id,actor_id,event_type,object_id) VALUES($1,$2,'message_posted',$3)",[rid,uid,row.id]);io.to(`room:${rid}`).emit('room:message',row);res.status(201).json(row);});
app.post('/api/rooms/:id/problems',async(req:AuthedRequest,res)=>{ const rid=routeId(req),uid=me(req); if(!await member(rid,uid))return fail(res,403,'Room membership required.'); const url=validExternalUrl(req.body.url); if(!url)return fail(res,400,'Use a supported HTTPS LeetCode or CodeChef problem URL.'); const title=typeof req.body.title==='string'?req.body.title.trim():'';const difficulty=req.body.difficulty??'';if(title.length<2||title.length>180)return fail(res,400,'Enter the problem title. Metadata is manually entered.');if(!validDifficulty(difficulty))return fail(res,400,'Choose Easy, Medium, Hard, or leave difficulty blank.'); const platform=url.hostname.includes('leetcode')?'LeetCode':'CodeChef'; const client=await pool.connect(); try{await client.query('BEGIN'); const p=await client.query('INSERT INTO problems(url,platform,title,difficulty,created_by,source) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(url) DO UPDATE SET url=EXCLUDED.url RETURNING id',[url.href,platform,title,difficulty||null,uid,'manual']); await client.query('INSERT INTO room_problems(room_id,problem_id,added_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[rid,p.rows[0].id,uid]); await client.query('INSERT INTO activity_logs(room_id,actor_id,event_type,object_id,metadata) VALUES($1,$2,$3,$4,$5)',[rid,uid,'problem_added',p.rows[0].id,JSON.stringify({title})]); await client.query('COMMIT');io.to(`room:${rid}`).emit('room:updated',{type:'problem_added'});res.status(201).json({id:p.rows[0].id,title,platform,url:url.href,source:'manual'});}catch{await client.query('ROLLBACK');fail(res,500,'Could not add problem.')}finally{client.release()} });
app.post('/api/rooms/:id/problems/:pid/complete',async(req:AuthedRequest,res)=>{const rid=routeId(req),pid=String(req.params.pid),uid=me(req);if(!await member(rid,uid))return fail(res,403,'Room membership required.');if(req.body.solved===false){await pool.query('DELETE FROM problem_completions WHERE room_id=$1 AND problem_id=$2 AND user_id=$3',[rid,pid,uid]);await pool.query("INSERT INTO activity_logs(room_id,actor_id,event_type,object_id) VALUES($1,$2,'completion_corrected',$3)",[rid,uid,pid]);return res.json({solved:false});}const q=await pool.query('INSERT INTO problem_completions(room_id,problem_id,user_id) VALUES($1,$2,$3) ON CONFLICT(room_id,problem_id,user_id) DO UPDATE SET completed_at=now() RETURNING *',[rid,pid,uid]);await pool.query("INSERT INTO activity_logs(room_id,actor_id,event_type,object_id) VALUES($1,$2,'problem_solved',$3)",[rid,uid,pid]);res.json(q.rows[0]);});
app.put('/api/rooms/:id/meeting-link',async(req:AuthedRequest,res)=>{const rid=routeId(req),uid=me(req);if(!await member(rid,uid))return fail(res,403,'Room membership required.');const u=validMeetingUrl(req.body.url);if(!u)return fail(res,400,'Enter a valid Google Meet URL such as https://meet.google.com/abc-defg-hij.');await pool.query('UPDATE rooms SET meeting_url=$1,meeting_updated_by=$2,meeting_updated_at=now() WHERE id=$3',[u.href,uid,rid]);await pool.query("INSERT INTO activity_logs(room_id,actor_id,event_type,metadata) VALUES($1,$2,'meeting_link_updated',$3)",[rid,uid,JSON.stringify({url:u.href})]);res.json({url:u.href,updatedBy:uid});});
app.post('/api/rooms/:id/leave',async(req:AuthedRequest,res)=>{const rid=routeId(req),uid=me(req);const r=await pool.query('SELECT owner_id FROM rooms WHERE id=$1',[rid]);if(!r.rowCount)return fail(res,404,'Room not found.');if(r.rows[0].owner_id===uid)return fail(res,409,'Room creators should delete the room or transfer ownership before leaving.');if(!await member(rid,uid))return fail(res,403,'Room membership required.');const client=await pool.connect();try{await client.query('BEGIN');await client.query('DELETE FROM room_members WHERE room_id=$1 AND user_id=$2',[rid,uid]);await client.query("INSERT INTO activity_logs(room_id,actor_id,event_type) VALUES($1,$2,'member_left')",[rid,uid]);await client.query('COMMIT');}catch{await client.query('ROLLBACK');return fail(res,500,'Could not leave the room.')}finally{client.release()}io.to(`user:${uid}`).emit('room:removed',{roomId:rid});io.in(`user:${uid}`).socketsLeave(`room:${rid}`);io.to(`room:${rid}`).emit('room:updated',{type:'member_left'});res.json({ok:true});});
app.delete('/api/rooms/:id/members/:memberId',async(req:AuthedRequest,res)=>{const rid=routeId(req),ownerId=me(req),target=String(req.params.memberId);const room=await pool.query('SELECT owner_id FROM rooms WHERE id=$1',[rid]);if(!room.rowCount)return fail(res,404,'Room not found.');if(room.rows[0].owner_id!==ownerId)return fail(res,403,'Only the room creator can remove members.');if(target===ownerId)return fail(res,409,'The room creator cannot remove themselves.');const removed=await pool.query('DELETE FROM room_members WHERE room_id=$1 AND user_id=$2 RETURNING user_id',[rid,target]);if(!removed.rowCount)return fail(res,404,'That person is not a member of this room.');await pool.query("INSERT INTO activity_logs(room_id,actor_id,event_type,object_id) VALUES($1,$2,'member_removed',$3)",[rid,ownerId,target]);io.to(`user:${target}`).emit('room:removed',{roomId:rid});io.to(`room:${rid}`).emit('room:updated',{type:'member_removed'});io.in(`user:${target}`).socketsLeave(`room:${rid}`);res.json({ok:true});});
app.delete('/api/rooms/:id',async(req:AuthedRequest,res)=>{const rid=routeId(req),q=await pool.query('DELETE FROM rooms WHERE id=$1 AND owner_id=$2 RETURNING id',[rid,me(req)]);if(!q.rowCount)return fail(res,403,'Only the room creator can delete this room.');io.to(`room:${rid}`).emit('room:deleted',{roomId:rid});io.in(`room:${rid}`).socketsLeave(`room:${rid}`);res.json({ok:true});});
app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{console.error(err);res.status(500).json({error:'Unexpected server error.'});});
const port=Number(process.env.PORT??4000);httpServer.listen(port,()=>console.log(`GRENADE API listening on ${port}`));
