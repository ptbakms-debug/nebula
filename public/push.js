/* Notifikasi di HP (Web Push): menu pengaturan dan pendaftaran perangkat. */
(function(root){
'use strict';
const FLAG='nebula-push-uid', API='/.netlify/functions/push';
let A=null, key='', busy=false, view={};
const $=id=>document.getElementById(id);

const ios=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>navigator.standalone===true||!!(root.matchMedia&&matchMedia('(display-mode: standalone)').matches);
const supported=()=>'serviceWorker' in navigator&&'PushManager' in root&&'Notification' in root;
const flag={ get(){ try{ return localStorage.getItem(FLAG)||''; }catch(e){ return ''; } },
  set(v){ try{ v?localStorage.setItem(FLAG,v):localStorage.removeItem(FLAG); }catch(e){} } };
const within=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error('lama')),ms))]);

const b64u=buf=>btoa(String.fromCharCode.apply(null,new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4)),c=>c.charCodeAt(0));

const register=()=>navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready);
async function currentSub(){
  if(!supported()) return null;
  const r=await navigator.serviceWorker.getRegistration();
  return r?r.pushManager.getSubscription():null;
}
async function fetchKey(){
  if(key) return key;
  const r=await fetch(API,{cache:'no-store'});
  if(!r.ok) throw new Error('server');
  const j=await r.json();
  if(!j||!j.key) throw new Error('server');
  return key=j.key;
}
/* Daftarkan perangkat ini ke akun yang sedang masuk. */
async function subscribe(){
  const reg=await within(register(),10000), k=await fetchKey();
  let sub=await reg.pushManager.getSubscription();
  // Kunci server diganti: pendaftaran lama tidak bisa dipakai lagi.
  if(sub&&sub.options&&sub.options.applicationServerKey&&b64u(sub.options.applicationServerKey)!==k){ await sub.unsubscribe(); sub=null; }
  if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(k)});
  const j=sub.toJSON();
  const r=await A.sb().rpc('push_register',{p_endpoint:sub.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth});
  if(r.error) throw r.error;
  flag.set(A.uid());
  return sub;
}

