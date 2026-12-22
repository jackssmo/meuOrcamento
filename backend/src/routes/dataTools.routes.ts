import {bankRows,bankSettings} from '../services/BankFeed';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import db from '../config/db';
import type { AuthRequest } from '../middleware/auth.middleware';
import { batchEditSchema, commitSchema, filterSchema, previewSchema, ruleSchema, suggestionSchema } from '../validators/dataTools.schema';
import { categorizer, commitImport, editBatch, reviewRows, undoImport } from '../repositories/ImportRepository';
import { financialBackup, readTools } from '../repositories/DataToolsRepository';

import { recover, snapshot } from '../repositories/RecoveryRepository';
const router = Router();
const owner = (req: AuthRequest) => req.user!.id;

router.get('/', async (req,res) => {
  res.json(await readTools(owner(req)));
});

router.get('/bank',async(req,res)=>{
  const config=bankSettings(owner(req));
  if(!config)return res.json({enabled:false});
  try{
    const rows=await bankRows(config);
    res.set('Cache-Control','no-store').json({enabled:true,rows});
  }catch{res.status(502).json({error:'Falha ao buscar movimentações no Pluggy. Confira a configuração e o consentimento.'});}
});

router.get('/snapshots',async(req,res)=>{
  const user=owner(req);
  await snapshot(user,true);
  res.set('Cache-Control','no-store').json((await db.query(
    'SELECT id::text,created_at,daily FROM financial_snapshots WHERE user_id=$1 ORDER BY id DESC',[user])).rows);
});
router.post('/restore',async(req,res)=>{res.json(await recover(owner(req),req.body));});

router.get('/backup', async (req,res) => {
  res.set('Cache-Control','no-store').attachment('meu-orcamento.json').type('application/json')
    .send(await financialBackup(owner(req)));
});

router.post('/preview', async (req,res) => {
  const { rows } = previewSchema.parse(req.body);
  res.json({ id: randomUUID(), rows: await reviewRows(owner(req), rows) });
});

router.post('/imports', async (req,res) => {
  const { id, filename, rows } = commitSchema.parse(req.body);
  res.status(201).json(await commitImport(owner(req), id, filename, rows));
});

router.delete('/imports/:id', async (req,res) => {
  const result = await undoImport(owner(req), z.uuid().parse(req.params.id));
  if (!result) return res.status(404).json({ error: 'Lote não encontrado ou já desfeito.' });
  return res.json(result);
});

router.patch('/batch', async (req,res) => {
  res.json(await editBatch(owner(req),batchEditSchema.parse(req.body)));
});

router.post('/suggest', async (req,res) => {
  const {description,type,amount,card} = suggestionSchema.parse(req.body);
  const suggest = await categorizer(owner(req));
  res.json(suggest(description,type,amount,card));
});

router.post('/rules', async (req,res) => {
  const {pattern,kind,category,min,max,card} = ruleSchema.parse(req.body);
  await db.query(`INSERT INTO category_rules (user_id,pattern,kind,category,min_amount,max_amount,card) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(user_id,pattern,kind) DO UPDATE SET category=EXCLUDED.category,min_amount=EXCLUDED.min_amount,max_amount=EXCLUDED.max_amount,card=EXCLUDED.card`,
    [owner(req),pattern.toLowerCase(),kind,category,min??null,max??null,card||null]);
  res.status(204).send();
});

router.post('/filters', async (req,res) => {
  const {name,filters} = filterSchema.parse(req.body);
  await db.query(`INSERT INTO saved_filters (user_id,name,filters) VALUES ($1,$2,$3)
    ON CONFLICT(user_id,name) DO UPDATE SET filters=EXCLUDED.filters`, [owner(req),name,JSON.stringify(filters)]);
  res.status(204).send();
});

for (const [path,table] of [['rules','category_rules'],['filters','saved_filters']] as const) {
  router.delete('/'+path+'/:id', async (req,res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id);
    const { rows } = await db.query(`DELETE FROM ${table} WHERE user_id=$1 AND id=$2 RETURNING id`, [owner(req),id]);
    if (!rows.length) return res.status(404).json({ error: 'Registro não encontrado.' });
    return res.status(204).send();
  });
}

router.post('/read', async (req,res) => {
  const keys = z.array(z.string().trim().min(1).max(500)).max(1000).parse(req.body);
  await db.query(`INSERT INTO notification_reads(user_id,notice) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
    [owner(req), keys]);
  res.status(204).send();
});

export default router;
