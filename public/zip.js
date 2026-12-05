/* ZIP tanpa kompresi, cukup untuk cadangan (foto dan suara sudah terkompresi). Tanpa pustaka luar. */
(function(root){
'use strict';
const T=new Uint32Array(256);
for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; T[n]=c>>>0; }
function crc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=T[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
const te=new TextEncoder(), td=new TextDecoder();
function head(len){ const u=new Uint8Array(len); return {u:u,v:new DataView(u.buffer)}; }

/* files: [{name, data: string|Uint8Array|Blob}] -> Blob */
async function make(files){
  const parts=[], dir=[]; let off=0;
  const d=new Date(), time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1), date=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  for(const f of files){
    const name=te.encode(f.name);
    const bytes=typeof f.data==='string'?te.encode(f.data):f.data instanceof Uint8Array?f.data:new Uint8Array(await f.data.arrayBuffer());
    const crc=crc32(bytes), n=bytes.length;
    if(off+n>0xFFFF0000||dir.length>=65000) throw new Error('cadangan-terlalu-besar');
    const l=head(30);
    l.v.setUint32(0,0x04034b50,true); l.v.setUint16(4,20,true); l.v.setUint16(6,0x0800,true); l.v.setUint16(10,time,true); l.v.setUint16(12,date,true);
    l.v.setUint32(14,crc,true); l.v.setUint32(18,n,true); l.v.setUint32(22,n,true); l.v.setUint16(26,name.length,true);
    parts.push(l.u,name,typeof f.data==='string'||f.data instanceof Uint8Array?bytes:f.data);
    const c=head(46);
    c.v.setUint32(0,0x02014b50,true); c.v.setUint16(4,20,true); c.v.setUint16(6,20,true); c.v.setUint16(8,0x0800,true); c.v.setUint16(12,time,true); c.v.setUint16(14,date,true);
    c.v.setUint32(16,crc,true); c.v.setUint32(20,n,true); c.v.setUint32(24,n,true); c.v.setUint16(28,name.length,true); c.v.setUint32(42,off,true);
    dir.push(c.u,name);
    off+=30+name.length+n;
  }
  const size=dir.reduce((s,x)=>s+x.length,0), e=head(22);
  e.v.setUint32(0,0x06054b50,true); e.v.setUint16(8,dir.length/2,true); e.v.setUint16(10,dir.length/2,true); e.v.setUint32(12,size,true); e.v.setUint32(16,off,true);
  return new Blob(parts.concat(dir,[e.u]),{type:'application/zip'});
}

/* Baca ZIP buatan make() (metode simpan saja). Mengembalikan Map nama -> Blob. */
async function read(blob){
  const tailAt=Math.max(0,blob.size-66000), tail=new Uint8Array(await blob.slice(tailAt).arrayBuffer());
  let p=tail.length-22; const tv=new DataView(tail.buffer);
  while(p>=0&&tv.getUint32(p,true)!==0x06054b50) p--;
  if(p<0) throw new Error('bukan-zip');
  const count=tv.getUint16(p+10,true), size=tv.getUint32(p+12,true), start=tv.getUint32(p+16,true);
  const dir=new Uint8Array(await blob.slice(start,start+size).arrayBuffer()), dv=new DataView(dir.buffer), out=new Map();
  let q=0;
  for(let i=0;i<count;i++){
    if(dv.getUint32(q,true)!==0x02014b50) throw new Error('zip-rusak');
    const method=dv.getUint16(q+10,true), crc=dv.getUint32(q+16,true), n=dv.getUint32(q+20,true), nl=dv.getUint16(q+28,true), xl=dv.getUint16(q+30,true), cl=dv.getUint16(q+32,true), lo=dv.getUint32(q+42,true);
    const name=td.decode(dir.subarray(q+46,q+46+nl));
    if(method!==0) throw new Error('zip-terkompresi');
    const lh=new DataView(await blob.slice(lo,lo+30).arrayBuffer()), at=lo+30+lh.getUint16(26,true)+lh.getUint16(28,true);
    const body=blob.slice(at,at+n);
    if(crc32(new Uint8Array(await body.arrayBuffer()))!==crc) throw new Error('zip-rusak');
    out.set(name,body);
    q+=46+nl+xl+cl;
  }
  return out;
}
root.NebulaZip={make,read,crc32};
})(typeof window!=='undefined'?window:globalThis);
