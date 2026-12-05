// マスターモードの管理パネル（P13）。今はフィールドの広さの設定だけ。管理画面（P13-07）でここに項目を足す。
import { FIELD_SCALES, MAX_FIELD_SCALE, clampScale, performanceScale } from './field';
import { DENSITY_MAX, DENSITY_MIN } from './regions';
import { SPEEDS, speedLabel } from './master-speed';

/** 個体数の目標（P13-04）。収容上限として密度に換算する。 */
export const POPULATION_TARGETS=[1000,10000,50000,100000,500000,1000000] as const;
export type DensityControl={get():number; set(value:number):void; capacity():number|undefined; outer():number|undefined};

/** current は今の倍率、auto は自動で広げるか。choose(0) で自動にする。 */
export function masterPanel(current:()=>number,choose:(scale:number)=>void,density?:DensityControl,auto:()=>boolean=()=>false,leave?:()=>void,planet?:{active():boolean;toggle():Promise<boolean>}){
  const button=document.createElement('button');
  button.type='button';button.id='master-button';button.textContent='MASTER';button.setAttribute('aria-label','マスターモードの設定');
  Object.assign(button.style,{position:'fixed',left:'max(12px, env(safe-area-inset-left))',top:'calc(max(12px, env(safe-area-inset-top)) + 48px)',right:'auto',bottom:'auto',width:'auto',height:'auto',margin:'0',zIndex:'30',
    padding:'7px 12px',borderRadius:'999px',border:'0',background:'rgba(120,40,40,.85)',color:'#fff',font:'600 12px/1.2 system-ui',letterSpacing:'.08em'});
  const dialog=document.createElement('dialog');dialog.id='master-panel';
  Object.assign(dialog.style,{maxWidth:'min(92vw, 420px)',border:'0',borderRadius:'14px',padding:'16px',font:'14px/1.5 system-ui',color:'#1d2a24',background:'#f7f9f8',maxHeight:'88vh',overflowY:'auto'});
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory??4, cores=navigator.hardwareConcurrency??4, best=performanceScale(memory,cores);
  function render(){
    dialog.replaceChildren();
    const title=document.createElement('h2');title.textContent='フィールドの広さ';title.style.cssText='margin:0 0 4px;font-size:17px';
    const note=document.createElement('p');note.style.cssText='margin:0 0 10px;font-size:12px;color:#55625b';
    note.textContent=`現在：${current()}倍${auto()?'（自動）':''}（元の島の面積が1倍）。「自動」では、生き物がフィールドの縁まで広がるとフィールドも広がります。元の島・生物・建物はそのまま残ります。`;
    const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:6px';
    const options:[string,number][]=[['自動',0],...FIELD_SCALES.map(n=>[n===1?'島だけ':`${n}倍`,n] as [string,number]),[`性能最大（${best}倍）`,best]];
    for(const [label,scale] of options){
      const b=document.createElement('button');b.type='button';b.textContent=label;
      const on=scale===0?auto():!auto()&&scale===current();
      b.style.cssText=`padding:8px 4px;border-radius:9px;border:1px solid #c9d3cd;background:${on?'#7a2a2a':'#f4f6f5'};color:${on?'#fff':'#1d2a24'};font-size:12px`;
      b.addEventListener('click',()=>{choose(scale);render();});
      grid.append(b);
    }
    const custom=document.createElement('form');custom.style.cssText='display:flex;gap:6px;margin-top:10px';
    const input=document.createElement('input');input.type='number';input.min='1';input.max=String(MAX_FIELD_SCALE);input.step='any';input.placeholder='カスタム（1〜1000倍）';input.style.cssText='flex:1;padding:7px;border-radius:9px;border:1px solid #c9d3cd;background:#fff;color:#1d2a24';
    const go=document.createElement('button');go.type='submit';go.textContent='適用';go.style.cssText='padding:7px 12px;border-radius:9px;border:0;background:#2f4a3e;color:#fff';
    custom.append(input,go);
    custom.addEventListener('submit',e=>{e.preventDefault();const v=Number(input.value);if(v>0){choose(clampScale(v));render();}});
    const close=document.createElement('button');close.type='button';close.textContent='閉じる';close.style.cssText='margin-top:12px;width:100%;padding:8px;border-radius:9px;border:0;background:#e6ebe8';
    close.addEventListener('click',()=>dialog.close());
    dialog.append(title,note,grid,custom);
    if(planet){
      const toggle=document.createElement('button');
      toggle.type='button';toggle.id='planet-mode-toggle';
      toggle.textContent=planet.active()?'平面モードに戻る':'惑星モードを開く';
      toggle.style.cssText='margin-top:12px;width:100%;padding:8px;border-radius:9px;border:0;background:#2f4a3e;color:#fff';
      toggle.addEventListener('click',async()=>{
        toggle.disabled=true;
        try{if(await planet.toggle())dialog.close();}
        finally{toggle.disabled=false;}
      });
      if(planet.active()){note.hidden=grid.hidden=custom.hidden=true;title.textContent='惑星モード';}
      dialog.append(toggle);
    }
    // 収容上限（P13-04）：外の地域の住める数。統計的な個体群なので、数を増やしても計算量はほぼ変わらない。
    const cap=density?.capacity();
    if(density&&cap!==undefined){
      const now=density.get(), base=cap/now;
      const head=document.createElement('h2');head.textContent='外の生き物の収容上限';head.style.cssText='margin:14px 0 4px;font-size:15px';
      const info=document.createElement('p');info.style.cssText='margin:0 0 8px;font-size:12px;color:#55625b';
      info.textContent=`現在：上限 約${cap.toLocaleString()}体（密度${now}倍）、外の生き物 ${Math.round(density.outer()??0).toLocaleString()}体。実際の数は食料・捕食・環境で増減します。`;
      const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:6px';
      for(const target of POPULATION_TARGETS){
        const want=target/base, ok=want>=DENSITY_MIN&&want<=DENSITY_MAX;
        const b=document.createElement('button');b.type='button';b.disabled=!ok;
        b.textContent=`${target>=10000?target/10000+'万':target.toLocaleString()}体`+(ok?'':want>DENSITY_MAX?'（広さ不足）':'（広すぎ）');
        b.style.cssText=`padding:8px 4px;border-radius:9px;border:1px solid #c9d3cd;background:#f4f6f5;color:#1d2a24;font-size:12px;opacity:${ok?1:.45}`;
        b.addEventListener('click',()=>{density.set(Math.round(want*1000)/1000);render();});
        row.append(b);
      }
      dialog.append(head,info,row);
    }
    if(leave){
      const back=document.createElement('button');back.type='button';back.textContent='通常モードに戻る';
      back.style.cssText='margin-top:12px;width:100%;padding:8px;border-radius:9px;border:1px solid #c9d3cd;background:#fff;color:#1d2a24';
      back.addEventListener('click',()=>{if(window.confirm('通常モードに戻りますか？（マスターモードの世界は残ります）'))leave();});
      dialog.append(back);
    }
    dialog.append(close);
  }
  button.addEventListener('click',()=>{render();dialog.showModal();});
  document.body.append(button,dialog);
  return {button,dialog};
}

