// 圧縮なし（STORE）の ZIP を作る。外部ライブラリを使わず、書き出したファイルを1つにまとめるためだけに使う。
const table=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
export function crc32(data:Uint8Array){let c=0xffffffff;for(let i=0;i<data.length;i++)c=table[(c^data[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}

/** ファイル名→内容（文字列）の一覧から ZIP のバイト列を作る。 */
export function makeZip(files:Map<string,string>,date=new Date()):Uint8Array{
  const enc=new TextEncoder(), parts:Uint8Array[]=[], central:Uint8Array[]=[];
  const time=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1), day=((date.getFullYear()-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
  let offset=0;
  for(const [name,text] of files){
    const nameBytes=enc.encode(name), data=enc.encode(text), crc=crc32(data);
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x0800,true);local.setUint16(8,0,true);
    local.setUint16(10,time,true);local.setUint16(12,day,true);local.setUint32(14,crc,true);local.setUint32(18,data.length,true);local.setUint32(22,data.length,true);
    local.setUint16(26,nameBytes.length,true);local.setUint16(28,0,true);
    parts.push(new Uint8Array(local.buffer),nameBytes,data);
    const head=new DataView(new ArrayBuffer(46));
    head.setUint32(0,0x02014b50,true);head.setUint16(4,20,true);head.setUint16(6,20,true);head.setUint16(8,0x0800,true);head.setUint16(10,0,true);
    head.setUint16(12,time,true);head.setUint16(14,day,true);head.setUint32(16,crc,true);head.setUint32(20,data.length,true);head.setUint32(24,data.length,true);
    head.setUint16(28,nameBytes.length,true);head.setUint32(42,offset,true);
    central.push(new Uint8Array(head.buffer),nameBytes);
    offset+=30+nameBytes.length+data.length;
  }
  const size=central.reduce((a,b)=>a+b.length,0);
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.size,true);end.setUint16(10,files.size,true);end.setUint32(12,size,true);end.setUint32(16,offset,true);
  const all=[...parts,...central,new Uint8Array(end.buffer)], out=new Uint8Array(all.reduce((a,b)=>a+b.length,0));
  let at=0;for(const p of all){out.set(p,at);at+=p.length;}
  return out;
}