const TIMES=(()=>{ const a=[]; for(let m=0;m<1440;m+=15) a.push(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')); return a; })();
const select=(id,label,val)=>'<label for="'+id+'">'+label+'</label><select id="'+id+'"><option value="">Mati</option>'+
  TIMES.map(t=>'<option value="'+t+'"'+(t===val?' selected':'')+'>'+t.replace(':','.')+'</option>').join('')+'</select>';
const msg=(t,ok)=>{ const m=$('push-msg'); if(m){ m.textContent=t||''; m.classList.toggle('ok',!!ok); } };
const body=h=>{ $('push-body').innerHTML=h; };
const tz=()=>{ try{ return Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Jakarta'; }catch(e){ return 'Asia/Jakarta'; } };

function form(){
  const on=view.on;
  body('<p>'+(on?'<strong>Aktif di perangkat ini.</strong>':'Belum aktif di perangkat ini.')+(view.devices?' Perangkat terdaftar di akunmu: '+view.devices+'.':'')+'</p>'+
    select('push-morning','Pagi: tugas jatuh tempo atau terlambat',view.morning)+
    select('push-evening','Malam: ajakan curhat (hanya bila hari itu belum bercerita)',view.evening)+
    '<p class="authhint">Zona waktu: '+A.esc(tz())+'. Bisa meleset sampai sekitar 15 menit. Jam berlaku untuk semua perangkatmu.</p>'+
    '<div class="authrow"><button type="button" class="pri" id="push-save">'+(on?'Simpan jam':'Aktifkan di perangkat ini')+'</button></div>'+
    (on?'<div class="authrow"><button type="button" id="push-test">Kirim notifikasi tes</button><button type="button" id="push-off">Matikan di perangkat ini</button></div>':''));
}

async function load(){
  const sb=A.sb(), sub=await currentSub();
  const p=await sb.from('push_prefs').select('tz,morning_at,evening_at').eq('user_id',A.uid()).maybeSingle();
  if(p.error) throw new Error('setup');
  const s=await sb.from('push_subs').select('endpoint').eq('user_id',A.uid());
  if(s.error) throw new Error('setup');
  const cut=v=>v?String(v).slice(0,5):'';
  view={ morning:p.data?cut(p.data.morning_at):'07:00', evening:p.data?cut(p.data.evening_at):'21:00',
    devices:(s.data||[]).length, on:!!sub&&(s.data||[]).some(x=>x.endpoint===sub.endpoint)&&Notification.permission==='granted' };
}

async function open(){
  msg(''); $('pushmodal').hidden=false;
  if(!A.uid()){ body('<p>Masuk ke akunmu dulu, lalu buka menu ini lagi.</p>'); return; }
  if(ios()&&!standalone()){
    body('<p>Di iPhone atau iPad, notifikasi hanya bisa dipasang dari ikon di Layar Utama (iOS 16.4 ke atas):</p>'+
      '<ol><li>Buka situs ini di Safari.</li><li>Ketuk tombol Bagikan, lalu <strong>Tambah ke Layar Utama</strong>.</li><li>Buka NEBULA dari ikon barunya dan masuk.</li><li>Buka lagi menu <strong>Data</strong>, lalu <strong>Notifikasi di HP</strong>.</li></ol>'); return;
  }
  if(!supported()){ body('<p>Browser ini tidak mendukung notifikasi. Coba Chrome di Android, atau pasang ke Layar Utama di iPhone.</p>'); return; }
  if(Notification.permission==='denied'){ body('<p>Notifikasi untuk situs ini diblokir. Izinkan lewat pengaturan HP atau pengaturan situs di browser, lalu muat ulang halaman.</p>'); return; }
  body('<p>Memuat...</p>');
  try{ await fetchKey(); }catch(e){ body('<p>Server notifikasi belum disiapkan. Ikuti bagian <strong>Notifikasi di HP</strong> di README.</p>'); return; }
  try{ await load(); form(); }catch(e){ body('<p>Belum bisa memuat pengaturan. Pastikan <code>supabase/push.sql</code> sudah dijalankan dan kamu sedang online.</p>'); }
}
const close=()=>{ $('pushmodal').hidden=true; msg(''); };

async function save(){
  const morning=$('push-morning').value, evening=$('push-evening').value;
  // Izin harus diminta langsung dari ketukan pengguna (wajib di iPhone), sebelum menunggu apa pun.
  const perm=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(perm!=='granted'){ msg('Izin notifikasi belum diberikan.'); return; }
  await subscribe();
  const r=await A.sb().rpc('push_set_prefs',{p_tz:tz(),p_morning:morning,p_evening:evening});
  if(r.error) throw r.error;
  await load(); form();
  msg(morning||evening?'Tersimpan. Coba tombol tes, lalu kunci layar HP.':'Tersimpan. Kedua pengingat sedang mati.',true);
}
async function test(){
  const sub=await currentSub();
  if(!sub){ msg('Perangkat ini belum terdaftar.'); return; }
  const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+A.token()},body:JSON.stringify({endpoint:sub.endpoint})});
  if(r.ok) msg('Tes dikirim. Seharusnya muncul dalam beberapa detik.',true);
  else msg(r.status===404?'Perangkat belum terdaftar. Tekan Simpan jam dulu.':'Tes gagal terkirim (kode '+r.status+'). Periksa kunci di Netlify.');
}
async function removeDevice(){
  flag.set('');
  const sub=await currentSub();
  if(!sub) return;
  try{ if(A.uid()) await within(Promise.resolve(A.sb().from('push_subs').delete().eq('endpoint',sub.endpoint)),4000); }catch(e){}
  await sub.unsubscribe();
}
/* Dipanggil sebelum keluar: perangkat ini tidak boleh terus menerima pengingat akun tersebut. */
async function forget(){ try{ await within(removeDevice(),6000); }catch(e){} }

/* Saat aplikasi dibuka: segarkan pendaftaran yang mungkin diganti browser atau dihapus server. */
async function refresh(){
  try{
    if(!A.uid()||flag.get()!==A.uid()||!supported()||Notification.permission!=='granted') return;
    await subscribe();
  }catch(e){}
}

function init(api){
  A=api;
  document.addEventListener('click',async e=>{
    const t=e.target, id=t&&t.id; if(!id) return;
    if(id==='set-push'){ A.closeMenu(); open(); return; }
    if(id==='push-close'||id==='pushmodal'){ close(); return; }
    if(id!=='push-save'&&id!=='push-test'&&id!=='push-off') return;
    if(busy) return; busy=true; t.disabled=true; msg('');
    try{
      if(id==='push-save') await save();
      else if(id==='push-test') await test();
      else{ await removeDevice(); await load(); form(); msg('Dimatikan di perangkat ini.',true); }
    }catch(err){ msg('Gagal. Periksa koneksi, lalu coba lagi.'); }
    busy=false; t.disabled=false;
  });
  if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message',e=>{
    const d=e.data;
    if(d&&d.nebula==='open'&&/^#[a-z]+$/.test(d.hash||'')) location.hash=d.hash;
  });
}

root.NebulaPush={init:init,refresh:refresh,forget:forget};
})(window);
