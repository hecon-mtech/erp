// Start a disposable example facility on loopback, with a single fictional meal for the demo date.
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';

const dir=mkdtempSync(join(tmpdir(),'mtech-meal-demo-'));
const path=join(dir,'facility.sqlite');
copyFileSync('database/example.sqlite',path);
const db=new DatabaseSync(path);
try {
  db.exec('PRAGMA foreign_keys=ON');
  const item=db.prepare("SELECT id FROM care_plan_item WHERE plan_id=2 AND service_code='meal.lunch'").get();
  db.prepare(`INSERT INTO meal_record(item_id,occurred_at,recorded_at,status,actual_diet,actual_help,intake,performer,recorder)
    VALUES (?,unixepoch('2026-11-14T12:20:00+09:00'),unixepoch('2026-11-14T12:22:00+09:00'),'provided','다진식','부분 도움','half','training:planner','training:planner')`).run(item.id);
} finally {db.close();}
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5174','--strictPort'],{
  stdio:'inherit',env:{...process.env,MTECH_DEMO_DATABASE:path}
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.kill(signal));
server.on('exit',code=>{rmSync(dir,{recursive:true,force:true});process.exitCode=code??0;});
