import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const statuses=['未着手','作業中','できた（実機未確認）','完了（実機で確認済み）','後回し'];
const glyph=['○','◐','◉','●','△'];
const scoreNames=['最初の印象','光と影','材質','形と輪郭','色','奥行き','主役','動き','文字と UI','事実との一致'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function aggregate(p){
 if(!p.items?.length||!p.updatedAt||Number.isNaN(Date.parse(p.updatedAt)))throw Error('Invalid progress record');
 const ids=new Set();
 const weights=[0,0,0,0,0];
 for(const i of p.items){
 const ix=statuses.indexOf(i.status);
 if(ids.has(i.id)||ix<0||!Number.isFinite(i.weight)||i.weight<=0||(ix===4&&!i.reason))throw Error('Invalid progress item '+i.id);
 ids.add(i.id);weights[ix]+=i.weight;
 }
 const total=weights.reduce((a,b)=>a+b,0);
 return {percent:Math.round(100*(weights[2]+weights[3])/total),unverified:100*weights[2]/total,verified:100*weights[3]/total};
}
const mime={'.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml'};
function picture(src,label){
 const file=resolve(root,src);const type=mime[extname(file)];
 if(!file.startsWith(root+sep)||!type)throw Error('Invalid image '+src);
 return '<button class="picture" type="button" aria-label="'+esc(label)+'を拡大"><img loading="lazy" src="data:'+type+';base64,'+readFileSync(file).toString('base64')+'" alt="'+esc(label)+'"></button>';
}
function svg(body,label,w=600,h=145){
 return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(label)+'" xmlns="http://www.w3.org/2000/svg">'+body+'</svg>';
}
const txt=(x,y,s,sz=15)=>'<text x="'+x+'" y="'+y+'" fill="#d5d2c7" font-size="'+sz+'">'+esc(s)+'</text>';
function figures(p){
 const line=(d,stroke='#b79765')=>'<path d="'+d+'" fill="none" stroke="'+stroke+'" stroke-width="2"/>';
 const box=(x,y,w,h)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="4" fill="#253238" stroke="#5c6c68"/>';
 const caption=(n,s)=>'<figure><figcaption><small>予定の図</small><b>'+n+'</b></figcaption>'+s+'</figure>';
 const rings=[6371,6368,6331,5711,3481,1221].map((r,i)=>'<circle cx="65" cy="62" r="'+(r/6371*47)+'" fill="'+p.zones[i].color+'"/>').join('');
 return [
 caption('作品の届き方',svg(box(10,45,135,50)+box(225,45,131,50)+box(463,2,125,40)+box(463,52,125,40)+box(463,102,125,40)+line('M145 70H225M356 70H463M403 70V22H463M403 70V122H463')+txt(24,76,'Codex クラウド')+txt(262,76,'Netlify')+txt(480,28,'PC ブラウザ')+txt(480,78,'タブレット')+txt(480,128,'Quest 3'),'クラウドから公開サイトを通じて PC・タブレット・Quest に配信')),
 caption('採取するものの尺度',svg(line('M13 105H580')+'<path fill="#b09363" d="M20 76l17-13h57l19 12 24 7-24 8-19 9H37L20 88z"/><path fill="#c2c9bf" d="M211 95l11-23 25 3 9 21z"/><path d="M338 92q-22-30 5-31 25 1 15 21-8 13-15 0-4-8 4-9" fill="none" stroke="#c4a681" stroke-width="5"/><path fill="#a0bb7e" d="M490 93l-5-17 12-22 11 18-6 21z"/>'+txt(14,128,'架空の艇・数 m',13)+txt(191,128,'岩片・数 cm',13)+txt(305,128,'化石・数 cm',13)+txt(450,128,'鉱物粒・数 mm',13),'艇と採取物の代表的な大きさ。小さい物は拡大')+'<p>艇は架空の寸法。採取物は観察用に拡大している。</p>'),
 caption('探検中の画面',svg(box(35,7,350,126)+line('M56 32H187M56 39H143M271 31H367M57 109H145M272 109H366')+txt(56,29,'深さ・温度・圧力',12)+txt(282,28,'地球の模型',12)+txt(53,104,'深さの見くらべ',12)+txt(281,104,'図鑑・撮影',12)+txt(409,74,'窓の先に岩と光',14),'計器、図鑑、全体の模型の位置')),
 caption('VR の二つの見方',svg(rings+txt(125,56,'ジオラマ')+txt(125,79,'前方 1.2 m の模型',13)+line('M285 16V112','#495858')+line('M325 96l17-62q55-22 103 0l15 62M329 86h131M345 35l14 52M438 35l-12 52')+txt(471,58,'のりこむ')+txt(471,81,'艇の窓から見る',13),'断面の模型と操縦席を比較'))
 ].join('');
}
function map(p){
 const cells=p.zones.map((z,i)=>{
 const st=p.items.find(q=>q.id==='zone'+z.id)?.status,ink=statuses.indexOf(st)>=2&&statuses.indexOf(st)<=3?z.color:st==='作業中'?'#eeddb3':'#505b58';
 return '<circle cx="'+(34+i*99)+'" cy="32" r="9" fill="'+ink+'"/>'+txt(17+i*99,67,z.name,13)+txt(17+i*99,88,z.start.toLocaleString('en-US')+' km',12);
 });
 const narrow='<div class="map-list">'+p.zones.map(z=>{const state=p.items.find(item=>item.id==='zone'+z.id)?.status||'未着手';return '<div class="map-stop s'+statuses.indexOf(state)+'" style="--rock:'+esc(z.color)+'"><span>'+esc(z.name)+'</span><span>'+z.start.toLocaleString('en-US')+'–'+z.end.toLocaleString('en-US')+' km</span></div>';}).join('')+'</div>';
 return narrow+svg('<path d="M34 32H529" stroke="#657269" fill="none"/>'+cells.join(''),'六つの観察地点。地点間は等間隔',600,100);
}
export function independentReview(review){
 if(!review)return '';
 const cards=review.scores.map(({label,score,note})=>{
  if(!Number.isInteger(score)||score<0||score>10)throw Error('Invalid independent score');
  return '<div style="border:1px solid currentColor;border-radius:.65rem;padding:.9rem;min-width:0">'+
   '<h3 style="font:inherit;font-weight:700;margin:0 0 .45rem">'+esc(label)+' <span style="white-space:nowrap">｜'+score+'/10</span></h3>'+
   '<p style="margin:0">'+esc(note)+'</p></div>';
 }).join('');
 return '<section id="dot-independent-review" aria-labelledby="dot-review-title" style="border:1px solid currentColor;border-radius:1rem;padding:clamp(14px,3.5vw,28px);margin:2.2rem 0;text-align:left;scroll-margin-top:2rem">'+
  '<p style="font-size:.82rem;letter-spacing:.08em">追加レビュー ／ '+esc(review.date)+'</p>'+
  '<h2 id="dot-review-title">'+esc(review.title)+'</h2><p><b>現在地：</b>'+esc(review.status)+'</p>'+
  '<p>'+esc(review.criteria)+'</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.75rem">'+cards+
  '</div><p><b>次に優先すること：</b>'+esc(review.priority)+'</p></section>';
}

function localAssessment(scores,review){
 if(!scores?.length)return '';
 const rows=scores.map(({label,score,basis,remaining})=>{
  const independent=review?.scores.find(item=>item.label===label);
  if(!independent||!Number.isInteger(score)||score<0||score>10)throw Error('Invalid local assessment '+label);
  return '<div class="item"><h3>'+esc(label)+'</h3><p>独立レビュー '+independent.score+'/10　·　今回の制作側評価 '+score+'/10</p>'+
   '<p>'+esc(basis)+'</p><p class="meta">残る確認　'+esc(remaining)+'</p></div>';
 });
 return '<h3>候補版の暫定自己評価（10点満点）</h3>'+rows.join('');
}
function localChecks(records,assessment,review){
 if(!records?.length)return '';
 const entries=records.map(record=>{
  const pictures=(record.views??[]).map(({src,label})=>'<figure>'+picture(src,label)+'<figcaption>実際の画面 · '+esc(label)+'</figcaption></figure>').join('');
  const links=(record.files??[]).map(({path,label})=>{
   const target=resolve(root,path);
   if(!target.startsWith(resolve(root,'docs')+sep)||/[?#]/.test(path))throw Error('Invalid evidence path '+path);
   return '<a href="../'+esc(path)+'">'+esc(label)+'</a>';
  });
  return '<article><h3>'+esc(record.title)+'</h3><p>'+esc(record.date)+' · '+esc(record.environment)+'</p><p>'+esc(record.result)+'</p>'+
   (pictures?'<div class="'+(record.views.length===1?'single-evidence':'compare')+'">'+pictures+'</div>':'')+(links.length?'<p>'+links.join(' ／ ')+'</p>':'')+'</article>';
 }).join('');
 return '<section id="local-checks"><h2>今回の検証記録</h2>'+localAssessment(assessment,review)+entries+'</section>';
}

function reviews(p){
 if(!p.reviews.length){
 if(!p.pendingShots?.length)return '<p class="empty">撮影・採点の記録はまだありません。</p>';
 return '<p>固定した構図で撮影。採点と改稿の結果を整理中。</p>'+p.pendingShots.map(r=>'<details><summary>'+esc(r.label)+'</summary>'+r.views.map((src,i)=>'<figure>'+picture(src,'実際の画面 '+r.label)+'<figcaption>実際の画面 · '+['引き','中','寄り'][i]+'</figcaption></figure>').join('')+'</details>').join('');
 }
 const groups=new Map();
 for(const v of p.reviews){
 if(!p.zones.some(z=>z.id===v.zone)||!Array.isArray(v.views)||v.views.length!==3||!Array.isArray(v.scores)||v.scores.length!==10||v.scores.some(n=>!Number.isInteger(n)||n<1||n>5))throw Error('Invalid review '+v.zone);
 const a=groups.get(v.zone)??[];a.push(v);groups.set(v.zone,a);
 }
 return p.zones.map(z=>{
 const rows=(groups.get(z.id)||[]).sort((a,b)=>a.round-b.round);
 if(!rows.length)return '<h3>'+esc(z.name)+'</h3><p>撮影前</p>';
 const first=rows[0],last=rows.at(-1);
 const pairs=['引き','中','寄り'].map((name,i)=>'<div class="pair"><b>'+name+'</b><div class="compare">'+[first,...(first!==last?[last]:[])].map(r=>'<figure>'+picture(r.views[i],z.name+' '+name+' '+r.round+'巡目の実際の画面')+'<figcaption>実際の画面 · '+r.round+'巡目</figcaption></figure>').join('')+'</div></div>').join('');
 return '<article><h3>'+esc(z.name)+'</h3>'+pairs+'<table><thead><tr><th>採点項目</th>'+rows.map(r=>'<th>'+r.round+'巡</th>').join('')+'</tr></thead><tbody>'+scoreNames.map((s,i)=>'<tr><th>'+s+'</th>'+rows.map(r=>'<td>'+r.scores[i]+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+rows.map(r=>'<p>'+r.round+'巡目　'+esc(r.note)+'</p>').join('')+(last.motion?'<figure>'+picture(last.motion,'連続した動きの実際の画面')+'<figcaption>実際の画面 · 連続撮影</figcaption></figure>':'')+'</article>';
 }).join('');
}
function budgets(p){
 return (p.budgets||[]).map(b=>'<h3>'+esc(b.label)+'</h3><p>'+esc(b.note)+'</p><div class="overflow"><table><thead><tr><th>場面</th><th>描画命令</th><th>三角形</th><th>粒子</th></tr></thead><tbody>'+b.rows.map(r=>'<tr><th>'+esc(r.label)+'</th>'+[r.calls,r.triangles,r.points].map(v=>'<td>'+Number(v).toLocaleString('en-US')+'</td>').join('')+'</tr>').join('')+'</tbody><tfoot><tr><th>上限</th>'+b.limit.map(v=>'<td>'+v.toLocaleString('en-US')+'</td>').join('')+'</tr></tfoot></table></div>').join('');
}
function layouts(p){
 if(!p.layouts?.length)return '';
 return '<h3>画面サイズによる見え方</h3><div class="refs">'+p.layouts.map(r=>'<figure>'+picture(r.src,'実際の画面 '+r.label)+'<figcaption>実際の画面 · '+esc(r.label)+'</figcaption><a href="'+esc(r.full)+'">元の大きさで開く</a></figure>').join('')+'</div>';
}
function inspections(p){
 return (p.inspections||[]).map(r=>'<figure><figcaption><small>実際の画面</small><b>'+esc(r.label)+'</b></figcaption>'+picture(r.src,'実際の画面 '+r.label)+'<p>'+esc(r.note)+'</p></figure>').join('');
}
function references(p){
 if(!p.references?.length)return '';
 return '<details class="references"><summary>各層の参考画像（生成）</summary><div class="refs">'+p.references.map(r=>'<figure>'+picture(r.src,'参考画像（生成） '+r.label)+'<figcaption>参考画像（生成） · '+esc(r.label)+'</figcaption></figure>').join('')+'</div></details>';
}
function numbers(n){return Number.isFinite(n)?Number(n.toFixed(3)).toString():'—';}
function audio(p){
 if(!p.audio.length)return '<p class="empty">音源の数値と図を準備中です。</p>';
 const mix=p.audio.find(c=>c.id==='browser-mix')||p.audio.find(c=>c.group==='mix');
 const ok=p.audio.filter(c=>c.clipped===0&&c.finite).length;
 const overview='<p>検査した音源 '+p.audio.length+' 件。クリップがなく、数値が発散していない音源 '+ok+' 件。</p>'+(mix?'<p>代表ミックス　'+numbers(mix.lufs)+' LUFS ／ ピーク '+numbers(mix.peakDb)+' dBFS ／ '+numbers(p.audioRate/1000)+' kHz</p>':'');
 return overview+'<p>'+esc(p.audioNote)+'</p>'+p.audio.filter(c=>c.plot).map(c=>'<figure><figcaption><small>実際の画面 · 音の検査</small><b>'+esc(c.label)+'</b></figcaption>'+picture(c.plot,'波形とスペクトログラム '+c.label)+'</figure>').join('')+'<details><summary>全音源の数値</summary><div class="overflow"><table><tr><th>音源</th><th>ピーク dB</th><th>LUFS</th><th>直流分</th><th>クリップ</th><th>静音比率</th><th>秒</th></tr>'+p.audio.map(c=>'<tr><th>'+esc(c.label)+'</th><td>'+numbers(c.peakDb)+'</td><td>'+numbers(c.lufs)+'</td><td>'+esc(c.dc)+'</td><td>'+esc(c.clipped)+'</td><td>'+numbers(c.quietFraction)+'</td><td>'+numbers(c.seconds)+'</td></tr>').join('')+'</table></div></details>';
}
const style=`
:root{color-scheme:dark;--bg:#111919;--panel:#1a2424;--ink:#eeeae0;--muted:#aeb6ab;--rule:#40504a;--gold:#d4b276}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,sans-serif}main,nav,footer{max-width:840px;margin:auto;padding:0 clamp(18px,4vw,48px)}nav{display:flex;align-items:center;justify-content:space-between;padding-top:18px;padding-bottom:16px;border-bottom:1px solid var(--rule);font-size:13px}a{color:#e4ce9f;text-underline-offset:.25em}.indexlinks{display:flex;gap:16px;flex-wrap:wrap;margin-top:18px}.indexlinks a{font-size:14px}nav span,.meta,small,time,figcaption{color:var(--muted)}header{padding:55px 0 35px}header h1{font:500 clamp(30px,7vw,64px)/1.15 serif;letter-spacing:-.06em;margin:.2em 0 .4em}header p{margin:.25em 0}.count{font:400 clamp(62px,12vw,108px)/1 Georgia,serif;letter-spacing:-.06em}.count span{font-size:.38em;letter-spacing:0}.bar{height:8px;border-radius:5px;background:#394541;display:flex;overflow:hidden;margin:12px 0}.bar i{display:block;background:#bb9e68}.bar em{display:block;background:#88bd9e}section{border-top:1px solid var(--rule);padding:30px 0}h2{font:500 27px/1.35 serif;margin:0 0 20px}h3{font-size:20px}p{margin:.5em 0}.item{padding:15px 0;border-top:1px solid #33413e}.item h3{display:flex;align-items:baseline;gap:.7em;margin:0}.item h3 span{font:12px monospace;color:var(--gold)}.status{white-space:nowrap;font-size:12px;color:var(--muted)}.status.s1,.status.s2{color:var(--gold)}.status.s3{color:#88bd9e}.item p,.item a{font-size:14px}.statusrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.empty{border-left:2px solid var(--gold);padding-left:.8em;color:var(--muted)}figure{margin:10px 0 20px}figure p{padding:0 12px}.figs figure{background:var(--panel);padding:16px}.figs small,.audio small{display:block}figcaption b{display:block;color:var(--ink);font-size:16px}svg,img{max-width:100%;height:auto;display:block}svg{width:100%}.map-list{display:none}.journey{overflow-x:auto}.journey svg{min-width:480px}.compare{display:grid;grid-template-columns:1fr 1fr;gap:8px}.picture{background:none;border:0;display:block;padding:0;cursor:zoom-in;width:100%}.picture{min-height:32px}.compare .picture{aspect-ratio:16/9}.picture img{width:100%}.pair{margin-top:18px}.pair b{color:var(--gold)}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:5px 8px;border-bottom:1px solid var(--rule);text-align:right}th:first-child{text-align:left}.refs{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}.overflow{overflow-x:auto}details{margin:18px 0}summary{cursor:pointer}dialog{max-width:96vw;max-height:96vh;color:var(--ink);background:var(--bg);border:1px solid var(--rule);padding:8px}dialog::backdrop{background:#000c}dialog img{max-height:84vh;margin:auto}dialog button{background:var(--panel);color:var(--ink);border:1px solid var(--rule);padding:6px 16px;cursor:pointer}footer{padding-top:16px;padding-bottom:40px;font-size:13px;color:var(--muted)}@media(max-width:480px){.journey svg{display:none}.map-list{display:block;padding:8px 2px}.map-stop{position:relative;display:flex;justify-content:space-between;margin-left:7px;border-left:1px solid #56645f;padding:8px 0 8px 21px}.map-stop span:last-child{font-variant-numeric:tabular-nums;color:var(--muted);font-size:13px}.map-stop:before{content:'';position:absolute;left:-5px;top:17px;width:9px;height:9px;border-radius:100%;background:#50615b}.map-stop.s1:before{background:#d8bd86;box-shadow:0 0 10px #ffc15799}.map-stop.s2:before,.map-stop.s3:before{background:var(--rock)}header{padding-top:32px}.compare{gap:4px}.figs figure{padding:8px}.figs svg{min-width:370px}.figs figure{overflow:auto}}
`;
const list=(xs,empty)=>xs.length?'<ul>'+xs.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>'+esc(empty)+'</p>';
export function build(p){
 const a=aggregate(p);
 const date=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(p.updatedAt));
 const items=p.items.map((i,k)=>'<div class="item"><h3><span>'+String(k+1).padStart(2,'0')+'</span>'+esc(i.name)+'</h3><p>'+esc(i.description)+'</p><div class="statusrow"><span class="status s'+statuses.indexOf(i.status)+'">'+glyph[statuses.indexOf(i.status)]+' '+esc(i.status)+'</span><time>'+esc(i.date||'終了日 —')+'</time><a href="'+esc(i.link)+'">関連ページ</a></div>'+(i.reason?'<p>'+esc(i.reason)+'</p>':'')+'</div>').join('');
 const doc='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="OpenAI Codex"><title>制作の進み具合｜'+esc(p.title)+'</title><style>'+style+'</style></head><body><nav><a href="../index.html">← 探検の入口</a><span>かくれた世界たんけん</span></nav><main><header><p class="meta">制作の進み具合</p><h1>'+esc(p.title)+'</h1><div class="count">'+a.percent+'<span> %</span></div><div class="bar" aria-label="制作の進み具合 '+a.percent+'%"><i style="width:'+a.unverified+'%"></i><em style="width:'+a.verified+'%"></em></div><p>'+esc(p.stage)+'</p><p class="meta">公開・検査を通った項目の重みから計算。金色は実機未確認、緑は実機確認済み。</p><p class="meta">'+esc(p.tools.join(' ／ '))+'<br>最終更新 '+date+'（日本時間）</p><div class="indexlinks">'+(p.localChecks?.length?'<a href="#local-checks">今回の検証記録</a>':'')+'<a href="#views">実際の画面と採点</a><a href="#audition">音の検査</a><a href="#log">制作記録</a></div></header><section><h2>旅の地図</h2><small>予定の図 · 六つの観察地点</small><div class="journey">'+map(p)+'</div></section><section><h2>制作項目</h2><p class="meta">'+statuses.map((s,i)=>glyph[i]+' '+s).join('　')+'</p>'+items+'</section>'+independentReview(p.independentReview)+localChecks(p.localChecks,p.localAssessment,p.independentReview)+'<section id="views"><h2>実際の画面と採点</h2>'+reviews(p)+layouts(p)+inspections(p)+budgets(p)+references(p)+'</section><section class="figs"><h2>探検を図で見る</h2>'+figures(p)+'</section><section class="audio" id="audition"><h2>音の検査</h2>'+audio(p)+'</section><section id="log"><h2>制作記録</h2>'+list(p.history,'最初の記録を準備中。')+'<h3>次にやること</h3>'+list(p.next,'なし')+'<h3>未解決</h3>'+list(p.issues,'記録なし')+'<h3>実機でお願いしたいこと</h3>'+list(p.requests,'検証後に記載。')+'<p>事実データの「要確認」　'+(p.uncertainFacts==null?'集計前':p.uncertainFacts+' 件')+'</p></section></main><footer>この作品は OpenAI Codex（クラウド）で制作しました<br>使用モデルとソフト　'+esc(p.tools.join(' ／ '))+'<br>MADE WITH CODEX — 2026年11月</footer><dialog><form method="dialog"><button>閉じる</button></form><img alt=""></dialog><script>const dialog=document.querySelector("dialog");document.addEventListener("click",event=>{const image=event.target.closest(".picture")?.querySelector("img");if(image){const target=dialog.querySelector("img");target.src=image.src;target.alt=image.alt;dialog.showModal()}else if(event.target===dialog)dialog.close()});</script></body></html>';
 const out=resolve(root,'progress/index.html');
 writeFileSync(out+'.tmp',doc);renameSync(out+'.tmp',out);
 return a;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))build(JSON.parse(readFileSync(resolve(root,'progress/progress.json'),'utf8')));
