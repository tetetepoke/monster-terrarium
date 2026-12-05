// マスターモードの「世界の保存と分岐」画面（P13-08）。
import { deleteWorld, listWorlds, loadWorld, replaceMaster, saveWorld, type Snapshot } from './save';
import { BRANCH_FIELDS, branchSnapshot, type BranchChanges } from './master-branch';
import { fields } from './world';
import { yearLength } from './environment';

const INK='#191919', MUTED='#666666';
const age=(snapshot:{settings:Snapshot['settings']},elapsed:number)=>{const y=elapsed/yearLength(snapshot.settings), d=y*16;return y>=1?`${y.toFixed(y<10?1:0)}年`:`${d.toFixed(1)}日`;};

export function masterWorlds(current:()=>Snapshot|undefined,flush:()=>Promise<void>,notice:(text:string)=>void,halt:()=>void,exportWorld?:()=>Promise<void>,startNew?:()=>Promise<void>){
  const button=document.createElement('button');
  button.type='button';button.id='master-worlds-button';button.textContent='世界';button.setAttribute('aria-label','世界の保存と分岐');
  Object.assign(button.style,{position:'fixed',left:'calc(max(12px, env(safe-area-inset-left)) + 148px)',top:'calc(max(12px, env(safe-area-inset-top)) + 48px)',right:'auto',bottom:'auto',width:'auto',height:'auto',margin:'0',zIndex:'30',
    padding:'7px 12px',borderRadius:'999px',border:'0',background:'rgba(20,30,26,.78)',color:'#fff',font:'600 12px/1.2 system-ui'});
  const dialog=document.createElement('dialog');dialog.id='master-worlds';
  Object.assign(dialog.style,{width:'min(94vw, 520px)',maxHeight:'90vh',overflowY:'auto',border:'0',borderRadius:'14px',padding:'14px',font:'13px/1.45 system-ui',color:INK,background:'#ffffff'});
  document.body.append(button,dialog);
  const btn=(text:string,primary=false)=>{const b=document.createElement('button');b.type='button';b.textContent=text;
    b.style.cssText=`padding:6px 10px;border-radius:8px;border:${primary?'0':'1px solid #c9d3cd'};background:${primary?'#2f4a3e':'#f4f6f5'};color:${primary?'#fff':INK};font-size:12px`;return b;};

  async function render(){
    dialog.replaceChildren();
    const title=document.createElement('h2');title.textContent='世界の保存と分岐';title.style.cssText='margin:0 0 6px;font-size:17px';title.tabIndex=-1;
    const note=document.createElement('p');note.style.cssText=`margin:0 0 10px;font-size:12px;color:${MUTED}`;
    note.textContent='今の世界を名前をつけて保存し、保存した世界から別の進化を始められます。保存した世界はそのまま残ります。';
    const form=document.createElement('form');form.style.cssText='display:flex;gap:6px';
    const input=document.createElement('input');input.placeholder='名前（例：生命誕生、100年後、文明誕生）';input.maxLength=60;
    input.style.cssText=`flex:1;padding:7px;border-radius:9px;border:1px solid #c9d3cd;background:#fff;color:${INK}`;
    const save=btn('今の世界を保存',true);save.type='submit';
    form.append(input,save);
    form.addEventListener('submit',async e=>{
      e.preventDefault();const snap=current();if(!snap)return;
      save.disabled=true;
      try{await flush();const id=await saveWorld(snap,input.value.trim());notice(`${id} として保存しました`);}catch{notice('世界を保存できませんでした');}
      await render();
    });
    const list=document.createElement('div');list.style.cssText='display:grid;gap:6px;margin-top:12px';
    const worlds=await listWorlds().catch(()=>[]);
    if(!worlds.length){const p=document.createElement('p');p.textContent='まだ保存した世界はありません。';p.style.color=MUTED;list.append(p);}
    for(const w of worlds){
      const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;padding:7px 9px;border-radius:9px;background:#f4f6f5';
      const text=document.createElement('div');text.style.cssText='flex:1;min-width:0';
      const snap=current();
      text.innerHTML='';const a=document.createElement('div');a.textContent=`${w.id}：${w.label}`;a.style.cssText='font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      const b=document.createElement('div');b.textContent=`経過 ${snap?age(snap,w.elapsed):'-'}・${new Date(w.created).toLocaleString('ja-JP')}`;b.style.cssText=`font-size:11px;color:${MUTED}`;
      text.append(a,b);
      const branch=btn('ここから分岐'), remove=btn('削除');
      branch.addEventListener('click',()=>void branchForm(w.id,w.label));
      remove.addEventListener('click',async()=>{
        if(!window.confirm(`${w.id}「${w.label}」を削除しますか？\n削除した世界は元に戻せません。`))return;
        await deleteWorld(w.id).catch(()=>notice('削除できませんでした'));await render();
      });
      row.append(text,branch,remove);list.append(row);
    }
    // Roblox用の書き出し（P13-09）：今の世界をエンジンに依存しない JSON（ZIP）で保存する。
    const out=document.createElement('div');out.style.cssText='margin-top:12px;display:flex;align-items:center;gap:8px';
    const exp=btn('Roblox用に書き出す（ZIP）');const expNote=document.createElement('span');expNote.style.cssText=`font-size:11px;color:${MUTED}`;
    expNote.textContent='地形チャンク・生物・遺伝・家系・建物・歴史';
    exp.addEventListener('click',async()=>{if(!exportWorld)return;exp.disabled=true;exp.textContent='書き出し中…';try{await exportWorld();}catch{notice('書き出せませんでした');}exp.disabled=false;exp.textContent='Roblox用に書き出す（ZIP）';});
    if(exportWorld){out.append(exp,expNote);}
    // 新しい世界をつくる：今の世界を保存してから、土地を選ぶ画面に戻る。
    const fresh=btn('新しい世界をつくる（土地を選ぶ）');fresh.style.cssText+=';margin-top:8px;width:100%';
    fresh.addEventListener('click',async()=>{
      if(!startNew||!window.confirm('今の世界を「新しい世界の前の自動保存」として保存し、土地を選ぶ画面に戻りますか？'))return;
      fresh.disabled=true;try{await startNew();}catch{notice('切り替えられませんでした');fresh.disabled=false;}
    });
    const close=btn('閉じる');close.style.cssText+=';margin-top:12px;width:100%';close.addEventListener('click',()=>dialog.close());
    dialog.append(title,note,form,list,out);
    if(startNew)dialog.append(fresh);
    dialog.append(close);
    title.focus();
  }
  /** 分岐の設定：環境の条件を変えて、保存した世界から新しい歴史を始める。 */
  async function branchForm(id:string,label:string){
    const source=await loadWorld(id);
    if(!source){notice('世界を読み込めませんでした');return;}
    dialog.replaceChildren();
    const title=document.createElement('h2');title.textContent=`${id}「${label}」から分岐`;title.style.cssText='margin:0 0 6px;font-size:16px';
    const note=document.createElement('p');note.style.cssText=`margin:0 0 8px;font-size:12px;color:${MUTED}`;
    note.textContent='環境の条件を変えて始められます（地形の形を決める項目は変えられません）。今の世界は「分岐前の自動保存」として保存してから切り替えます。';
    const changes:BranchChanges={};
    const grid=document.createElement('div');grid.style.cssText='display:grid;gap:6px';
    for(const key of BRANCH_FIELDS){
      const [, name, min, max, , unit]=fields.find(f=>f[0]===key)!;
      const row=document.createElement('div');row.style.cssText=`display:grid;grid-template-columns:110px 1fr 54px;align-items:center;gap:6px;font-size:12px;color:${INK}`;
      const value=document.createElement('span');value.textContent=`${source.settings[key]}${unit}`;value.style.textAlign='right';
      const range=document.createElement('input');range.type='range';range.min=String(min);range.max=String(max);range.value=String(source.settings[key]);range.setAttribute('aria-label',name);
      range.addEventListener('input',()=>{changes[key]=Number(range.value);value.textContent=`${range.value}${unit}`;});
      row.append(name,range,value);grid.append(row);
    }
    const go=btn('分岐して始める',true), back=btn('戻る');
    const actions=document.createElement('div');actions.style.cssText='display:flex;gap:6px;margin-top:12px';actions.append(go,back);
    back.addEventListener('click',()=>void render());
    go.addEventListener('click',async()=>{
      go.disabled=true;
      try{
        const now=current();
        if(now){await flush();await saveWorld(now,'分岐前の自動保存');}
        // 切り替えの前に自動保存を止める（古い世界の書き込みが新しい世界の読み込みを妨げないように）。
        halt();
        await replaceMaster(branchSnapshot(source,id,changes,Date.now()));
        notice('分岐した世界を始めます');
        window.setTimeout(()=>location.replace(location.href),600);
      }catch{notice('分岐できませんでした');go.disabled=false;}
    });
    dialog.append(title,note,grid,actions);
  }
  button.addEventListener('click',()=>{dialog.showModal();void render();});
  return {button,dialog};
}
