
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const codePath = path.join(root, 'Code.gs');
const htmlPath = path.join(root, 'index.html');

function fail(message) {
  console.error('\nGAGAL: ' + message);
  console.error('Tidak ada file yang diubah.');
  process.exit(1);
}

function readRequired(file) {
  if (!fs.existsSync(file)) {
    fail('File tidak ditemukan: ' + path.basename(file));
  }
  return fs.readFileSync(file, 'utf8');
}

function replaceBetween(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker);
  if (start < 0) fail('Penanda awal ' + label + ' tidak ditemukan.');

  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end < 0) fail('Penanda akhir ' + label + ' tidak ditemukan.');

  return source.slice(0, start) + replacement + '\n\n' + source.slice(end);
}

let code = readRequired(codePath);
let html = readRequired(htmlPath);

// Validasi semua titik perubahan sebelum membuat backup atau menulis file.
const oldWeight = "function gradeWeightedFinal_(t,pts,pas){if(t===null||pts===null||pas===null)return '';return Math.round((t*.30+pts*.30+pas*.40)*100)/100;}";

if (!code.includes(oldWeight)) {
  fail('Fungsi bobot lama tidak cocok dengan Code.gs lokal.');
}

if (!code.includes('function getReportData(token, kelas, semester){')) {
  fail('Fungsi getReportData() tidak ditemukan.');
}

if (!code.includes('/* ===== MODUL PPDB PKPPS HIDAYATULLAH KARIMUN')) {
  fail('Penanda akhir getReportData() tidak ditemukan.');
}

const oldRegularFinal = "const final=gradeWeightedFinal_(daily.length?tugas:null,pts,pas);";
const oldSyafahiSave = "obj['Tanggal Input']=new Date();obj['Kode Guru']=u.kode;obj['Nama Guru']=u.nama;obj['Nilai Syafahi']=syafahi??'';";

if (!code.includes(oldRegularFinal)) {
  fail('Baris perhitungan nilai reguler tidak cocok.');
}

if (!code.includes(oldSyafahiSave)) {
  fail('Baris penyimpanan Syafahi tidak cocok.');
}

if (!html.includes('async function loadReport(){')) {
  fail('Fungsi loadReport() tidak ditemukan.');
}

if (!html.includes('function printStudentReportUi(){')) {
  fail('Penanda akhir loadReport() tidak ditemukan.');
}

// RUMUS BARU: PH 15%, PTS 25%, PAS 35%, SYAFAHI 25%.
const newWeight = `function gradeWeightedFinal_(ph,pts,pas,syafahi){
  const values=[ph,pts,pas,syafahi];

  if(values.some(v=>v===null||v===undefined||String(v).trim()==='')) {
    return '';
  }

  const nums=values.map(Number);

  if(nums.some(n=>!Number.isFinite(n)||n<0||n>100)) {
    return '';
  }

  return Math.round(
    (nums[0]*0.15+nums[1]*0.25+nums[2]*0.35+nums[3]*0.25)*100
  )/100;
}`;

code = code.replace(oldWeight, newWeight);

// Saat nilai reguler disimpan, pertahankan nilai Syafahi yang sudah ada.
code = code.replace(
  oldRegularFinal,
  "const currentSyafahi=existing>0?(vals[existing][idx('Nilai Syafahi')]??''):''; const final=gradeWeightedFinal_(daily.length?tugas:null,pts,pas,currentSyafahi);"
);

// Saat nilai Syafahi disimpan, hitung kembali nilai akhir jika semua komponen lengkap.
code = code.replace(
  oldSyafahiSave,
  "obj['Tanggal Input']=new Date();obj['Kode Guru']=u.kode;obj['Nama Guru']=u.nama;obj['Nilai Syafahi']=syafahi??'';obj['Nilai Akhir']=gradeWeightedFinal_(obj['PH'],obj['PTS'],obj['PAS'],obj['Nilai Syafahi']);"
);

