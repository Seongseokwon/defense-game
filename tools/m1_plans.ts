// M1 검증: 배치 계획 5종 × 업그레이드 전략 2종. node --experimental-strip-types tools/m1_plans.ts
import { readFileSync } from 'node:fs';
import { playBot, type Plan } from '../src/sim/bot.ts';
import { STAGE1_MAP } from '../src/sim/maps.ts';
const st = JSON.parse(readFileSync(new URL('../docs/data/stage-1.json', import.meta.url),'utf8'));
const plans: Record<string, Plan> = {
  'A 화살3 빙결 대포 철갑2 대공': [['arrow',8],['arrow',9],['arrow',10],['frost',3],['cannon',0],['pierce',11],['pierce',7],['antiair',2]],
  'B 화살2 철갑4 대포 대공': [['arrow',8],['arrow',9],['pierce',10],['cannon',0],['pierce',11],['pierce',7],['pierce',3],['antiair',2]],
  'C 철갑6 대포 대공': [['pierce',8],['pierce',9],['pierce',10],['pierce',11],['cannon',0],['pierce',7],['pierce',3],['antiair',2]],
  'D 화살4 철갑4 대공2 (대포 없음)': [['arrow',8],['arrow',9],['arrow',10],['arrow',11],['pierce',4],['pierce',5],['pierce',7],['pierce',3],['antiair',0],['antiair',2]],
  'E 철갑8 대공2': [['pierce',8],['pierce',9],['pierce',10],['pierce',11],['pierce',4],['pierce',5],['pierce',7],['pierce',3],['antiair',0],['antiair',2]],
};
for (const [name, plan] of Object.entries(plans)) for (const adaptive of [false, true]) {
  const { run, log } = playBot(st, STAGE1_MAP, plan, adaptive);
  console.log(`${name} ${adaptive?'적응':'싼순'}: ${run.phase==='won'?'클리어 ♥'+run.lives:'w'+(run.wave+1)+' 패배'}  ${log.filter(l=>l.leaked).map(l=>'w'+l.wave+':-'+l.leaked).join(' ')}`);
}
