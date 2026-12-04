// マスターモードの管理パネル（P13）。今はフィールドの広さの設定だけ。管理画面（P13-07）でここに項目を足す。
import { FIELD_SCALES, MAX_FIELD_SCALE, clampScale, performanceScale } from './field';

export function masterPanel(current:()=>number,choose:(scale:number)=>void){
  const button=document.createElement('button');
  button.type='button';button.id='master-button';button.textContent='MASTER';button.setAttribute('aria-label','マスターモードの設定');
  Object.assign(button.style,{position:'fixed',left:'max(12px, env(safe-area-inset-left))',top:'calc(max(12px, env(safe-area-inset-top)) + 48px)',right:'auto',bottom:'auto',width:'auto',height:'auto',margin:'0',zIndex:'30',
    padding:'7px 12px',borderRadius:'999px',border:'0',background:'rgba(120,40,40,.85)',color:'#fff',font:'600 12px/1.2 system-ui',letterSpacing:'.08em'});
  const dialog=document.createElement('dialog');dialog.id='master-panel';
  Object.assign(dialog.style,{maxWidth:'min(92vw, 420px)',border:'0',borderRadius:'14px',padding:'16px',font:'14px/1.5 system-ui',color:'#1d2a24',background:'#f7f9f8'});
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory??4, cores=navigator.hardwareConcurrency??4, best=performanceScale(memory,cores);
  function render(){
    dialog.replaceChildren();
    const title=document.createElement('h2');title.textContent='フィールドの広さ';title.style.cssText='margin:0 0 4px;font-size:17px';
    const note=document.createElement('p');note.style.cssText='margin:0 0 10px;font-size:12px;color:#55625b';
    note.textContent=`現在：${current()}倍（元の島の面積が1倍）。元の島・生物・建物はそのまま残り、外側に新しい地形が広がります。`;
    const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:6px';
    const options:[string,number][]=[...FIELD_SCALES.map(n=>[n===1?'現在':`${n}倍`,n] as [string,number]),[`性能最大（${best}倍）`,best]];
    for(const [label,scale] of options){
      const b=document.createElement('button');b.type='button';b.textContent=label;
      b.style.cssText=`padding:8px 4px;border-radius:9px;border:1px solid #c9d3cd;background:${scale===current()?'#7a2a2a':'#f4f6f5'};color:${scale===current()?'#fff':'#1d2a24'};font-size:12px`;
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
    dialog.append(title,note,grid,custom,close);
  }
  button.addEventListener('click',()=>{render();dialog.showModal();});
  document.body.append(button,dialog);
  return {button,dialog};
}