// PERBAIKAN BACKEND LEGER.
const newReport = `function getReportData(token, kelas, semester){
  const u=gradeSession_(token);
  const isAdminOrTU=portalHasRole_(u,['ADMIN','TU']);
  const hasTeacherOrHomeroomRole=portalHasRole_(u,['GURU','WALI_KELAS']);

  if(!portalHasRole_(u,['ADMIN','TU','WALI','GURU','WALI_KELAS']) ||
     (!isAdminOrTU && hasTeacherOrHomeroomRole && !isPortalTeacherHomeroom_(u))) {
    throw new Error('Akses cetak rapor hanya untuk Admin, TU, dan guru yang ditetapkan sebagai Wali Kelas.');
  }

  const setup=getGradeSetup(token);
  kelas=String(kelas||'');
  semester=String(semester||'1');

  const c=setup.classes.find(x=>x.nama===kelas||x.id===kelas);
  if(!c) throw new Error('Kelas tidak ditemukan atau bukan wewenang akun ini.');

  if(!isAdminOrTU && hasTeacherOrHomeroomRole &&
     normalizeCode_(c.kodeWali)!==normalizeCode_(u.kodeGuru||u.kode||'')) {
    throw new Error('Cetak rapor hanya diizinkan untuk kelas wali yang ditetapkan pada akun ini.');
  }

  const students=setup.students.filter(s=>
    gradeClassKey_(s.kelas)===gradeClassKey_(c.nama)||
    gradeClassKey_(s.kelas)===gradeClassKey_(c.id)
  );

  gradeSheet_();

  const grades=readObjects_('NILAI').filter(g=>
    (gradeClassKey_(g['Kelas'])===gradeClassKey_(c.nama)||
     gradeClassKey_(g['Kelas'])===gradeClassKey_(c.id))&&
    String(g['Semester']??'').trim()===semester&&
    String(g['Tahun Pelajaran']||APP.year).trim()===String(APP.year).trim()
  );

  // Daftar mapel diambil dari seluruh baris nilai reguler maupun Syafahi.
  const subjectById=new Map(
    setup.subjects.map(m=>[String(m.id||'').trim(),m])
  );

  const ids=[...new Set(
    grades.map(g=>String(g['ID Mapel']||'').trim()).filter(Boolean)
  )];

  const subjects=ids.map(id=>{
    const row=grades.find(g=>String(g['ID Mapel']||'').trim()===id)||{};
    const master=subjectById.get(id)||{};

    return {
      id,
      nama:master.nama||String(row['Nama Mapel']||'').trim()||id,
      arab:master.arab||''
    };
  });

  // Gabungkan semua baris dengan NIS + ID Mapel yang sama.
  // Kolom kosong pada satu baris tidak menghapus nilai dari baris lainnya.
  const out=students.map(s=>{
    const sub=subjects.map(m=>{
      const matches=grades.filter(g=>
        String(g['NIS']??'').trim()===String(s.nis??'').trim()&&
        String(g['ID Mapel']??'').trim()===String(m.id??'').trim()
      );

      const pick=key=>{
        for(let i=matches.length-1;i>=0;i--){
          const value=matches[i][key];

          if(value!==null&&value!==undefined&&String(value).trim()!=='') {
            return value;
          }
        }
        return '';
      };

      const ph=pick('PH');
      const pts=pick('PTS');
      const pas=pick('PAS');
      const syafahi=pick('Nilai Syafahi');

      const akhir=gradeWeightedFinal_(ph,pts,pas,syafahi);
      const catatan=pick('Catatan');

      return {
        id:m.id,
        nama:m.nama,
        arab:m.arab,
        ph,
        pts,
        pas,
        syafahi,
        akhir,
        akhirReguler:akhir,
        catatan
      };
    });

    const nums=sub
      .map(x=>x.akhir)
      .filter(v=>
        v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))
      )
      .map(Number);

    const total=nums.reduce((a,b)=>a+b,0);
    const average=nums.length?
      Math.round(total/nums.length*100)/100:'';

    return {
      ...s,
      subjects:sub,
      total:nums.length?Math.round(total*100)/100:'',
      average,
      filledSubjects:nums.length
    };
  });

  const ranked=out
    .filter(s=>s.average!=='')
    .sort((a,b)=>Number(b.average)-Number(a.average));

  ranked.forEach((s,i)=>{s.peringkat=i+1;});
  out.forEach(s=>{if(s.peringkat===undefined)s.peringkat='';});

  return {
    kelas:c,
    semester,
    tahun:APP.year,
    wali:c.namaWali||'',
    students:out,
    subjects
  };
}`;

code = replaceBetween(
  code,
  'function getReportData(token, kelas, semester){',
  '/* ===== MODUL PPDB PKPPS HIDAYATULLAH KARIMUN',
  newReport,
  'getReportData()'
);

