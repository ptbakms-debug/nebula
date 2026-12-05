/* Penyimpanan Curhat. Satu cerita = satu baris, supaya tetap ringan setelah bertahun-tahun.
   Lokal: IndexedDB (cerita, foto, rekaman suara). Bila masuk akun: disalin ke tabel journal_entries
   dan bucket privat curhat-media di Supabase. Perubahan terbaru (field upd) yang menang. */
(function(root){
'use strict';
const BUCKET='curhat-media', TABLE='journal_entries', MAX_ENTRY=400000;
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);

let sb=null, owner='', db=null, persistent=true, ready=null;
const mem={entries:new Map(),media:new Map(),trash:new Map()};
const cache=new Map();            // id -> {dirty, e}
const listeners=[];
let state={s:'local',msg:''}, running=null, again=false, timer=null;

const keyOf={entries:r=>r.k, media:r=>r.id, trash:r=>r.id};

function openDb(){
  return new Promise(res=>{
    try{
      const r=indexedDB.open('nebula-journal',1);
      r.onupgradeneeded=()=>{ const d=r.result; d.createObjectStore('entries',{keyPath:'k'}); d.createObjectStore('media',{keyPath:'id'}); d.createObjectStore('trash',{keyPath:'id'}); };
      r.onsuccess=()=>res(r.result); r.onerror=()=>res(null);
    }catch(e){ res(null); }
  });
}
/* Selesai hanya setelah transaksi benar-benar tersimpan. */
function run(store,mode,fn){
  return new Promise((res,rej)=>{
    const t=db.transaction(store,mode), q=fn(t.objectStore(store));
    t.oncomplete=()=>res(q?q.result:undefined);
    t.onerror=t.onabort=()=>rej(t.error||new Error('idb'));
  });
}
const put=(s,v)=>db?run(s,'readwrite',o=>o.put(v)):Promise.resolve(void mem[s].set(keyOf[s](v),v));
const del=(s,k)=>db?run(s,'readwrite',o=>o.delete(k)):Promise.resolve(void mem[s].delete(k));
const get=(s,k)=>db?run(s,'readonly',o=>o.get(k)):Promise.resolve(mem[s].get(k));
const all=s=>db?run(s,'readonly',o=>o.getAll()):Promise.resolve(Array.from(mem[s].values()));

const rec=(id,e,dirty)=>({k:owner+'|'+id,owner:owner,id:id,dirty:!!dirty,e:e});
const emit=()=>listeners.forEach(f=>{ try{ f(); }catch(e){} });
function setState(s,msg){ state={s:s,msg:msg||''}; emit(); }

async function loadCache(){
  const rows=await all('entries'); cache.clear();
  rows.forEach(r=>{ if(r.owner===owner) cache.set(r.id,{dirty:r.dirty,e:r.e}); });
}
function init(client){
  sb=client||null;
  if(!ready) ready=(async()=>{
    db=await openDb(); persistent=!!db;
    try{ if(root.navigator&&navigator.storage&&navigator.storage.persist) navigator.storage.persist(); }catch(e){}
    await loadCache(); emit();
  })();
  return ready;
}

/* Cerita yang dibuat sebelum masuk ikut menjadi milik akun yang masuk. */
async function setOwner(uid){
  await ready;
  uid=uid||'';
  if(uid){
    const rows=await all('entries');
    for(const r of rows) if(r.owner===''){
      await put('entries',{k:uid+'|'+r.id,owner:uid,id:r.id,dirty:true,e:r.e}); await del('entries',r.k);
    }
    for(const m of await all('media')) if(m.owner==='') await put('media',Object.assign({},m,{owner:uid,up:false}));
    for(const x of await all('trash')) if(x.owner==='') await del('trash',x.id);
  }
  owner=uid; await loadCache();
  setState('local','');
  if(uid) sync();
}

const list=()=>Array.from(cache.values()).map(x=>x.e).filter(e=>!e.deleted)
  .sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.at||0)-(a.at||0));
const one=id=>{ const x=cache.get(id); return x&&!x.e.deleted?x.e:null; };

