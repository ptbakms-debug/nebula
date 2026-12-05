/* Ruang Curhat: cerita, suara, foto, kenangan, dan teman ngobrol AI.
   Aplikasi utama memanggil NebulaCurhat.init(api), view(id), dan after(). */
(function(root){
'use strict';
let A=null, J=null;
const $=id=>document.getElementById(id);
const esc=s=>A.esc(s);

const MOODS=[null,['😢','Berat'],['😕','Kurang'],['😐','Biasa'],['🙂','Baik'],['🤩','Luar biasa']];
const PROMPTS=[
  'Apa hal kecil yang bikin kamu tersenyum hari ini?','Kalau hari ini punya judul, apa judulnya?','Apa yang paling menguras energimu hari ini?',
  'Siapa yang ingin kamu ucapkan terima kasih hari ini?','Apa yang kamu banggakan dari dirimu hari ini?','Hal apa yang masih mengganjal di kepala?',
  'Momen mana hari ini yang ingin kamu ingat 10 tahun lagi?','Apa yang ingin kamu katakan ke dirimu kemarin?','Apa yang kamu pelajari hari ini?',
  'Makanan atau jajanan apa yang paling berkesan akhir-akhir ini?','Apa yang sedang kamu tunggu-tunggu?','Kapan hari ini kamu merasa paling tenang?',
  'Apa yang membuatmu khawatir soal minggu depan?','Lagu apa yang cocok untuk suasana hatimu?','Apa satu hal yang ingin kamu lepaskan?',
  'Bagaimana kabar impian yang pernah kamu tulis?','Ceritakan obrolan yang paling nempel hari ini.','Apa yang ingin kamu coba besok?',
  'Tempat mana yang ingin kamu datangi lagi, dan kenapa?','Apa yang kamu butuhkan sekarang: istirahat, teman, atau rencana?','Hal apa yang ternyata tidak seburuk dugaanmu?'
];
const CRISIS=/bunuh\s*diri|(meng)?akhiri\s+hidup|(pengen|pingin|ingin|mau|pgn)\s+mati\b|(ga|gak|nggak|enggak|tidak|tak)\s+(mau|ingin|pengen)\s+(hidup|bangun lagi)|(menyakiti|melukai|nyakitin|ngelukain)\s+(diri|diriku)|self[\s-]?harm|suicid|kill myself/i;
const CRISIS_HTML='<div class="cu-help" role="note"><b>Kamu tidak harus menanggung ini sendirian.</b><p>Kalau sedang terpikir untuk menyakiti diri atau mengakhiri hidup, hubungi sekarang <a href="tel:119">119 lalu tekan 8</a> (Healing119, Kementerian Kesehatan) atau buka <a href="https://www.healing119.id" target="_blank" rel="noopener">healing119.id</a>. Dalam keadaan darurat, datangi IGD terdekat. Minta satu orang yang kamu percaya untuk menemanimu sekarang.</p></div>';

const AI_KEY='nebula-curhat-ai', OK_KEY='nebula-curhat-ai-ok', BK_KEY='nebula-curhat-backup';
const lsGet=k=>{ try{ return localStorage.getItem(k); }catch(e){ return null; } };
const lsSet=(k,v)=>{ try{ localStorage.setItem(k,v); }catch(e){} };
const lsDel=k=>{ try{ localStorage.removeItem(k); }catch(e){} };

function perms(){
  let p=null; try{ p=JSON.parse(lsGet(AI_KEY)||'null'); }catch(e){}
  return Object.assign({fin:true,prod:true,proj:true,past:false},p||{});
}
const aiOk=()=>lsGet(OK_KEY)==='1';

const blankDraft=()=>({title:'',text:'',mood:0,tags:'',openAt:'',media:[]});
const ui={draft:blankDraft(),owner:null,edit:null,q:'',year:'',fav:false,limit:12,calMonth:'',busy:'',rec:null,msg:'',msgErr:false,confirm:'',thinking:'',chatText:'',pendingAI:'',backupMsg:''};
const urls=new Map();

const draftKey=()=>'nebula-curhat-draft:'+(J.owner()||'');
function loadDraft(){
  if(ui.owner===J.owner()) return;
  const prevOwner=ui.owner; ui.owner=J.owner();
  let d=null; try{ d=JSON.parse(lsGet(draftKey())||'null'); }catch(e){}
  /* Draf yang ditulis sebelum masuk ikut ke akun. */
  if(!d&&prevOwner===''&&ui.owner){ try{ d=JSON.parse(lsGet('nebula-curhat-draft:')||'null'); }catch(e){} lsDel('nebula-curhat-draft:'); }
  ui.draft=Object.assign(blankDraft(),d||{}); ui.edit=null; urls.forEach(u=>URL.revokeObjectURL(u)); urls.clear();
}
const saveDraft=()=>{ if(!ui.edit) lsSet(draftKey(),JSON.stringify(ui.draft)); };
const form=()=>ui.edit||ui.draft;

const today=()=>A.todayStr();
const locked=e=>!!e.openAt&&e.openAt>today();
const fullDate=s=>{ const d=A.parseYmd(s); return A.dayFull(s)+' '+d.getFullYear(); };
const excerpt=(t,n)=>{ t=String(t||'').replace(/\s+/g,' ').trim(); return t.length>n?t.slice(0,n-1)+'…':t; };
const titleOf=e=>e.title||excerpt(e.text,48)||(e.chat&&e.chat.length?'Obrolan':(e.media&&e.media.some(m=>m.kind==='audio')?'Rekaman suara':'Cerita'));
const parseTags=s=>Array.from(new Set(String(s||'').split(/[,#]/).map(x=>x.trim().toLowerCase()).filter(Boolean))).slice(0,8).map(x=>x.slice(0,24));

const isEmpty=e=>e.kind==='chat'&&!(e.chat||[]).length&&!e.text&&!e.mood&&!(e.media||[]).length;
const stories=()=>J.list().filter(e=>!isEmpty(e));
function streak(list){
  const days=new Set(list.map(e=>e.date)); let d=A.parseYmd(today()), n=0;
  if(!days.has(A.ymd(d))) d=A.addDays(d,-1);
  while(days.has(A.ymd(d))){ n++; d=A.addDays(d,-1); }
  return n;
}
function greeting(){
  const h=new Date().getHours();
  return h<4?'Masih terjaga? 🌙':h<11?'Selamat pagi ☀️':h<15?'Selamat siang 🌤️':h<18?'Selamat sore 🌇':'Selamat malam 🌙';
}
const promptToday=()=>{ const d=A.parseYmd(today()); return PROMPTS[Math.floor(d.getTime()/86400000)%PROMPTS.length]; };

/* ---------- potongan tampilan ---------- */
function syncLine(){
  const s=J.status();
  if(!J.persistent()) return '<p class="cu-sync warn">⚠️ Browser ini tidak bisa menyimpan data. Cerita akan hilang saat tab ditutup. Jangan pakai mode privat.</p>';
  if(!A.signedIn()) return '<p class="cu-sync warn">⚠️ Cerita hanya tersimpan di browser ini. Bisa hilang bila data browser dihapus. <button type="button" class="cu-linkbtn" data-cu="login">Masuk agar tersimpan di akun</button></p>';
  if(s.s==='error') return '<p class="cu-sync warn">⚠️ '+(s.msg==='setup'?'Database belum disiapkan. Jalankan supabase/schema.sql yang baru di Supabase.':'Belum tersinkron ke akun ('+esc(String(s.msg).slice(0,80))+'). Cerita aman di browser ini.')+' <button type="button" class="cu-linkbtn" data-cu="sync">Coba lagi</button></p>';
  return '<p class="cu-sync">'+(s.s==='sync'?'⏳ Menyinkronkan…':s.s==='ok'?'✅ Tersimpan di akunmu.':'Tersimpan di browser ini.')+'</p>';
}
function moodPicker(val){
  return '<div class="cu-moods" role="group" aria-label="Suasana hati">'+[1,2,3,4,5].map(n=>'<button type="button" class="cu-mood m'+n+'" data-cu="mood" data-v="'+n+'" aria-pressed="'+(val===n)+'"><span aria-hidden="true">'+MOODS[n][0]+'</span><small>'+MOODS[n][1]+'</small></button>').join('')+'</div>';
}
function mediaStrip(list,removable){
  if(!list||!list.length) return '';
  return '<div class="cu-media">'+list.map(m=>{
    const rm=removable?'<button type="button" class="cu-x" data-cu="unmedia" data-id="'+esc(m.id)+'" aria-label="Hapus lampiran">✕</button>':'';
    return m.kind==='photo'
      ?'<figure class="cu-photo"><img data-media="'+esc(m.id)+'" data-mime="'+esc(m.mime)+'" alt="Foto kenangan">'+rm+'</figure>'
      :'<div class="cu-audio"><span aria-hidden="true">🎙️</span><audio controls preload="metadata" data-media="'+esc(m.id)+'" data-mime="'+esc(m.mime)+'"></audio><small>'+fmtDur(m.dur)+'</small>'+rm+'</div>';
  }).join('')+'</div>';
}
const fmtDur=s=>{ s=Math.round(s||0); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };

function composer(){
  const f=form(), ed=!!ui.edit, r=ui.rec;
  const max=A.ymd(A.addDays(A.parseYmd(today()),3653));
  return '<section class="cu-card cu-compose" id="cu-compose">'+
    '<h2>'+(ed?'✏️ Ubah cerita':'📖 Cerita hari ini')+'</h2>'+
    moodPicker(f.mood)+
    '<label class="sr" for="cu-title">Judul</label><input id="cu-title" class="cu-title" type="text" maxlength="100" placeholder="Judul (boleh kosong)" value="'+esc(f.title)+'">'+
    '<label class="sr" for="cu-text">Ceritamu</label><textarea id="cu-text" class="cu-paper" maxlength="20000" placeholder="'+esc(promptToday())+'">'+esc(f.text)+'</textarea>'+
    (CRISIS.test(f.text)?CRISIS_HTML:'')+
    mediaStrip(f.media,true)+
    '<div class="cu-tools">'+
      (r?'<button type="button" class="cu-tool rec" data-cu="rec-stop">⏹ Berhenti <b id="cu-rec-time">'+fmtDur((Date.now()-r.t0)/1000)+'</b></button><button type="button" class="cu-tool" data-cu="rec-cancel">Buang</button>'
        :'<button type="button" class="cu-tool" data-cu="rec-start">🎙️ Rekam suara</button>')+
      '<label class="cu-tool" for="cu-photo">📷 Tambah foto</label><input id="cu-photo" type="file" accept="image/*" multiple class="sr">'+
    '</div>'+
    '<div class="cu-row"><div><label for="cu-tags">Label (pisahkan koma)</label><input id="cu-tags" type="text" maxlength="120" placeholder="kuliah, keluarga, jalan-jalan" value="'+esc(f.tags)+'"></div>'+
    '<div><label for="cu-open">💌 Kapsul waktu: kunci sampai</label><input id="cu-open" type="date" min="'+A.ymd(A.addDays(A.parseYmd(today()),1))+'" max="'+max+'" value="'+esc(f.openAt)+'"></div></div>'+
    '<div class="cu-actions">'+
      (ed?'<button type="button" class="btn ghost" data-cu="edit-cancel">Batal</button>':'')+
      '<button type="button" class="btn cu-save" data-cu="save"'+(r||ui.busy?' disabled':'')+'>'+(ed?'Simpan perubahan':'✨ Simpan cerita')+'</button>'+
      (ed?'':'<button type="button" class="btn ghost" data-cu="save-chat"'+(r||ui.busy?' disabled':'')+'>💬 Simpan lalu ngobrol</button>')+
    '</div>'+
    '<p class="msgline'+(ui.msgErr?' err':'')+'" role="status">'+esc(ui.busy||ui.msg)+'</p>'+
  '</section>';
}

function todayStrip(){
  const f=A.dayFacts(today()), projects=A.activeProjects();
  return '<section class="cu-strip" aria-label="Ringkasan hari ini">'+
    '<a href="#today"><span>✅ Tugas hari ini</span><b>'+f.done+' / '+f.total+'</b></a>'+
    '<a href="#keuangan"><span>💸 Keluar hari ini</span><b>'+esc(A.rp(f.spend))+'</b></a>'+
    '<a href="#keuangan"><span>🍡 Jajan bulan ini</span><b>'+esc(A.rp(A.jajanMonth()))+'</b></a>'+
    '<a href="#'+(projects.length?'p/'+encodeURIComponent(projects[0].id):'today')+'"><span>🚀 Project aktif</span><b>'+projects.length+'</b></a>'+
  '</section>';
}

function flashbacks(list){
  const t=A.parseYmd(today()), picks=[];
  const back=(y,m,d)=>{ const x=new Date(t.getFullYear()-y,t.getMonth()-m,t.getDate()-d); if((y||m)&&x.getDate()!==t.getDate()) return ''; return A.ymd(x); };
  const marks=[['Seminggu lalu',back(0,0,7)],['Sebulan lalu',back(0,1,0)],['6 bulan lalu',back(0,6,0)]];
  for(let y=1;y<=15;y++) marks.push([y+' tahun lalu',back(y,0,0)]);
  marks.forEach(m=>{ if(!m[1]) return; list.filter(e=>e.date===m[1]&&!locked(e)).slice(0,2).forEach(e=>picks.push([m[0],e])); });
  const opened=list.filter(e=>e.openAt&&e.openAt<=today()&&e.openAt>=A.ymd(A.addDays(t,-7))).map(e=>['💌 Kapsul waktu terbuka',e]);
  const all=opened.concat(picks).slice(0,6);
  if(!all.length) return '';
  return '<section class="cu-card cu-flash"><h2>🕰️ Kilas balik</h2><div class="cu-flashrow">'+all.map(p=>'<a class="cu-polaroid" href="#curhat/'+p[1].id+'"><small>'+esc(p[0])+'</small><span class="emo">'+(MOODS[p[1].mood]?MOODS[p[1].mood][0]:'📝')+'</span><b>'+esc(titleOf(p[1]))+'</b><i>'+esc(fullDate(p[1].date))+'</i></a>').join('')+'</div></section>';
}

function calendar(list){
  const key=ui.calMonth||today().slice(0,7), y=+key.slice(0,4), m=+key.slice(5,7)-1;
  const first=new Date(y,m,1), days=new Date(y,m+1,0).getDate(), lead=(first.getDay()+6)%7;
  const by={}; list.forEach(e=>{ if(e.date.slice(0,7)===key) (by[e.date]=by[e.date]||[]).push(e); });
  let cells=''; for(let i=0;i<lead;i++) cells+='<span></span>';
  for(let d=1;d<=days;d++){
    const s=key+'-'+String(d).padStart(2,'0'), es=by[s];
    if(es){ const e=es.find(x=>x.mood&&!locked(x))||es[0]; cells+='<a class="cu-day has m'+(locked(e)?0:e.mood||0)+'" href="#curhat/'+e.id+'" aria-label="'+esc(fullDate(s))+', '+es.length+' cerita"><small>'+d+'</small><span aria-hidden="true">'+(locked(e)?'💌':MOODS[e.mood]?MOODS[e.mood][0]:'📝')+'</span></a>'; }
    else cells+='<span class="cu-day'+(s===today()?' now':'')+'"><small>'+d+'</small></span>';
  }
  const label=new Date(y,m,1).toLocaleDateString('id-ID',{month:'long',year:'numeric'});
  return '<section class="cu-card"><div class="cu-head"><h2>🗓️ Kalender perasaan</h2><div class="month"><button type="button" class="icon-btn" data-cu="cal" data-v="-12" aria-label="Setahun sebelumnya">«</button><button type="button" class="icon-btn" data-cu="cal" data-v="-1" aria-label="Bulan sebelumnya">‹</button><strong>'+esc(label)+'</strong><button type="button" class="icon-btn" data-cu="cal" data-v="1" aria-label="Bulan berikutnya">›</button><button type="button" class="icon-btn" data-cu="cal" data-v="12" aria-label="Setahun berikutnya">»</button></div></div>'+
    '<div class="cu-cal">'+['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(x=>'<em>'+x+'</em>').join('')+cells+'</div></section>';
}

function card(e){
  if(locked(e)) return '<a class="cu-entry locked" href="#curhat/'+e.id+'"><span class="emo">💌</span><span class="body"><b>Kapsul waktu</b><small>Ditulis '+esc(fullDate(e.date))+' · terbuka '+esc(fullDate(e.openAt))+'</small></span></a>';
  const m=e.media||[], ph=m.filter(x=>x.kind==='photo').length, au=m.filter(x=>x.kind==='audio').length;
  return '<a class="cu-entry m'+(e.mood||0)+'" href="#curhat/'+e.id+'"><span class="emo">'+(MOODS[e.mood]?MOODS[e.mood][0]:'📝')+'</span><span class="body"><b>'+(e.fav?'⭐ ':'')+esc(titleOf(e))+'</b>'+
    (e.title&&e.text?'<span class="ex">'+esc(excerpt(e.text,120))+'</span>':'')+
    '<small>'+esc(fullDate(e.date))+(ph?' · 📷 '+ph:'')+(au?' · 🎙️ '+au:'')+(e.chat&&e.chat.length?' · 💬 '+e.chat.length:'')+(e.tags&&e.tags.length?' · '+esc(e.tags.map(t=>'#'+t).join(' ')):'')+'</small></span></a>';
}
function filtered(list){
  const q=ui.q.trim().toLowerCase();
  return list.filter(e=>{
    if(ui.year&&e.date.slice(0,4)!==ui.year) return false;
    if(ui.fav&&!e.fav) return false;
    if(!q) return true;
    if(locked(e)) return false;
    return [e.title,e.text,(e.tags||[]).join(' '),(e.chat||[]).map(c=>c.t).join(' ')].join(' ').toLowerCase().indexOf(q)>=0;
  });
}
function timelineBody(){
  const list=filtered(stories()), shown=list.slice(0,ui.limit);
  if(!shown.length) return '<p class="empty">'+(stories().length?'Tidak ada cerita yang cocok.':'Belum ada cerita. Halaman pertama menunggumu di atas. 🌱')+'</p>';
  let h='', last='';
  shown.forEach(e=>{
    const k=e.date.slice(0,7);
    if(k!==last){ last=k; h+='<h3 class="cu-month">'+esc(A.parseYmd(k+'-01').toLocaleDateString('id-ID',{month:'long',year:'numeric'}))+'</h3>'; }
    h+=card(e);
  });
  if(list.length>shown.length) h+='<button type="button" class="btn ghost" data-cu="more">Tampilkan lebih banyak ('+(list.length-shown.length)+')</button>';
  return h;
}
function timeline(list){
  const years=Array.from(new Set(list.map(e=>e.date.slice(0,4)))).sort().reverse();
  return '<section class="cu-card"><h2>📚 Rak kenangan</h2><div class="cu-filter">'+
    '<label class="sr" for="cu-q">Cari</label><input id="cu-q" type="search" placeholder="Cari kata, label, atau nama…" value="'+esc(ui.q)+'">'+
    '<label class="sr" for="cu-year">Tahun</label><select id="cu-year"><option value="">Semua tahun</option>'+years.map(y=>'<option'+(ui.year===y?' selected':'')+'>'+y+'</option>').join('')+'</select>'+
    '<button type="button" class="chip" data-cu="favonly" aria-pressed="'+ui.fav+'">⭐ Favorit</button></div>'+
    '<div id="cu-list">'+timelineBody()+'</div></section>';
}

function permBox(){
  const p=perms(), row=(k,t)=>'<label class="cu-check"><input type="checkbox" data-perm="'+k+'"'+(p[k]?' checked':'')+'><span>'+t+'</span></label>';
  return '<details class="cu-perm" data-key="cu-perm"'+(A.isOpen('cu-perm')?' open':'')+'><summary>🔐 Yang boleh dibaca AI saat ngobrol</summary>'+
    row('fin','Laporan keuangan (termasuk catatan transaksi terbaru)')+row('prod','Laporan produktivitas (tugas dan refleksi)')+row('proj','Project dan progresnya')+row('past','Cuplikan 5 cerita sebelumnya')+
    '<p class="small muted">Cerita yang sedang dibuka dan pesanmu selalu ikut terkirim. Foto dan suara tidak dikirim, jadi AI tidak bisa melihat atau mendengarnya.</p>'+
    '<details data-key="cu-sent"'+(A.isOpen('cu-sent')?' open':'')+'><summary>Lihat ringkasan yang dikirim</summary><pre>'+esc(report()||'(tidak ada)')+'</pre></details></details>';
}
function report(excludeId){
  const p=perms(); let r=A.report(p);
  if(p.past){
    const past=J.list().filter(e=>e.id!==excludeId&&!locked(e)&&(e.text||e.title)).slice(0,5);
    if(past.length) r+=(r?'\n\n':'')+'CERITA SEBELUMNYA\n'+past.map(e=>'- '+e.date+(MOODS[e.mood]?' ('+MOODS[e.mood][1]+')':'')+': '+excerpt((e.title?e.title+'. ':'')+e.text,240)).join('\n');
  }
  return r.slice(0,6000);
}

function backupBox(list){
  const last=lsGet(BK_KEY), age=last?Math.round((Date.now()-Number(last))/86400000):null;
  const due=list.length>=3&&(age===null||age>=30);
  return '<section class="cu-card cu-backup'+(due?' due':'')+'"><h2>💾 Jaga kenanganmu sampai 10 tahun lagi</h2>'+
    '<p class="small">Akun online bukan jaminan abadi: layanan bisa dijeda, berubah, atau tutup. Unduh cadangan tiap bulan dan simpan di dua tempat (misalnya laptop dan flashdisk atau Google Drive). Isi ZIP bisa dibaca tanpa NEBULA. File ini <b>tidak dikunci sandi</b>.</p>'+
    '<p class="small muted">'+(age===null?'Belum pernah dicadangkan di perangkat ini.':'Cadangan terakhir: '+(age===0?'hari ini':age+' hari lalu')+'.')+'</p>'+
    '<div class="cu-actions"><button type="button" class="btn" data-cu="backup"'+(ui.busy?' disabled':'')+'>⬇️ Unduh cadangan (.zip)</button><label class="btn ghost" for="cu-restore">⬆️ Pulihkan dari cadangan</label><input id="cu-restore" type="file" accept=".zip,application/zip" class="sr"></div>'+
    '<p class="msgline" role="status">'+esc(ui.backupMsg)+'</p></section>';
}

function home(){
  const list=stories(), s=streak(list);
  const since=list.length?list[list.length-1].date:'';
  return '<div class="cu">'+
    '<header class="cu-hero"><span class="cu-stars" aria-hidden="true"></span><p>'+greeting()+'</p><h1>Ruang Curhat</h1><p class="cu-q">“'+esc(promptToday())+'”</p>'+
    '<div class="cu-badges"><span>🔥 '+s+' hari beruntun</span><span>📚 '+list.length+' cerita</span>'+(since?'<span>🌱 sejak '+esc(A.parseYmd(since).toLocaleDateString('id-ID',{month:'short',year:'numeric'}))+'</span>':'')+'</div>'+
    '<div class="cu-heroact"><button type="button" data-cu="write">✍️ Tulis cerita</button><button type="button" data-cu="talk">💬 Ngobrol dengan AI</button></div></header>'+
    syncLine()+composer()+todayStrip()+flashbacks(list)+calendar(list)+timeline(list)+permBox()+backupBox(list)+
  '</div>';
}

function chatBox(e){
  const msgs=(e.chat||[]).map(m=>'<div class="cu-msg '+(m.r==='me'?'me':'bot')+'">'+esc(m.t).replace(/\n/g,'<br>')+(m.local?'<small>mode sederhana, bukan AI</small>':'')+
    (m.tasks&&m.tasks.length?'<ol>'+m.tasks.map(t=>'<li>'+esc(t.title)+'</li>').join('')+'</ol>'+(m.added?'<small>Sudah masuk Inbox.</small>':'<button type="button" class="btn ghost small" data-cu="addtasks" data-at="'+m.at+'">Tambahkan ke Inbox</button>'):'')+'</div>').join('');
  const need=A.signedIn()&&!aiOk();
  const crisis=(e.chat||[]).slice(-6).some(m=>m.r==='me'&&CRISIS.test(m.t))||CRISIS.test(e.text||'');
  return '<section class="cu-card cu-chat"><h2>💬 Teman ngobrol</h2>'+
    (A.signedIn()?'':'<p class="small muted">Kamu belum masuk, jadi balasan memakai aturan sederhana di perangkat. <button type="button" class="cu-linkbtn" data-cu="login">Masuk untuk ngobrol dengan AI</button></p>')+
    (need?'<div class="cu-consent"><p><b>Sebelum mulai.</b> Pesanmu, cerita yang dibuka, dan ringkasan yang kamu izinkan dikirim ke Google Gemini. Pada kuota gratis Gemini API, Google dapat memakai isinya untuk mengembangkan produk dan peninjau manusia dapat membacanya. Jangan tulis kata sandi, nomor identitas, atau rahasia orang lain.</p><button type="button" class="btn small" data-cu="ai-ok">Aku paham, lanjut</button></div>':'')+
    '<div class="cu-log" id="cu-log" aria-live="polite">'+(msgs||'<p class="muted small">Ceritakan apa saja. Kamu juga bisa bertanya, misalnya “jajanku bulan ini boros nggak?” atau “aku harus fokus ke project yang mana?”</p>')+(ui.thinking===e.id?'<div class="cu-msg bot muted">sedang menyimak…</div>':'')+'</div>'+
    (crisis?CRISIS_HTML:'')+
    '<form class="cu-send" id="cu-send"><label class="sr" for="cu-in">Pesan</label><textarea id="cu-in" rows="2" maxlength="1500" placeholder="Tulis pesan…"'+(need?' disabled':'')+'>'+esc(ui.chatText)+'</textarea><button class="btn" type="submit"'+(need||ui.thinking?' disabled':'')+'>Kirim</button></form>'+
    '<p class="small muted">AI bisa keliru dan bukan psikolog. Percakapan ini ikut tersimpan bersama ceritanya.</p>'+permBox()+'</section>';
}

function detail(id){
  const e=J.get(id);
  if(!e) return '<div class="cu"><a class="link" href="#curhat">← Ruang Curhat</a><p class="empty">Cerita tidak ditemukan. Mungkin masih disinkronkan atau sudah dihapus.</p></div>';
  if(ui.edit&&ui.edit.id===id) return '<div class="cu"><a class="link" href="#curhat">← Ruang Curhat</a>'+composer()+'</div>';
  const del=ui.confirm===id;
  const delBtn='<button type="button" class="btn ghost small danger" data-cu="del">'+(del?'Yakin? Ketuk lagi untuk hapus permanen':'Hapus')+'</button>';
  if(locked(e)) return '<div class="cu"><a class="link" href="#curhat">← Ruang Curhat</a><section class="cu-card cu-capsule"><span class="emo">💌</span><h2>Kapsul waktu terkunci</h2><p>Ditulis '+esc(fullDate(e.date))+'. Terbuka pada <b>'+esc(fullDate(e.openAt))+'</b>.</p><div class="cu-actions" style="justify-content:center"><button type="button" class="btn ghost small" data-cu="unlock">'+(ui.confirm==='open:'+id?'Yakin buka sekarang?':'Buka lebih awal')+'</button>'+delBtn+'</div></section></div>';
  const f=A.dayFacts(e.date);
  return '<div class="cu"><a class="link" href="#curhat">← Ruang Curhat</a>'+
    '<article class="cu-card cu-read m'+(e.mood||0)+'"><div class="cu-readhead"><span class="emo">'+(MOODS[e.mood]?MOODS[e.mood][0]:'📝')+'</span><div><h1>'+esc(titleOf(e))+'</h1><p class="muted small">'+esc(fullDate(e.date))+(MOODS[e.mood]?' · '+MOODS[e.mood][1]:'')+(e.tags&&e.tags.length?' · '+esc(e.tags.map(t=>'#'+t).join(' ')):'')+'</p></div></div>'+
    (e.text?'<div class="cu-text">'+esc(e.text)+'</div>':'')+mediaStrip(e.media,false)+
    '<p class="cu-facts">Hari itu: ✅ '+f.done+' dari '+f.total+' tugas · 💸 '+esc(A.rp(f.spend))+(f.jajan?' · 🍡 jajan '+esc(A.rp(f.jajan)):'')+'</p>'+
    '<div class="cu-actions"><button type="button" class="btn ghost small" data-cu="fav">'+(e.fav?'⭐ Favorit':'☆ Jadikan favorit')+'</button><button type="button" class="btn ghost small" data-cu="edit">Ubah</button>'+delBtn+'</div></article>'+
    syncLine()+chatBox(e)+'</div>';
}

const currentId=()=>{ const m=(location.hash||'').match(/^#\/?curhat\/([a-z0-9]+)/); return m?m[1]:''; };
const onPage=()=>/^#\/?curhat(\/|$)/.test(location.hash||'');
function view(id){ loadDraft(); return id?detail(id):home(); }

async function after(){
  const els=Array.from(document.querySelectorAll('#view [data-media]'));
  for(const el of els){
    const id=el.getAttribute('data-media');
    let u=urls.get(id);
    if(!u){
      const b=await J.getMedia(id,el.getAttribute('data-mime'));
      if(!b){ el.setAttribute('alt','Lampiran belum bisa dimuat'); el.parentNode.classList.add('missing'); continue; }
      u=urls.get(id); if(!u){ u=URL.createObjectURL(b); urls.set(id,u); }
    }
    if(el.getAttribute('src')!==u) el.setAttribute('src',u);
  }
  const log=$('cu-log'); if(log) log.scrollTop=log.scrollHeight;
  if(ui.pendingAI&&ui.pendingAI===currentId()&&aiReady()){ const id2=ui.pendingAI; ui.pendingAI=''; send(id2,'Ini ceritaku. Tolong dengarkan dan tanggapi ya.'); }
}
const aiReady=()=>!A.signedIn()||aiOk();
let seen='';
const signature=()=>J.owner()+'|'+J.list().map(e=>e.id+':'+e.upd).join(',');
function onData(){
  const now=signature(), changed=now!==seen; seen=now;
  const playing=Array.from(document.querySelectorAll('#view audio')).some(a=>!a.paused);
  if(changed&&!playing){ A.render(); return; }
  const line=document.querySelector('#view .cu-sync');
  if(line&&onPage()) line.outerHTML=syncLine();
}
const repaint=()=>{ if(onPage()) A.render(); };
const say=(m,err)=>{ ui.msg=m||''; ui.msgErr=!!err; };

/* ---------- simpan ---------- */
async function saveForm(chatAfter){
  const f=form(), text=f.text.trim();
  if(!text&&!f.media.length&&!f.mood){ say('Tulis sesuatu, pilih perasaan, atau tambah foto/suara dulu.',true); repaint(); return; }
  const openAt=f.openAt&&f.openAt>today()?f.openAt:'';
  const old=ui.edit?J.get(ui.edit.id):null;
  const e=Object.assign(old?Object.assign({},old):{id:J.newId(),date:today(),at:Date.now(),chat:[],fav:false},
    {title:f.title.trim(),text:text,mood:f.mood,tags:parseTags(f.tags),openAt:openAt,media:f.media.slice()});
  try{ await J.save(e); }
  catch(err){ say(err.message==='terlalu-panjang'?'Cerita ini terlalu panjang untuk satu halaman. Pecah menjadi dua.':'Gagal menyimpan. Tulisanmu masih di sini, coba lagi.',true); repaint(); return; }
  if(old){
    const keep=new Set(e.media.map(m=>m.id));
    for(const m of (old.media||[])) if(!keep.has(m.id)) await J.dropMedia(m.id);
    ui.edit=null; say(''); A.toast('Cerita diperbarui.');
  } else {
    ui.draft=blankDraft(); lsDel(draftKey()); say(openAt?'Kapsul waktu disegel sampai '+fullDate(openAt)+'. 💌':'Tersimpan. Terima kasih sudah bercerita. ✨');
    A.toast(openAt?'Kapsul waktu disegel.':'Cerita tersimpan.');
    if(chatAfter&&!openAt){ ui.pendingAI=e.id; location.hash='#curhat/'+e.id; return; }
  }
  repaint();
}
/* Ngobrol tanpa menulis dulu: satu halaman obrolan per hari. */
async function talk(){
  let e=J.list().find(x=>x.date===today()&&x.kind==='chat'&&!locked(x));
  if(!e){ e=await J.save({id:J.newId(),kind:'chat',date:today(),at:Date.now(),title:'Obrolan '+A.dayFull(today()),text:'',mood:0,tags:[],openAt:'',media:[],chat:[],fav:false}); }
  location.hash='#curhat/'+e.id;
}

/* ---------- ngobrol ---------- */
async function send(id,text){
  let e=J.get(id); if(!e||ui.thinking) return;
  const mine={r:'me',t:text,at:Date.now()};
  try{ e=await J.save(Object.assign({},e,{chat:(e.chat||[]).concat(mine)})); }
  catch(err){ ui.chatText=text; A.toast('Obrolan di halaman ini sudah penuh. Mulai cerita baru, ya.'); repaint(); return; }
  ui.thinking=id; ui.chatText=''; repaint();
  let msg=null;
  if(A.signedIn()){
    try{
      const hist=e.chat.filter(m=>!m.local).slice(-12).map(m=>({role:m.r==='me'?'user':'model',text:m.t.slice(0,1500)}));
      const story=e.text?(e.date+(MOODS[e.mood]?' ('+MOODS[e.mood][1]+')':'')+'\n'+(e.title?e.title+'\n':'')+e.text).slice(0,4000):'';
      const r=await A.askAI(hist,story,report(id));
      msg={r:'ai',t:r.reply,at:Date.now()}; if(r.tasks&&r.tasks.length) msg.tasks=r.tasks.slice(0,3);
    }catch(err){
      A.toast(err&&err.quota?'Kuota AI hari ini habis. Aku jawab dengan mode sederhana.':'AI belum bisa dihubungi ('+((err&&err.message)||'gagal')+').');
    }
  }
  if(!msg) msg={r:'ai',t:localReply(text),at:Date.now()+1,local:true};
  const cur=J.get(id);
  ui.thinking='';
  if(cur){ try{ await J.save(Object.assign({},cur,{chat:(cur.chat||[]).concat(msg)})); }catch(err){ A.toast('Obrolan di halaman ini sudah penuh. Balasan terakhir tidak tersimpan.'); } }
  repaint();
}
function localReply(text){
  if(CRISIS.test(text)) return 'Aku dengar kamu, dan aku senang kamu mengatakannya. Tolong jangan sendirian dengan perasaan ini. Hubungi 119 lalu tekan 8, atau satu orang yang kamu percaya, sekarang. Apakah ada orang di dekatmu yang bisa menemani?';
  const low=text.toLowerCase();
  if(/\b(uang|duit|jajan|pengeluaran|boros|hemat|keuangan|saldo|tabung)/.test(low)) return A.localAnswer('fin');
  if(/\b(project|proyek|target)/.test(low)) return A.localAnswer('proj');
  if(/\b(tugas|produktif|produktivitas|deadline|kerjaan|fokus)/.test(low)) return A.localAnswer('prod');
  if(/\b(capek|lelah|sedih|kecewa|marah|kesal|cemas|takut|stres|bingung|sendiri|kangen)/.test(low)) return 'Kedengarannya berat. Terima kasih sudah menuliskannya. Bagian mana yang paling terasa sekarang? Tulis saja pelan-pelan.';
  if(/\b(senang|bahagia|seneng|bangga|berhasil|lulus|asik|asyik|seru)/.test(low)) return 'Ikut senang membacanya! Apa momen persisnya yang paling ingin kamu ingat nanti?';
  return 'Aku simpan ceritamu. Lanjutkan kalau masih ada yang ingin dikeluarkan: apa yang terjadi setelah itu, dan bagaimana rasanya?';
}

/* ---------- suara dan foto ---------- */
async function recStart(){
  if(ui.rec) return;
  if(!navigator.mediaDevices||!root.MediaRecorder){ say('Browser ini belum mendukung rekaman suara.',true); repaint(); return; }
  let stream;
  try{ stream=await navigator.mediaDevices.getUserMedia({audio:true}); }
  catch(e){ say('Mikrofon tidak bisa dipakai. Izinkan akses mikrofon di pengaturan browser.',true); repaint(); return; }
  const type=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(t=>root.MediaRecorder.isTypeSupported(t))||'';
  let mr;
  try{ mr=new MediaRecorder(stream,Object.assign({audioBitsPerSecond:32000},type?{mimeType:type}:{})); }
  catch(e){ stream.getTracks().forEach(t=>t.stop()); say('Rekaman gagal dimulai.',true); repaint(); return; }
  const r={mr:mr,chunks:[],t0:Date.now(),target:form(),keep:true};
  mr.ondataavailable=ev=>{ if(ev.data&&ev.data.size) r.chunks.push(ev.data); };
  mr.onstop=async()=>{
    stream.getTracks().forEach(t=>t.stop()); clearInterval(r.tick); ui.rec=null;
    if(r.keep&&r.chunks.length){
      const mime=(mr.mimeType||type||'audio/webm').split(';')[0], blob=new Blob(r.chunks,{type:mime});
      try{ const id=await J.putMedia(blob); r.target.media.push({id:id,kind:'audio',mime:mime,size:blob.size,dur:Math.round((Date.now()-r.t0)/1000)}); saveDraft(); say('Rekaman ditambahkan. Jangan lupa tekan Simpan.'); }
      catch(e){ say('Rekaman gagal disimpan. Penyimpanan mungkin penuh.',true); }
    }
    repaint();
  };
  ui.rec=r; say('');
  r.tick=setInterval(()=>{ const s=(Date.now()-r.t0)/1000, el=$('cu-rec-time'); if(el) el.textContent=fmtDur(s); if(s>=600) mr.stop(); },500);
  mr.start(1000); repaint();
}
function recStop(keep){ const r=ui.rec; if(!r) return; r.keep=keep; try{ r.mr.stop(); }catch(e){ ui.rec=null; repaint(); } }

async function shrink(file){
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
  const k=Math.min(1,1920/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(bmp.width*k)); c.height=Math.max(1,Math.round(bmp.height*k));
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('foto')),'image/jpeg',0.85));
}
async function addPhotos(files){
  const target=form(); let fail=0;
  ui.busy='Menyiapkan foto…'; repaint();
  for(const file of files.slice(0,8)){
    if(target.media.filter(m=>m.kind==='photo').length>=12){ fail++; continue; }
    try{ const b=await shrink(file); const id=await J.putMedia(b); target.media.push({id:id,kind:'photo',mime:'image/jpeg',size:b.size}); }
    catch(e){ fail++; }
  }
  ui.busy=''; saveDraft();
  say(fail?fail+' foto tidak bisa ditambahkan (format tidak didukung atau sudah 12 foto).':'Foto ditambahkan.',!!fail); repaint();
}

/* ---------- cadangan ---------- */
const EXT={'image/jpeg':'jpg','audio/mp4':'m4a','audio/webm':'webm','audio/ogg':'ogg'};
const H=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function readableHtml(list,files){
  return '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kenanganku</title>'+
    '<style>body{font:16px/1.7 Georgia,serif;max-width:720px;margin:auto;padding:24px;background:#faf7f2;color:#2b2733}article{background:#fff;border-radius:14px;padding:20px;margin:18px 0;box-shadow:0 2px 10px #0001}h2{margin:0}small{color:#777}p{white-space:pre-wrap}img{max-width:100%;border-radius:10px}audio{width:100%}</style><h1>Kenanganku</h1>'+
    list.slice().reverse().map(e=>'<article><h2>'+(MOODS[e.mood]?MOODS[e.mood][0]+' ':'')+H(titleOf(e))+'</h2><small>'+H(fullDate(e.date))+(e.tags&&e.tags.length?' · '+H(e.tags.join(', ')):'')+'</small>'+
      (locked(e)?'<p><i>Kapsul waktu, rencananya dibuka '+H(fullDate(e.openAt))+'.</i></p><details><summary>Buka sekarang</summary><p>'+H(e.text)+'</p>':'<p>'+H(e.text)+'</p>')+
      (e.media||[]).map(m=>files.has(m.id)?(m.kind==='photo'?'<img src="'+H(files.get(m.id))+'" alt="">':'<audio controls src="'+H(files.get(m.id))+'"></audio>'):'<p><i>(lampiran tidak ikut tercadang)</i></p>').join('')+
      (locked(e)?'</details>':'')+
      (e.chat&&e.chat.length&&!locked(e)?'<details><summary>Obrolan</summary>'+e.chat.map(c=>'<p><b>'+(c.r==='me'?'Aku':'AI')+':</b> '+H(c.t)+'</p>').join('')+'</details>':'')+'</article>').join('')+'</html>';
}
async function backup(){
  if(ui.busy) return;
  ui.busy='Menyusun cadangan…'; ui.backupMsg=ui.busy; repaint();
  try{
    if(A.signedIn()) await J.sync();
    const list=J.list(), out=[], files=new Map(); let missing=0;
    for(const e of list) for(const m of (e.media||[])){
      const b=await J.getMedia(m.id,m.mime);
      if(!b){ missing++; continue; }
      const name='media/'+m.id+'.'+(EXT[m.mime]||'bin'); files.set(m.id,name); out.push({name:name,data:b});
    }
    out.push({name:'curhat.json',data:JSON.stringify({app:'nebula-curhat',format:1,exported:new Date().toISOString(),entries:list},null,1)});
    out.push({name:'data.json',data:JSON.stringify({app:'nebula',format:1,exported:new Date().toISOString(),data:A.mainData()},null,1)});
    out.push({name:'baca-kenangan.html',data:readableHtml(list,files)});
    const zip=await root.NebulaZip.make(out);
    A.download('nebula-kenangan-'+today()+'.zip',zip);
    const cloudBad=A.signedIn()&&J.status().s!=='ok';
    if(!missing&&!cloudBad) lsSet(BK_KEY,String(Date.now()));
    ui.backupMsg=list.length+' cerita dicadangkan.'+(missing?' PERHATIAN: '+missing+' foto/rekaman tidak bisa diambil, cadangan belum lengkap.':'')+(cloudBad?' PERHATIAN: sinkron akun gagal, cerita yang hanya ada di perangkat lain mungkin tidak ikut.':'');
  }catch(e){ ui.backupMsg='Gagal membuat cadangan'+(e&&e.message==='cadangan-terlalu-besar'?': ukurannya melebihi 4 GB.':'.'); }
  ui.busy=''; repaint();
}
async function restore(file){
  ui.backupMsg='Membaca cadangan…'; repaint();
  try{
    const files=await root.NebulaZip.read(file);
    const meta=files.get('curhat.json'); if(!meta) throw new Error('bukan-cadangan');
    const j=JSON.parse(await meta.text()); if(!j||!Array.isArray(j.entries)) throw new Error('bukan-cadangan');
    const blobs=new Map();
    j.entries.forEach(e=>(e&&e.media||[]).forEach(m=>{ const name='media/'+m.id+'.'+(EXT[m.mime]||'bin'), b=files.get(name); if(b) blobs.set(m.id,new Blob([b],{type:m.mime})); }));
    const r=await J.restore(j.entries,blobs);
    ui.backupMsg=r.added+' cerita dipulihkan, '+r.skipped+' sudah ada. Keuangan dan tugas ada di data.json: pulihkan lewat tombol Data.';
  }catch(e){ ui.backupMsg='File tidak bisa dibaca. Pilih ZIP yang diunduh dari tombol cadangan.'; }
  repaint();
}

/* ---------- event ---------- */
function bind(){
  document.addEventListener('click',async ev=>{
    const el=ev.target.closest&&ev.target.closest('[data-cu]'); if(!el) return;
    const act=el.dataset.cu, id=currentId();
    if(act!=='del'&&act!=='unlock') ui.confirm='';
    if(act==='mood'){ const f=form(), v=+el.dataset.v; f.mood=f.mood===v?0:v; saveDraft(); document.querySelectorAll('.cu-mood').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.v===f.mood))); }
    else if(act==='save') await saveForm(false);
    else if(act==='save-chat') await saveForm(true);
    else if(act==='write'){ const t=$('cu-text'); if(t){ $('cu-compose').scrollIntoView({behavior:'smooth',block:'start'}); t.focus({preventScroll:true}); } }
    else if(act==='talk') await talk();
    else if(act==='rec-start') await recStart();
    else if(act==='rec-stop') recStop(true);
    else if(act==='rec-cancel') recStop(false);
    else if(act==='unmedia'){
      const f=form(), mid=el.dataset.id; f.media=f.media.filter(m=>m.id!==mid);
      const old=ui.edit&&J.get(ui.edit.id);
      if(!old||!(old.media||[]).some(m=>m.id===mid)) await J.dropMedia(mid);
      saveDraft(); repaint();
    }
    else if(act==='edit'){ const e=J.get(id); if(e){ ui.edit={id:e.id,title:e.title||'',text:e.text||'',mood:e.mood||0,tags:(e.tags||[]).join(', '),openAt:e.openAt||'',media:(e.media||[]).slice()}; say(''); repaint(); } }
    else if(act==='edit-cancel'){
      const old=ui.edit&&J.get(ui.edit.id), keep=new Set((old&&old.media||[]).map(m=>m.id));
      for(const m of (ui.edit?ui.edit.media:[])) if(!keep.has(m.id)) await J.dropMedia(m.id);
      ui.edit=null; say(''); repaint();
    }
    else if(act==='fav'){ const e=J.get(id); if(e){ await J.save(Object.assign({},e,{fav:!e.fav})); repaint(); } }
    else if(act==='del'){ if(ui.confirm!==id){ ui.confirm=id; repaint(); return; } ui.confirm=''; await J.remove(id); A.toast('Cerita dihapus.'); location.hash='#curhat'; }
    else if(act==='unlock'){ if(ui.confirm!=='open:'+id){ ui.confirm='open:'+id; repaint(); return; } const e=J.get(id); ui.confirm=''; if(e){ await J.save(Object.assign({},e,{openAt:''})); repaint(); } }
    else if(act==='cal'){ const k=ui.calMonth||today().slice(0,7), d=new Date(+k.slice(0,4),+k.slice(5,7)-1+(+el.dataset.v),1); ui.calMonth=A.ymd(d).slice(0,7); repaint(); }
    else if(act==='favonly'){ ui.fav=!ui.fav; ui.limit=12; repaint(); }
    else if(act==='more'){ ui.limit+=24; repaint(); }
    else if(act==='ai-ok'){ lsSet(OK_KEY,'1'); repaint(); }
    else if(act==='login') A.openAuth();
    else if(act==='sync') J.sync();
    else if(act==='backup') await backup();
    else if(act==='addtasks'){
      const e=J.get(id); if(!e) return;
      const at=+el.dataset.at, chat=e.chat.map(m=>{ if(m.at===at&&m.tasks&&!m.added){ A.addTasks(m.tasks); return Object.assign({},m,{added:true}); } return m; });
      await J.save(Object.assign({},e,{chat:chat})); A.toast('Ditambahkan ke Inbox.'); repaint();
    }
  });
  document.addEventListener('input',ev=>{
    const t=ev.target, map={'cu-title':'title','cu-text':'text','cu-tags':'tags','cu-open':'openAt'};
    if(map[t.id]){ form()[map[t.id]]=t.value; saveDraft(); }
    else if(t.id==='cu-q'){ ui.q=t.value; ui.limit=12; const l=$('cu-list'); if(l) l.innerHTML=timelineBody(); }
    else if(t.id==='cu-in') ui.chatText=t.value;
  });
  document.addEventListener('change',async ev=>{
    const t=ev.target;
    if(t.id==='cu-year'){ ui.year=t.value; ui.limit=12; const l=$('cu-list'); if(l) l.innerHTML=timelineBody(); }
    else if(t.id==='cu-photo'){ const f=Array.from(t.files||[]); t.value=''; if(f.length) await addPhotos(f); }
    else if(t.id==='cu-restore'){ const f=t.files&&t.files[0]; t.value=''; if(f) await restore(f); }
    else if(t.dataset&&t.dataset.perm){ const p=perms(); p[t.dataset.perm]=t.checked; lsSet(AI_KEY,JSON.stringify(p)); repaint(); }
  });
  document.addEventListener('submit',ev=>{
    if(ev.target.id!=='cu-send') return;
    ev.preventDefault();
    const v=($('cu-in').value||'').trim(), id=currentId();
    if(v&&id&&!ui.thinking) send(id,v);
  });
  document.addEventListener('keydown',ev=>{
    if(ev.target.id==='cu-in'&&ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ ev.preventDefault(); $('cu-send').requestSubmit(); }
  });
  root.addEventListener('hashchange',()=>{ ui.confirm=''; ui.chatText=''; say(''); if(ui.edit&&ui.edit.id!==currentId()) ui.edit=null; if(ui.rec&&!onPage()) recStop(true); });
}

function init(api){ A=api; J=api.J; bind(); J.onChange(onData); }
const hasEntryToday=()=>stories().some(e=>e.date===today());
const recentMoods=()=>J.list().filter(e=>e.mood&&!locked(e)).slice(0,7).map(e=>e.date+': '+MOODS[e.mood][1]);

root.NebulaCurhat={init,view,after,hasEntryToday,recentMoods,CRISIS};
})(typeof window!=='undefined'?window:globalThis);
