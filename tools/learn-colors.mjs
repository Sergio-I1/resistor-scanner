// Learns how each band color looks in real photos. Prints numbers to paste into app/engine.js (LEARNED).
import * as E from '../app/engine.js'; import {cases,load} from './photo-test.mjs';
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]};
const S={tan:{},blue:{}}; let used=0;
const hold=process.argv[2]; // leave-out pattern for honest testing
for(const c of cases()){ if(hold&&c.name.match(hold))continue;
  const r=E.read(await load(c.file)); if(r.bands.length!==c.truth.length)continue;
  const cost=seq=>r.bands.reduce((s,b,i)=>s+(b.names.find(n=>n.name===seq[i])?.cost??50),0);
  const rev=[...c.truth].reverse(), seq=cost(c.truth)<=cost(rev)?c.truth:rev; used++;
  r.bands.forEach((b,i)=>{ if(c.set==='B'&&seq[i]==='orange')return; (S[r.kind][seq[i]]||=[]).push(b.lab); });
}
const out={tan:{},blue:{}};
for(const k in S)for(const name in S[k]){const a=S[k][name]; if(a.length<6)continue; const m=[0,1,2].map(j=>med(a.map(v=>v[j])));
  const sp=med(a.map(v=>Math.hypot((v[0]-m[0])*.8,v[1]-m[1],v[2]-m[2]))); out[k][name]=[...m.map(v=>+v.toFixed(1)),+Math.max(6,Math.min(11,sp*1.3+3)).toFixed(1),a.length];}
console.error('used',used); console.log(JSON.stringify(out));