function schedule(ms){ if(!sb||!owner) return; clearTimeout(timer); timer=setTimeout(()=>{ sync(); },ms||900); }

async function save(entry){
  await ready;
  const prev=cache.get(entry.id);
  const e=JSON.parse(JSON.stringify(entry));
  e.upd=Math.max(Date.now(),(prev&&prev.e.upd||0)+1);
  if(JSON.stringify(e).length>MAX_ENTRY) throw new Error('terlalu-panjang');
  await put('entries',rec(e.id,e,true));
  cache.set(e.id,{dirty:true,e:e}); emit(); schedule();
  return e;
}
async function remove(id){
  const x=cache.get(id); if(!x) return;
  for(const m of (x.e.media||[])) await dropMedia(m.id);
  const t={id:id,deleted:true,date:x.e.date,at:x.e.at,upd:Math.max(Date.now(),(x.e.upd||0)+1)};
  await put('entries',rec(id,t,true)); cache.set(id,{dirty:true,e:t}); emit(); schedule();
}

async function putMedia(blob){
  await ready;
  const id=newId();
  await put('media',{id:id,owner:owner,blob:blob,up:false});
  return id;
}
async function dropMedia(id){
  const m=await get('media',id);
  await del('media',id);
  if(owner&&(!m||m.owner===owner)) await put('trash',{id:id,owner:owner});
}
async function getMedia(id,mime){
  await ready;
  const m=await get('media',id);
  if(m&&m.blob) return m.blob;
  if(!sb||!owner) return null;
  try{
    const r=await sb.storage.from(BUCKET).download(owner+'/'+id);
    if(r.error||!r.data) return null;
    const blob=mime?new Blob([r.data],{type:mime}):r.data;
    await put('media',{id:id,owner:owner,blob:blob,up:true});
    return blob;
  }catch(e){ return null; }
}

function errText(e){
  const m=String(e&&(e.message||e.code)||e||'');
  if(/journal_entries|schema cache|42P01|PGRST205|bucket not found|row-level security/i.test(m)) return 'setup';
  return m||'gagal';
}

async function doSync(){
  const me=owner;
  let mediaErr='';
  // 1) Foto dan rekaman yang belum terunggah. Gagal di sini tidak menahan teks cerita.
  for(const m of await all('media')){
    if(m.owner!==me||m.up) continue;
    const r=await sb.storage.from(BUCKET).upload(me+'/'+m.id,m.blob,{upsert:true,contentType:m.blob.type||'application/octet-stream'});
    if(r.error){ mediaErr=errText(r.error); continue; }
    await put('media',Object.assign({},m,{up:true}));
  }
  // 2) Kirim cerita yang berubah. Server menolak diam-diam bila versinya lebih lama.
  const dirty=Array.from(cache.entries()).filter(x=>x[1].dirty).map(x=>x[1].e);
  for(let i=0;i<dirty.length;i+=20){
    if(me!==owner) return;
    const part=dirty.slice(i,i+20);
    const r=await sb.from(TABLE).upsert(part.map(e=>({user_id:me,id:e.id,data:e,upd:e.upd,deleted:!!e.deleted})),{onConflict:'user_id,id'});
    if(r.error) throw r.error;
    for(const e of part){
      const c=cache.get(e.id);
      if(c&&c.e.upd===e.upd){ c.dirty=false; await put('entries',rec(e.id,e,false)); }
    }
  }
  // 3) Ambil yang lebih baru dari server (dibaca per 1000 baris).
  const need=[];
  for(let from=0;;from+=1000){
    const r=await sb.from(TABLE).select('id,upd').eq('user_id',me).order('id').range(from,from+999);
    if(r.error) throw r.error;
    (r.data||[]).forEach(row=>{ const c=cache.get(row.id); if(!c||Number(row.upd)>(c.e.upd||0)) need.push(row.id); });
    if(!r.data||r.data.length<1000) break;
  }
  for(let i=0;i<need.length;i+=50){
    const r=await sb.from(TABLE).select('id,data').eq('user_id',me).in('id',need.slice(i,i+50));
    if(r.error) throw r.error;
    for(const row of (r.data||[])){
      if(me!==owner) return;
      const c=cache.get(row.id), e=row.data;
      if(!e||e.id!==row.id||(c&&(c.e.upd||0)>=(e.upd||0))) continue;
      await put('entries',rec(e.id,e,false)); cache.set(e.id,{dirty:false,e:e});
    }
  }
  // 4) Hapus file yang sudah dibuang.
  const gone=(await all('trash')).filter(x=>x.owner===me);
  if(gone.length){
    const r=await sb.storage.from(BUCKET).remove(gone.map(x=>me+'/'+x.id));
    if(!r.error) for(const x of gone) await del('trash',x.id);
  }
  if(mediaErr) throw new Error(mediaErr);
}
function sync(){
  if(!sb||!owner){ return Promise.resolve(); }
  if(running){ again=true; return running; }
  running=(async()=>{
    await ready;
    setState('sync','');
    try{ await doSync(); setState('ok',''); }
    catch(e){ setState('error',errText(e)); }
  })().then(()=>{ running=null; if(again){ again=false; return sync(); } });
  return running;
}
async function pending(){
  await ready;
  if(!owner) return 0;
  let n=0; cache.forEach(x=>{ if(x.dirty) n++; });
  n+=(await all('media')).filter(m=>m.owner===owner&&!m.up).length;
  return n;
}
/* Saat keluar: buang salinan yang sudah aman di akun. Yang belum terkirim tetap disimpan
   untuk akun itu dan tidak tampil bagi akun lain. */
