// マスターモードの管理画面（P13-07）。開いている間だけ1秒ごとに数値とグラフを更新する。
// グラフは1つに1系列（タイトルが系列名）、縦軸は1本。密度は単一色相の明→暗。
import type { HistoryPoint, WorldStats } from './master-stats';

const INK='#191919', MUTED='#666666', GRID='#e3e7e5', SERIES='#257de0';
const RAMP=['#cce3fd','#9dc8f7','#6aabf1','#338ced','#2370cd','#1757ac','#0e3d7e'];

export type Performance={fps:number; memory?:number; stepsPerSecond:number; regionWork:number; speed:number; target:number};
export type DashboardSource={
  stats():WorldStats|undefined;
  drawn():number;
  observeRegion(x:number,z:number):boolean;
  breeding():{label:string;value:number}[];
  history():HistoryPoint[];
  density():{x:number;z:number;n:number}[];
  radius():number;
  yearSeconds():number;
  performance():Performance;
};

const fmt=(n:number)=>n>=1e6?`${(n/1e6).toFixed(2)}M`:n>=1e4?`${(n/1e3).toFixed(1)}k`:Math.round(n).toLocaleString();

export function masterDashboard(source:DashboardSource){
  const button=document.createElement('button');
  button.type='button';button.id='master-dashboard-button';button.textContent='管理';button.setAttribute('aria-label','マスターモードの管理画面');
  Object.assign(button.style,{position:'fixed',left:'calc(max(12px, env(safe-area-inset-left)) + 92px)',top:'calc(max(12px, env(safe-area-inset-top)) + 48px)',right:'auto',bottom:'auto',width:'auto',height:'auto',margin:'0',zIndex:'30',
    padding:'7px 12px',borderRadius:'999px',border:'0',background:'rgba(20,30,26,.78)',color:'#fff',font:'600 12px/1.2 system-ui'});
  const dialog=document.createElement('dialog');dialog.id='master-dashboard';
  Object.assign(dialog.style,{width:'min(94vw, 720px)',maxHeight:'90vh',overflowY:'auto',border:'0',borderRadius:'14px',padding:'14px',font:'13px/1.45 system-ui',color:INK,background:'#ffffff'});
  const title=document.createElement('h2');title.textContent='管理画面';title.style.cssText='margin:0 0 8px;font-size:17px';
  const tiles=document.createElement('div');tiles.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px';
  const charts=document.createElement('div');charts.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:12px';
  const close=document.createElement('button');close.type='button';close.textContent='閉じる';close.style.cssText='margin-top:12px;width:100%;padding:8px;border-radius:9px;border:0;background:#e6ebe8;color:#191919';
  close.addEventListener('click',()=>dialog.close());
  dialog.append(title,tiles,charts,close);
  document.body.append(button,dialog);

  function tile(label:string,value:string,sub?:string){
    const t=document.createElement('div');t.style.cssText='padding:7px 9px;border-radius:9px;background:#f4f6f5';
    t.innerHTML='';const l=document.createElement('div');l.textContent=label;l.style.cssText=`font-size:11px;color:${MUTED}`;
    const v=document.createElement('div');v.textContent=value;v.style.cssText='font-size:17px;font-weight:650;font-variant-numeric:tabular-nums';
    t.append(l,v);
    if(sub){const s=document.createElement('div');s.textContent=sub;s.style.cssText=`font-size:10px;color:${MUTED}`;t.append(s);}
    return t;
  }
  /** 1系列の折れ線（ホバーで値を表示）。 */
  function lineChart(name:string,points:{t:number;v:number}[],years:(t:number)=>string){
    const box=document.createElement('figure');box.style.cssText='margin:0;position:relative';
    const cap=document.createElement('figcaption');cap.textContent=name;cap.style.cssText='font-size:12px;font-weight:600;margin-bottom:2px';
    const canvas=document.createElement('canvas'), w=320, h=130, dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=w*dpr;canvas.height=h*dpr;canvas.style.cssText='width:100%;height:auto;display:block;touch-action:none';
    const tip=document.createElement('div');tip.style.cssText=`position:absolute;pointer-events:none;padding:3px 6px;border-radius:6px;background:${INK};color:#fff;font-size:11px;display:none;white-space:nowrap`;
    box.append(cap,canvas,tip);
    const ctx=canvas.getContext('2d')!;
    const pad={l:40,r:8,t:8,b:20};
    // 目盛りが整数になるよう、上端を偶数に切り上げる。
    const top=Math.max(2,Math.ceil(Math.max(...points.map(p=>p.v),0))), max=top%2?top+1:top, t0=points[0]?.t??0, t1=Math.max(t0+1,points[points.length-1]?.t??1);
    const X=(t:number)=>pad.l+(t-t0)/(t1-t0)*(w-pad.l-pad.r), Y=(v:number)=>h-pad.b-v/max*(h-pad.t-pad.b);
    function paint(hover?:number){
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
      ctx.font='10px system-ui';ctx.fillStyle=MUTED;ctx.strokeStyle=GRID;ctx.lineWidth=1;
      for(let k=0;k<=2;k++){const v=max*k/2, y=Y(v);ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.fillText(fmt(v),4,y+3);}
      ctx.fillText(years(t0),pad.l,h-5);const end=years(t1);ctx.fillText(end,w-pad.r-ctx.measureText(end).width,h-5);
      if(points.length<2){ctx.fillText('データを集めています…',pad.l+8,h/2);return;}
      ctx.strokeStyle=SERIES;ctx.lineWidth=2;ctx.lineJoin='round';ctx.beginPath();
      points.forEach((p,i)=>i?ctx.lineTo(X(p.t),Y(p.v)):ctx.moveTo(X(p.t),Y(p.v)));ctx.stroke();
      if(hover!==undefined){
        const p=points[hover];ctx.strokeStyle=MUTED;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(X(p.t),pad.t);ctx.lineTo(X(p.t),h-pad.b);ctx.stroke();
        ctx.fillStyle='#fff';ctx.strokeStyle=SERIES;ctx.lineWidth=2;ctx.beginPath();ctx.arc(X(p.t),Y(p.v),4,0,6.283);ctx.fill();ctx.stroke();
      }
    }
    canvas.addEventListener('pointermove',e=>{
      if(points.length<2)return;
      const r=canvas.getBoundingClientRect(), x=(e.clientX-r.left)/r.width*w;
      let best=0;points.forEach((p,i)=>{if(Math.abs(X(p.t)-x)<Math.abs(X(points[best].t)-x))best=i;});
      paint(best);const p=points[best];
      tip.textContent=`${years(p.t)}：${fmt(p.v)}`;tip.style.display='block';
      tip.style.left=`${Math.min(r.width-90,Math.max(0,X(p.t)/w*r.width-40))}px`;tip.style.top='18px';
    });
    canvas.addEventListener('pointerleave',()=>{tip.style.display='none';paint();});
    paint();
    return box;
  }
  /** 地域ごとの生物密度（上から見た地図、単一色相）。 */
  function heatmap(cells:{x:number;z:number;n:number}[],radius:number){
    const box=document.createElement('figure');box.style.cssText='margin:0';
    const cap=document.createElement('figcaption');cap.textContent='地域ごとの生物密度';cap.style.cssText='font-size:12px;font-weight:600;margin-bottom:2px';
    const canvas=document.createElement('canvas'), size=180, dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=size*dpr;canvas.height=size*dpr;canvas.style.cssText='width:100%;max-width:220px;height:auto;display:block;border-radius:8px;background:#f4f6f5';
    const ctx=canvas.getContext('2d')!;ctx.setTransform(dpr,0,0,dpr,0,0);
    // 生き物のいる範囲に合わせて拡大する（島の3倍より狭くはしない）。
    const reach=Math.min(radius,Math.max(radius*.06,...cells.filter(c=>c.n>=.5).map(c=>Math.hypot(c.x,c.z)+64))*1.1);
    radius=reach;
    const max=Math.max(1,...cells.map(c=>c.n)), k=size/(radius*2), cell=Math.max(2,64*k-1);
    for(const c of cells){
      if(c.n<.5)continue;
      ctx.fillStyle=RAMP[Math.min(RAMP.length-1,Math.floor(c.n/max*RAMP.length))];
      ctx.fillRect((c.x+radius)*k-cell/2,(c.z+radius)*k-cell/2,cell,cell);
    }
    ctx.strokeStyle=MUTED;ctx.lineWidth=1;ctx.beginPath();ctx.arc(size/2,size/2,Math.max(3,radius*k*.06),0,6.283);ctx.stroke();
    const legend=document.createElement('div');legend.style.cssText=`display:flex;align-items:center;gap:4px;font-size:10px;color:${MUTED};margin-top:3px`;
    legend.append('少');for(const c of RAMP){const s=document.createElement('span');s.style.cssText=`width:12px;height:8px;border-radius:2px;background:${c}`;legend.append(s);}legend.append(`多（最大${fmt(max)}体/地域）`);
    const counts=document.createElement('select');
    counts.setAttribute('aria-label','地域別の生物数');
    counts.style.cssText='display:block;max-width:100%;margin-top:6px';
    const populated=cells.filter(c=>c.n>=.5).sort((a,b)=>b.n-a.n);
    if(!populated.length)counts.add(new Option('観察できる拡張地域がありません'));
    for(const [i,c] of populated.entries()){
      counts.add(new Option(`(${Math.floor(c.x/64)}, ${Math.floor(c.z/64)})　${Math.round(c.n).toLocaleString()}体`,String(i)));
    }
    counts.disabled=!populated.length;
    const visit=document.createElement('button');
    visit.type='button';visit.textContent='この地域を観察';visit.disabled=!populated.length;
    visit.style.cssText='margin-top:6px;padding:6px 10px;border-radius:8px;border:0;background:#e6ebe8;color:#191919';
    const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
    visit.addEventListener('click',()=>{
      const c=populated[counts.selectedIndex];
      if(c&&source.observeRegion(c.x,c.z))dialog.close();
      else{status.hidden=false;status.textContent='この地域で観察できる生物が見つかりませんでした。';}
    });
    box.append(cap,canvas,legend,counts,visit,status);
    return box;
  }
  function render(){
    const s=source.stats(), perf=source.performance();
    if(!s)return;
    // 時間の目盛り：1日未満は時間、1年（16日）未満は日、それ以上は年。
    const year=(t:number)=>{const y=t/source.yearSeconds(), d=y*16;return d<1?`${(d*24).toFixed(1)}時間`:y<1?`${d.toFixed(1)}日`:`${y.toFixed(y<10?1:0)}年`;};
    tiles.replaceChildren(
      tile('世界の経過',s.years<1?`${s.days}日`:`${s.years.toFixed(s.years<10?2:0)}年`,`${s.days.toLocaleString()}日目`),
      tile('全世界の生命数',s.total.toLocaleString(),`島 ${fmt(s.island)}・外 ${fmt(s.outer)}`),
      tile('描画中の生命数',fmt(source.drawn())),tile('生物数上限',s.limit.toLocaleString()),tile('環境収容力',s.carryingCapacity.toLocaleString()),
      tile('種類数',fmt(s.species)),tile('誕生数',fmt(s.births)),tile('死亡数',fmt(s.deaths)),
      tile('絶滅種数',fmt(s.extinct)),tile('新種発生数',fmt(s.newSpecies)),tile('最大世代数',fmt(s.generation),'島の個体'),
      tile('植物',fmt(s.plants),`木 ${fmt(s.trees)}`),tile('文明（集落）',fmt(s.civilizations)),tile('生物のいる地域',fmt(s.regions)),
      tile('繁殖失敗（島）',source.breeding().slice(0,5).map(c=>`${c.label} ${fmt(c.value)}`).join('・')),
      tile('繁殖阻害の推計（外）',source.breeding().slice(5).map(c=>`${c.label} ${fmt(c.value)}`).join('・')),
      tile('FPS',perf.fps.toFixed(0)),tile('メモリ',perf.memory===undefined?'取得不可':`${(perf.memory/1048576).toFixed(0)}MB`),
      tile('計算量/秒',`${fmt(perf.stepsPerSecond)}歩`,`地域 ${fmt(perf.regionWork)}回`),
      tile('倍率',perf.target===Infinity?'最大':perf.target===0?'停止':`${perf.target}倍`,`実測 ${perf.speed.toFixed(perf.speed<100?1:0)}倍`)
    );
    const h=source.history();
    charts.replaceChildren(
      lineChart('生物数（島＋外）',h.map(p=>({t:p.t,v:p.total})),year),
      lineChart('種の多様性（種類数）',h.map(p=>({t:p.t,v:p.species})),year),
      lineChart('文明の発展（集落の数）',h.map(p=>({t:p.t,v:p.civ})),year),
      heatmap(source.density(),source.radius())
    );
  }
  let timer=0;
  title.tabIndex=-1;
  button.addEventListener('click',()=>{render();dialog.showModal();title.focus();dialog.scrollTop=0;clearInterval(timer);timer=window.setInterval(()=>{if(dialog.open&&!dialog.querySelector('canvas:hover, figure:focus-within'))render();},1000);});
  dialog.addEventListener('close',()=>clearInterval(timer));
  return {button,dialog,render};
}
