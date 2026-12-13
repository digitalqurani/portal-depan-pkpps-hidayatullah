
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const codePath = path.join(root, 'Code.gs');
const htmlPath = path.join(root, 'index.html');

for (const file of [codePath, htmlPath]) {
  if (!fs.existsSync(file)) {
    console.error(`ERROR: ${path.basename(file)} tidak ditemukan. Jalankan dari folder proyek.`);
    process.exit(1);
  }
}

function backup(file) {
  const dest = file + '.backup-sebelum-revisi-leger';
  if (!fs.existsSync(dest)) fs.copyFileSync(file, dest);
  console.log('Backup:', path.basename(dest));
}

function replaceOnce(source, oldText, newText, label) {
  const at = source.indexOf(oldText);
  if (at < 0) throw new Error(`Pola ${label} tidak ditemukan.`);
  if (source.indexOf(oldText, at + oldText.length) >= 0) {
    throw new Error(`Pola ${label} ditemukan lebih dari sekali.`);
  }
  return source.slice(0, at) + newText + source.slice(at + oldText.length);
}

function replaceFunction(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`Fungsi ${label} tidak ditemukan.`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (end < 0) throw new Error(`Batas akhir ${label} tidak ditemukan.`);
  return source.slice(0, start) + replacement + '\n\n' + source.slice(end);
}