// PERBAIKAN TAMPILAN LEGER.
const newLoadReport = `async function loadReport(){
  const kelas=document.getElementById('gradeClass').value;
  const sem=document.getElementById('gradeSemester').value;

  if(!kelas)return;

  const head=document.getElementById('reportHead');
  const body=document.getElementById('reportRows');

  body.innerHTML='<tr><td>Memuat leger...</td></tr>';

  try{
    GRADE_REPORT=await call('getReportData',TOKEN,kelas,sem);

    const subs=GRADE_REPORT.subjects||[];
    const columns=['PH','PTS','PAS','Syafahi','Akhir'];

    head.innerHTML=
      '<tr><th rowspan="2">No</th>'+
      '<th rowspan="2">NIS</th>'+
      '<th rowspan="2">Nama Santri</th>'+
      subs.map(s=>'<th colspan="5">'+escapeHtml(s.nama)+'</th>').join('')+
      '<th rowspan="2">Rata-rata</th></tr>'+
      '<tr>'+
      subs.map(()=>columns.map(c=>'<th>'+c+'</th>').join('')).join('')+
      '</tr>';

    body.innerHTML=GRADE_REPORT.students.length?
      GRADE_REPORT.students.map((s,i)=>
        '<tr>'+
        '<td>'+(i+1)+'</td>'+
        '<td>'+escapeHtml(s.nis)+'</td>'+
        '<td>'+escapeHtml(s.nama)+'</td>'+
        s.subjects.map(x=>
          [x.ph,x.pts,x.pas,x.syafahi,x.akhir]
            .map(v=>'<td>'+escapeHtml(v)+'</td>').join('')
        ).join('')+
        '<td><b>'+escapeHtml(s.average)+'</b></td>'+
        '</tr>'
      ).join(''):
      '<tr><td colspan="'+(subs.length*5+4)+'">Belum ada santri atau nilai untuk kelas ini.</td></tr>';

    document.getElementById('reportSummary').textContent=
      'Kelas '+kelas+
      ' · Semester '+(sem==='1'?'Ganjil':'Genap')+
      ' · TA '+GRADE_REPORT.tahun+
      ' · Wali kelas: '+(GRADE_REPORT.wali||'-');

    document.getElementById('reportStudent').innerHTML=
      GRADE_REPORT.students.map(s=>
        '<option value="'+escapeHtml(s.nis)+'">'+
        escapeHtml(s.nama)+
        '</option>'
      ).join('');

  }catch(e){
    body.innerHTML=
      '<tr><td class="error">'+escapeHtml(e.message||e)+'</td></tr>';
  }
}`;

html = replaceBetween(
  html,
  'async function loadReport(){',
  'function printStudentReportUi(){',
  newLoadReport,
  'loadReport()'
);

// VALIDASI HASIL SEBELUM MENULIS FILE.
if (!code.includes('nums[0]*0.15+nums[1]*0.25+nums[2]*0.35+nums[3]*0.25')) {
  fail('Validasi rumus bobot baru gagal.');
}

if (!code.includes('gradeWeightedFinal_(daily.length?tugas:null,pts,pas,currentSyafahi)')) {
  fail('Validasi penyimpanan nilai reguler gagal.');
}

if (!code.includes('const matches=grades.filter(g=>')) {
  fail('Validasi penggabungan baris nilai gagal.');
}

if (!html.includes("'<th colspan=\"5\">'")) {
  fail('Validasi tampilan kolom Leger gagal.');
}

// BACKUP FILE ASLI.
const stamp=new Date().toISOString().replace(/[:.]/g,'-');

fs.copyFileSync(codePath,codePath+'.backup-'+stamp);
fs.copyFileSync(htmlPath,htmlPath+'.backup-'+stamp);

// TULIS HASIL PERBAIKAN.
fs.writeFileSync(codePath,code,'utf8');
fs.writeFileSync(htmlPath,html,'utf8');

console.log('\nBERHASIL: Code.gs dan index.html diperbarui.');
console.log('Backup dibuat dengan akhiran: .backup-'+stamp);
console.log('Bobot: PH 15%, PTS 25%, PAS 35%, Syafahi 25%.');
console.log('Leger menampilkan PH, PTS, PAS, Syafahi, dan Akhir.');
console.log('Nilai dari beberapa baris NILAI digabung berdasarkan NIS + ID Mapel.');
console.log('Belum ada commit, push, atau deploy.');