/** 速度の切り替え（P13-05）。目標の倍率と、実際に出ている倍率を並べて表示する。 */
export function speedControl(choose:(speed:number)=>void){
  const box=document.createElement('div');box.id='master-speed';
  Object.assign(box.style,{position:'fixed',left:'max(12px, env(safe-area-inset-left))',top:'calc(max(12px, env(safe-area-inset-top)) + 84px)',zIndex:'30',
    display:'flex',alignItems:'center',gap:'6px',padding:'4px 8px',borderRadius:'999px',background:'rgba(20,30,26,.72)',color:'#fff',font:'600 11px/1.3 system-ui'});
  const select=document.createElement('select');select.setAttribute('aria-label','シミュレーションの速度');
  Object.assign(select.style,{background:'transparent',color:'#fff',border:'0',font:'inherit',padding:'2px 0'});
  SPEEDS.forEach((speed,i)=>{const o=new Option(speedLabel(speed),String(i));o.style.color='#000';if(speed===1)o.selected=true;select.add(o);});
  const actual=document.createElement('span');actual.style.opacity='.8';
  select.addEventListener('change',()=>choose(SPEEDS[Number(select.value)]));
  box.append(select,actual);document.body.append(box);
  return {update(real:number){actual.textContent=`実測 ${real>=100?Math.round(real).toLocaleString():real.toFixed(1)}倍`;},
    /** 画面の選択を外から変える（負荷が高いときの自動の減速）。 */
    set(speed:number){const i=SPEEDS.indexOf(speed as typeof SPEEDS[number]);if(i>=0)select.value=String(i);}};
}
