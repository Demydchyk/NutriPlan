import express from 'express';
import 'dotenv/config';
import pg from 'pg';
import { z, ZodError } from 'zod';
import { randomUUID, randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const app = express();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 
  'postgresql://nutriplan:nutriplan@localhost:5433/nutriplan' 
});

app.disable('x-powered-by');
app.use(express.json({limit:'100kb'}));
app.use('/api', (req,res,next) => {
  res.set('Cache-Control','no-store');
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('X-NutriPlan') !== '1')
    return res.status(403).json({error:'Запит відхилено'});
  next();
});
const wrap = fn => (req, res, next) =>
    Promise.resolve()
        .then(() => fn(req, res, next))
        .catch(next);
const hash = value => createHash('sha256').update(value).digest('hex');
const derive = promisify(scrypt);
const production = process.env.NODE_ENV === 'production';
const cookieOptions = {httpOnly:true, secure:production, sameSite:'strict', path:'/', maxAge:7*86400000};
const credentials = z.object({email:z.string().trim().email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(10).max(128)});
const attempts = new Map();
app.use('/api/auth', (req,res,next) => {
  if (req.method !== 'POST' || !['/login','/register'].includes(req.path)) return next();
  const now=Date.now();
  for (const [key,v] of attempts) if(v.until<now) attempts.delete(key);
  const key=req.ip;
  const entry=attempts.get(key)||{count:0,until:now+600000};
  if(entry.count>=20) return res.status(429).json({error:'Забагато спроб. Спробуйте пізніше.'});
  entry.count++; attempts.set(key,entry); next();
});
if(production) app.set('trust proxy',1);
async function startSession(res, accountId) {
  const token=randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sessions(token_hash,account_id,expires_at) VALUES($1,$2,NOW()+interval \'7 days\')',[hash(token),accountId]);
  res.cookie('nutriplan_session',token,cookieOptions);
}
app.use('/api',wrap(async(req,res,next)=>{
  const token=(req.headers.cookie||'').match(/(?:^|;\s*)nutriplan_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(token){
    req.sessionHash=hash(token);
    const {rows}=await pool.query('SELECT a.id,a.email,a.profile_id FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>NOW()',[req.sessionHash]);
    req.account=rows[0];
  }
  next();
}));
app.post('/api/auth/register',wrap(async(req,res)=>{
  const {email,password}=credentials.parse(req.body);
  const salt=randomBytes(16).toString('hex');
  const digest=(await derive(password,salt,64)).toString('hex');
  const id=randomUUID();
  const result=await pool.query('INSERT INTO accounts(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',[id,email,salt+':'+digest]);
  if(!result.rowCount) return res.status(409).json({error:'Не вдалося зареєструватися. Спробуйте увійти.'});
  await startSession(res,id); res.status(201).json({email,profileId:null});
}));
app.post('/api/auth/login',wrap(async(req,res)=>{
  const {email,password}=credentials.parse(req.body);
  const {rows}=await pool.query('SELECT * FROM accounts WHERE email=$1',[email]);
  const account=rows[0];
  const [salt,digest]=(account?.password_hash||'00000000000000000000000000000000:'+ '0'.repeat(128)).split(':');
  const candidate=await derive(password,salt,64);
  if(!timingSafeEqual(candidate,Buffer.from(digest,'hex'))||!account) return res.status(401).json({error:'Невірна електронна пошта або пароль'});
  if(req.sessionHash) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[req.sessionHash]);
  await startSession(res,account.id); res.json({email,profileId:account.profile_id});
}));
app.get('/api/auth/me',(req,res)=>res.json(req.account?{email:req.account.email,profileId:req.account.profile_id}:null));
app.post('/api/auth/logout',wrap(async(req,res)=>{
  if(req.sessionHash) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[req.sessionHash]);
  res.clearCookie('nutriplan_session',{httpOnly:true,secure:production,sameSite:'strict',path:'/'});res.status(204).end();
}));
app.use('/api',(req,res,next)=>{
  if(req.path==='/health') return next();
  if(!req.account) return res.status(401).json({error:'Увійдіть до облікового запису'});
  const match=req.path.match(/^\/(profiles|measurements|plans)\/([^/]+)/);
  if(match && match[2]!==req.account.profile_id) return res.status(403).json({error:'Доступ заборонено'});
  next();
});
const idSchema=z.string().uuid();
const profileSchema=z.object({name:z.string().trim().min(1).max(80),sex:z.enum(['female','male']),age:z.coerce.number().int().min(16).max(100),height:z.coerce.number().min(120).max(230),weight:z.coerce.number().min(30).max(350),activity:z.coerce.number().refine(x=>[1.2,1.375,1.55,1.725,1.9].includes(x)),goal:z.enum(['lose','maintain','gain'])});
const measureSchema=z.object({measured_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),weight:z.coerce.number().min(30).max(350),waist:z.coerce.number().min(30).max(250).nullable().optional(),hips:z.coerce.number().min(30).max(250).nullable().optional(),chest:z.coerce.number().min(30).max(250).nullable().optional()});
function nutrition(p){
 const bmr=10*Number(p.weight)+6.25*Number(p.height)-5*Number(p.age)+(p.sex==='male'?5:-161);
 const tdee=bmr*Number(p.activity);
 const adjustment=p.goal==='lose'?-0.15:p.goal==='gain'?0.10:0;
 const target=Math.round(Math.max(p.sex==='female'?1200:1500,tdee*(1+adjustment)));
 const protein=Math.round(Number(p.weight)*(p.goal==='lose'?1.8:1.6));
 const fat=Math.round(target*.27/9);
 const carbs=Math.max(0,Math.round((target-protein*4-fat*9)/4));
 return {bmr:Math.round(bmr),tdee:Math.round(tdee),target,protein,fat,carbs};
}
app.get('/api/health',wrap(async(req,res)=>{await pool.query('SELECT 1');res.json({ok:true})}));
app.post('/api/profiles',wrap(async(req,res)=>{
  const p=profileSchema.parse(req.body);const id=randomUUID();const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const account=await client.query('SELECT profile_id FROM accounts WHERE id=$1 FOR UPDATE',[req.account.id]);
    if(account.rows[0].profile_id){await client.query('ROLLBACK');return res.status(409).json({error:'Профіль вже існує'});}
    const {rows}=await client.query('INSERT INTO profiles(id,name,sex,age,height,weight,activity,goal) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[id,p.name,p.sex,p.age,p.height,p.weight,p.activity,p.goal]);
    await client.query('UPDATE accounts SET profile_id=$1 WHERE id=$2',[id,req.account.id]);
    await client.query('COMMIT');res.status(201).json(rows[0]);
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}));
app.delete('/api/profiles/:id',wrap(async(req,res)=>{
  const id=idSchema.parse(req.params.id);
  await pool.query('DELETE FROM profiles WHERE id=$1',[id]);
  res.status(204).end();
}));
app.get('/api/profiles/:id',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const {rows}=await pool.query('SELECT * FROM profiles WHERE id=$1',[id]);if(!rows[0])return res.status(404).json({error:'Профіль не знайдено'});res.json({...rows[0],nutrition:nutrition(rows[0])})}));
app.put('/api/profiles/:id',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const p=profileSchema.parse(req.body);const {rows}=await pool.query('UPDATE profiles SET name=$2,sex=$3,age=$4,height=$5,weight=$6,activity=$7,goal=$8,updated_at=NOW() WHERE id=$1 RETURNING *',[id,p.name,p.sex,p.age,p.height,p.weight,p.activity,p.goal]);if(!rows[0])return res.status(404).json({error:'Профіль не знайдено'});res.json({...rows[0],nutrition:nutrition(rows[0])})}));
app.get('/api/recipes',wrap(async(req,res)=>{const category=req.query.category;const {rows}=await pool.query('SELECT * FROM recipes WHERE ($1::text IS NULL OR category=$1) ORDER BY id',[category||null]);res.json(rows)}));
app.get('/api/measurements/:id',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const {rows}=await pool.query('SELECT * FROM measurements WHERE profile_id=$1 ORDER BY measured_on ASC',[id]);res.json(rows)}));
app.post('/api/measurements/:id',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const m=measureSchema.parse(req.body);const date=new Date(m.measured_on+'T12:00:00Z');if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==m.measured_on) return res.status(400).json({error:'Некоректна дата'});const client=await pool.connect();try{await client.query('BEGIN');const {rows}=await client.query('INSERT INTO measurements(profile_id,measured_on,weight,waist,hips,chest) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(profile_id,measured_on) DO UPDATE SET weight=EXCLUDED.weight,waist=EXCLUDED.waist,hips=EXCLUDED.hips,chest=EXCLUDED.chest RETURNING *',[id,m.measured_on,m.weight,m.waist??null,m.hips??null,m.chest??null]);await client.query('UPDATE profiles SET weight=$2,updated_at=NOW() WHERE id=$1 AND $3::date >= COALESCE((SELECT MAX(measured_on) FROM measurements WHERE profile_id=$1),$3::date)',[id,m.weight,m.measured_on]);await client.query('COMMIT');res.status(201).json(rows[0])}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}));
app.delete('/api/measurements/:id/:measurementId',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const mid=z.coerce.number().int().positive().parse(req.params.measurementId);const {rowCount}=await pool.query('DELETE FROM measurements WHERE profile_id=$1 AND id=$2',[id,mid]);res.status(rowCount?204:404).end()}));
const dateSchema=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
app.get('/api/plans/:id',wrap(async(req,res)=>{const id=idSchema.parse(req.params.id);const date=dateSchema.parse(req.query.date);const {rows}=await pool.query('SELECT * FROM meal_plans WHERE profile_id=$1 AND plan_date=$2',[id,date]);res.json(rows[0]||null)}));
app.post('/api/plans/:id/generate', wrap(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const date = dateSchema.parse(req.body.date);
  const profileResult = await pool.query('SELECT * FROM profiles WHERE id=$1', [id]);
  if (!profileResult.rows[0]) {
    return res.status(404).json({ error: 'Профіль не знайдено' });
  }

  const target = nutrition(profileResult.rows[0]).target;
  const recipesResult = await pool.query('SELECT * FROM recipes ORDER BY id');
  const previousResult = await pool.query(
    'SELECT meals FROM meal_plans WHERE profile_id=$1 AND plan_date=$2',
    [id, date]
  );
  const previousMeals = previousResult.rows[0]?.meals || [];
  const categories = ['Сніданок', 'Перекус', 'Обід', 'Вечеря'];
  const shares = [0.25, 0.13, 0.35, 0.27];

  const meals = categories.map((category, index) => {
    const options = recipesResult.rows.filter(recipe => recipe.category === category);
    if (options.length === 0) {
      throw new Error(`Немає рецептів у категорії ${category}`);
    }

    const previousId = previousMeals.find(meal => meal.category === category)?.recipeId;
    // Не повторюємо попередню страву, якщо є інші варіанти.
    const alternatives = options.filter(recipe => recipe.id !== previousId);
    const candidates = alternatives.length ? alternatives : options;
    const recipe = candidates[Math.floor(Math.random() * candidates.length)];
    const idealCalories = target * shares[index];
    const servings = Math.max(0.5, Math.min(2.5,
      Math.round(idealCalories / Number(recipe.calories) * 4) / 4
    ));

    return { category, recipeId: recipe.id, servings };
  });

  const result = await pool.query(
    `INSERT INTO meal_plans(profile_id, plan_date, meals)
     VALUES($1, $2, $3)
     ON CONFLICT(profile_id, plan_date)
     DO UPDATE SET meals=EXCLUDED.meals, created_at=NOW()
     RETURNING *`,
    [id, date, JSON.stringify(meals)]
  );
  res.json(result.rows[0]);
}));
app.use((err,req,res,next)=>{console.error(err);if(err instanceof ZodError)return res.status(400).json({error:err.issues.map(i=>i.message).join(', ')});if(err.code==='23503')return res.status(404).json({error:'Профіль не знайдено'});res.status(500).json({error:'Помилка сервера. Перевірте підключення до PostgreSQL.'})});
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
app.use('/api',(req,res)=>res.status(404).json({error:'Маршрут не знайдено'}));
if(production){
  app.use(express.static(path.join(root,'client/dist')));
  app.get('*',(req,res)=>res.sendFile(path.join(root,'client/dist/index.html')));
}
async function start(){
  if(production && !process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
  await pool.query(await fs.readFile(path.join(root,'server/sql/init.sql'),'utf8'));
  const {rows}=await pool.query('SELECT COUNT(*)::int AS count FROM recipes');
  if(!rows[0].count) await pool.query(await fs.readFile(path.join(root,'server/sql/seed.sql'),'utf8'));
  await pool.query('DELETE FROM sessions WHERE expires_at<NOW()');
  app.listen(process.env.PORT||4000,'0.0.0.0',()=>console.log('NutriPlan ready'));
}
start().catch(err=>{console.error(err);process.exit(1)});