async function signOut(uid){
  await ready; if(!uid) return;
  clearTimeout(timer);
  for(const r of await all('entries')) if(r.owner===uid&&!r.dirty) await del('entries',r.k);
  for(const m of await all('media')) if(m.owner===uid&&m.up) await del('media',m.id);
  owner=''; await loadCache(); setState('local','');
}
async function wipeCloud(){
  if(!sb||!owner) return;
  for(;;){
    const r=await sb.storage.from(BUCKET).list(owner,{limit:100});
    if(r.error){ if(errText(r.error)==='setup') return; throw r.error; }
    if(!r.data||!r.data.length) return;
    const d=await sb.storage.from(BUCKET).remove(r.data.map(f=>owner+'/'+f.name));
    if(d.error) throw d.error;
    if(!d.data||!d.data.length) throw new Error('hapus-file-gagal');
  }
}
async function wipeLocal(uid){
  await ready;
  for(const r of await all('entries')) if(r.owner===uid) await del('entries',r.k);
  for(const m of await all('media')) if(m.owner===uid) await del('media',m.id);
  for(const x of await all('trash')) if(x.owner===uid) await del('trash',x.id);
  if(owner===uid) owner='';
  await loadCache(); emit();
}
/* Pulihkan dari cadangan: menambah yang hilang, tidak menimpa versi yang lebih baru. */
async function restore(entries,blobs){
  await ready;
  let added=0, skipped=0;
  for(const src of entries){
    if(!src||typeof src.id!=='string'||!/^[a-z0-9]{6,40}$/.test(src.id)||src.deleted) continue;
    const c=cache.get(src.id);
    for(const m of (src.media||[])){
      const b=blobs.get(m.id);
      if(b&&!(await get('media',m.id))){ await put('media',{id:m.id,owner:owner,blob:b,up:false}); await del('trash',m.id); }
    }
    if(c&&!c.e.deleted&&(c.e.upd||0)>=(src.upd||0)){ skipped++; continue; }
    await save(src); added++;
  }
  emit(); schedule(100);
  return {added:added,skipped:skipped};
}

root.NebulaJournal={init,setOwner,list,get:one,save,remove,putMedia,dropMedia,getMedia,sync,pending,signOut,wipeCloud,wipeLocal,restore,newId,
  status:()=>state, persistent:()=>persistent, owner:()=>owner, onChange:f=>listeners.push(f)};
})(typeof window!=='undefined'?window:globalThis);