try {
  let code = fs.readFileSync(codePath, 'utf8');

  const oldHelper = "function gradeWeightedFinal_(t,pts,pas){if(t===null||pts===null||pas===null)return '';return Math.round((t*.30+pts*.30+pas*.40)*100)/100;}";
  const newHelper = `function gradeWeightedFinal_(ph, pts, pas, syafahi) {
  const values = [ph, pts, pas, syafahi];
  if (values.some(v => v === '' || v === null || v === undefined)) return '';
  const nums = values.map(Number);
  if (!nums.every(Number.isFinite)) return '';
  return Math.round((nums[0]*0.15 + nums[1]*0.25 + nums[2]*0.35 + nums[3]*0.25)*100)/100;
}`;

  if (code.includes(oldHelper)) {
    code = replaceOnce(code, oldHelper, newHelper, 'rumus nilai akhir');
  } else if (!code.includes('function gradeWeightedFinal_(ph, pts, pas, syafahi)')) {
    throw new Error('Fungsi gradeWeightedFinal_ tidak dikenali.');
  }

  const reportStart = code.indexOf('function getReportData(token, kelas, semester){');
  const reportEnd = code.indexOf('/* ===== MODUL PPDB', reportStart);
  if (reportStart < 0 || reportEnd < 0) {
    throw new Error('Bagian getReportData() tidak ditemukan utuh.');
  }

  let report = code.slice(reportStart, reportEnd);

  const oldWeighted = "      const weighted=(t!==''&&p!==''&&a!=='')?gradeWeightedFinal_(Number(t),Number(p),Number(a)):'';";
  if (report.includes(oldWeighted)) {
    report = replaceOnce(report, oldWeighted,
      "      const weighted=gradeWeightedFinal_(t,p,a,syafahi);",
      'rumus Leger');
  }

  const oldShown = "      const shown=weighted!==''?weighted:syafahi;";
  if (report.includes(oldShown)) {
    report = replaceOnce(report, oldShown, "      const shown=weighted;", 'nilai akhir Leger');
  }

  const oldFind = "      const g=grades.find(x=>String(x['NIS']??'').trim()===String(s.nis??'').trim()&&String(x['ID Mapel']??'').trim()===String(m.id??'').trim());";
  const newFind = "      const key=String(s.nis??'').trim()+'::'+String(m.id??'').trim();\n      const g=gradeByStudentSubject.get(key)||null;";

  if (!report.includes('const gradeByStudentSubject=new Map();')) {
    report = replaceOnce(report, '  const out=students.map(s=>{',
`  // Gabungkan baris reguler dan Syafahi untuk NIS dan mapel yang sama.
  const gradeByStudentSubject=new Map();
  grades.forEach(row=>{
    const nis=String(row['NIS']??'').trim();
    const idMapel=String(row['ID Mapel']??'').trim();
    if(!nis || !idMapel) return;
    const key=nis+'::'+idMapel;
    const target=gradeByStudentSubject.get(key)||{};
    ['PH','PTS','PAS','Nilai Syafahi','Catatan','Nama Mapel'].forEach(field=>{
      const value=row[field];
      if(value!=='' && value!==null && value!==undefined) target[field]=value;
    });
    gradeByStudentSubject.set(key,target);
  });
  const out=students.map(s=>{`,
      'penggabungan baris nilai');
  }

  if (report.includes(oldFind)) {
    report = replaceOnce(report, oldFind, newFind, 'pencocokan NIS dan mapel');
  } else if (!report.includes(newFind)) {
    throw new Error('Pola pencarian nilai Leger tidak dikenali.');
  }

  const rosterStart = code.indexOf('function getGradeRoster(token, kelas, idMapel, semester, mode){');
  const rosterEnd = code.indexOf('\nfunction gradeNormalizeSubject_', rosterStart);
  if (rosterStart < 0 || rosterEnd < 0) {
    throw new Error('Bagian getGradeRoster() tidak ditemukan.');
  }

  let roster = code.slice(rosterStart, rosterEnd);
  const oldByNis = "  const byNis={}; grades.forEach(g=>byNis[String(g['NIS'])]=g);";

  const newByNis = `  const byNis={};
  grades.forEach(g=>{
    const key=String(g['NIS']??'').trim();
    const target=byNis[key]||{};
    Object.keys(g).forEach(field=>{
      const value=g[field];
      if(value!=='' && value!==null && value!==undefined) target[field]=value;
    });
    byNis[key]=target;
  });`;

  if (roster.includes(oldByNis)) {
    roster = replaceOnce(roster, oldByNis, newByNis, 'penggabungan roster');
  } else if (!roster.includes('const byNis={};\n  grades.forEach(g=>{')) {
    throw new Error('Pola byNis getGradeRoster tidak dikenali.');
  }

  code = code.slice(0, rosterStart) + roster + code.slice(rosterEnd);

  const rs = code.indexOf('function getReportData(token, kelas, semester){');
  const re = code.indexOf('/* ===== MODUL PPDB', rs);
  code = code.slice(0, rs) + report + code.slice(re);

  let html = fs.readFileSync(htmlPath, 'utf8');

  const newLoadReport = `async function loadReport(){
 const kelas=document.getElementById('gradeClass').value,sem=document.getElementById('gradeSemester').value;
 if(!kelas)return;
 const head=document.getElementById('reportHead'),body=document.getElementById('reportRows');
 body.innerHTML='<tr><td>Memuat leger...</td></tr>';
 try{
  GRADE_REPORT=await call('getReportData',TOKEN,kelas,sem);
  const subs=GRADE_REPORT.subjects||[];
  const fields=[['ph','PH'],['pts','PTS'],['pas','PAS'],['syafahi','Syafahi'],['akhir','Nilai Akhir']];
  const val=v=>(v===null||v===undefined||String(v).trim()==='')?'–':v;
  head.innerHTML='<tr><th rowspan="2">No</th><th rowspan="2">NIS</th><th rowspan="2">Nama Santri</th>'+
    subs.map(s=>\`<th colspan="5">\${escapeHtml(s.nama)}</th>\`).join('')+'<th rowspan="2">Rata-rata</th></tr><tr>'+
    subs.map(()=>fields.map(f=>\`<th>\${f[1]}</th>\`).join('')).join('')+'</tr>';
  body.innerHTML=GRADE_REPORT.students.length?GRADE_REPORT.students.map((s,i)=>
    \`<tr><td>\${i+1}</td><td>\${escapeHtml(s.nis)}</td><td>\${escapeHtml(s.nama)}</td>\`+
    s.subjects.map(x=>fields.map(f=>\`<td>\${escapeHtml(val(f[0]==='akhir'?x.akhir:x[f[0]]))}</td>\`).join('')).join('')+
    \`<td><b>\${escapeHtml(val(s.average))}</b></td></tr>\`
  ).join(''):'<tr><td colspan="'+(subs.length*5+4)+'">Belum ada santri atau data nilai untuk kelas ini.</td></tr>';
  document.getElementById('reportSummary').textContent=\`Kelas \${kelas} · Semester \${sem==='1'?'Ganjil':'Genap'} · TA \${GRADE_REPORT.tahun} · Wali kelas: \${GRADE_REPORT.wali||'-'}\`;
  document.getElementById('reportStudent').innerHTML=GRADE_REPORT.students.map(s=>\`<option value="\${escapeHtml(s.nis)}">\${escapeHtml(s.nama)}</option>\`).join('');
 }catch(e){body.innerHTML=\`<tr><td class="error">\${escapeHtml(e.message||e)}</td></tr>\`;}
}`;

  const newPrintReport = `function printReportUi(){
 if(!GRADE_REPORT){alert('Tampilkan leger terlebih dahulu.');return;}
 const w=window.open('','_blank');if(!w){alert('Izinkan pop-up untuk mencetak leger.');return;}
 const r=GRADE_REPORT,subs=r.subjects||[],fields=[['ph','PH'],['pts','PTS'],['pas','PAS'],['syafahi','Syafahi'],['akhir','Nilai Akhir']];
 const val=v=>(v===null||v===undefined||String(v).trim()==='')?'–':v;
 const groupHead=subs.map(s=>\`<th colspan="5">\${escapeHtml(s.nama)}<br><span class="ar" dir="rtl">\${escapeHtml(s.arab||'')}</span></th>\`).join('');
 const subHead=subs.map(()=>fields.map(f=>\`<th>\${f[1]}</th>\`).join('')).join('');
 const rows=r.students.map((s,i)=>\`<tr><td>\${i+1}</td><td>\${escapeHtml(s.nis)}</td><td>\${escapeHtml(s.nama)}</td>\${s.subjects.map(x=>fields.map(f=>\`<td>\${escapeHtml(val(f[0]==='akhir'?x.akhir:x[f[0]]))}</td>\`).join('')).join('')}<td>\${escapeHtml(val(s.average))}</td><td>\${escapeHtml(val(s.peringkat))}</td></tr>\`).join('');
 w.document.write(\`<html lang="id"><head><meta charset="utf-8"><title>Leger \${escapeHtml(r.kelas.nama)}</title><style>@page{size:landscape;margin:8mm}body{font-family:Arial,sans-serif;font-size:9px}h2,p{text-align:center;margin:4px}.ar{font-family:"Times New Roman",serif}table{border-collapse:collapse;width:100%;font-size:8px}th,td{border:1px solid #333;padding:3px;text-align:center}td:nth-child(3){text-align:left}th{background:#eee}thead{display:table-header-group}</style></head><body><h2>KEMENTERIAN AGAMA REPUBLIK INDONESIA<br>PONDOK PESANTREN SALAFIYAH HIDAYATULLAH KARIMUN</h2><p><span class="ar" dir="rtl">كَشْفُ الدَّرَجَاتِ</span> / LEGER NILAI SANTRI<br>Kelas \${escapeHtml(r.kelas.nama)} · Semester \${r.semester==='1'?'Ganjil':'Genap'} · TA \${escapeHtml(r.tahun)}<br>Nilai Akhir = PH 15% + PTS 25% + PAS 35% + Syafahi 25%.</p><table><thead><tr><th rowspan="2">No</th><th rowspan="2">NIS</th><th rowspan="2">Nama Santri / اسم الطالب</th>\${groupHead}<th rowspan="2">Rata-rata<br>المعدل</th><th rowspan="2">Peringkat<br>الترتيب</th></tr><tr>\${subHead}</tr></thead><tbody>\${rows}</tbody></table><p style="text-align:right;margin-top:25px">Wali Kelas / ولي الفصل<br><br><br>\${escapeHtml(r.wali||'')}</p><script>window.onload=()=>window.print()<\\/script></body></html>\`);w.document.close();
}`;

  html = replaceFunction(html, 'async function loadReport(){',
    '\n\nfunction printStudentReportUi(){', newLoadReport, 'loadReport');

  html = replaceFunction(html, 'function printReportUi(){',
    '\n\nasync function loadUsers(){', newPrintReport, 'printReportUi');

  backup(codePath);
  backup(htmlPath);
  fs.writeFileSync(codePath, code, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log('\nBERHASIL: Code.gs dan index.html sudah diperbarui.');
  console.log('Periksa dengan: git diff --check && git diff --stat');
} catch (err) {
  console.error('\nGAGAL: ' + err.message);
  console.error('File tidak ditulis jika pola kode tidak cocok.');
  process.exit(2);
}
