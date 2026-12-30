const STORAGE_KEYS={addedRecords:'dgai_added_records_v1',importedRecords:'dgai_imported_records_v1',analyzerHistory:'dgai_analyzer_history_v1',completedLessons:'dgai_completed_lessons_v1',checkedTips:'dgai_checked_tips_v1',bestQuiz:'dgai_best_quiz_v1',privacyMode:'dgai_privacy_mode_v2',lastSyncedAt:'dgai_last_synced_v1'};
const MONTH_NAMES=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const VIEW_META={
  dashboard:{title:'Safety Overview',subtitle:'A clear summary of submitted messages, common warning signs, and online safety insights'},
  analyzer:{title:'Message Checker',subtitle:'Paste a suspicious message to spot common warning signs and get safety tips'},
  chatbot:{title:'Safety Assistant',subtitle:'Friendly answers about phishing, scams, passwords, links, and online privacy'},
  learning:{title:'Learning Center',subtitle:'Short lessons, practical checklists, and a quick safety quiz'},
  data:{title:'Threat Records',subtitle:'Browse, search, filter, import, and export submitted records'},
  reports:{title:'Safety Reports',subtitle:'Clean, ready-to-print summaries of message checks and recommendations'},
  overview:{title:'Data Quality & Project Guide',subtitle:'Project goals, data cleaning notes, and privacy safeguards'}
};
function loadStore(k,fb){try{const r=localStorage.getItem(k);return r?JSON.parse(r):fb}catch{return fb}}
function saveStore(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const state={
  activeView:'dashboard',riskMode:'estimated',timelineGranularity:'hour',
  privacyMode:loadStore(STORAGE_KEYS.privacyMode,true),
  addedRecords:loadStore(STORAGE_KEYS.addedRecords,[]),
  importedRecords:loadStore(STORAGE_KEYS.importedRecords,null),
  sheetsRecords:null,adminRecords:null,isAdminUnlocked:false,sheetsStatus:'snapshot',
  lastSyncedAt:loadStore(STORAGE_KEYS.lastSyncedAt,null),
  analyzerHistory:loadStore(STORAGE_KEYS.analyzerHistory,[]),
  completedLessons:loadStore(STORAGE_KEYS.completedLessons,[]),
  checkedTips:loadStore(STORAGE_KEYS.checkedTips,[]),
  bestQuiz:loadStore(STORAGE_KEYS.bestQuiz,null),
  lastAnalysis:null,sort:{key:'id',dir:'asc'},reportFilter:'all',selectedReportId:null,
  quiz:{idx:0,score:0,answered:false,finished:false}
};
function isSheetsConfigured(){return typeof DGAI_CONFIG!=='undefined'&&typeof DGAI_CONFIG.SHEETS_API_URL==='string'&&DGAI_CONFIG.SHEETS_API_URL.trim().startsWith('https://')}
function getAllRecords(){
  let base=ORIGINAL_EXCEL_DATA;
  if(state.isAdminUnlocked&&Array.isArray(state.adminRecords))base=state.adminRecords;
  else if(Array.isArray(state.sheetsRecords))base=state.sheetsRecords;
  else if(Array.isArray(state.importedRecords))base=state.importedRecords;
  return [...base,...state.addedRecords].map(rec=>{
    const ms=Date.parse(rec.isoTimestamp)||0;
    if(rec.source==='Analyzer'&&rec.analyzerRiskLevel){
      return {...rec,timestampMs:ms,riskLevel:rec.analyzerRiskLevel,riskScore:rec.analyzerScore,riskBreakdown:rec.analyzerBreakdown||['Scored directly by the Message Checker rules.']};
    }
    const est=estimateRecordRisk(rec);
    return {...rec,timestampMs:ms,riskLevel:est.riskLevel,riskScore:est.score,riskBreakdown:est.breakdown};
  });
}
function updateConnectionUI(status,detailMsg,errorMsg){
  state.sheetsStatus=status;
  const pill=document.getElementById('conn-status-pill'),textEl=document.getElementById('conn-status-text'),detailEl=document.getElementById('conn-status-detail'),lastEl=document.getElementById('conn-last-updated'),errBanner=document.getElementById('connection-error-banner'),errText=document.getElementById('connection-error-text'),refreshBtn=document.getElementById('refresh-data-btn'),refreshIcon=document.getElementById('refresh-btn-icon');
  if(!pill)return;
  pill.className=`conn-pill ${status}`;
  if(status==='connected'){textEl.textContent='Connected';detailEl.textContent=detailMsg||'Live data synced from Google Sheets';errBanner.classList.add('hidden')}
  else if(status==='updating'){textEl.textContent='Updating';detailEl.textContent=detailMsg||'Checking Google Sheets for latest entries…'}
  else if(status==='error'){textEl.textContent='Connection Error';detailEl.textContent=detailMsg||'Showing saved anonymized snapshot';errText.textContent=errorMsg||'Unable to reach Google Sheets right now. Your saved snapshot is still shown below.';errBanner.classList.remove('hidden')}
  else{textEl.textContent='Local Snapshot';detailEl.textContent=detailMsg||'Anonymized project dataset loaded (Google Sheets URL not set yet)';errBanner.classList.add('hidden')}
  lastEl.textContent=state.lastSyncedAt?formatDateDisplay(state.lastSyncedAt):'Not synced yet';
  if(refreshBtn)refreshBtn.disabled=status==='updating';
  if(refreshIcon)refreshIcon.classList.toggle('spin-icon',status==='updating');
}
async function fetchFromGoogleSheets(silent=false){
  if(!isSheetsConfigured()){
    updateConnectionUI('snapshot');
    if(!silent){renderDashboard();if(state.activeView==='data')renderDataTable();showToast('Data refreshed from your local anonymized snapshot. Set your Google Sheets Web App URL in config.js to enable live sync.','info')}
    return false;
  }
  updateConnectionUI('updating','Fetching latest records from Google Sheets…');
  const controller=new AbortController();
  const timeoutId=setTimeout(()=>controller.abort(),(DGAI_CONFIG.FETCH_TIMEOUT_MS||12000));
  try{
    const url=`${DGAI_CONFIG.SHEETS_API_URL.trim()}?action=public&_=${Date.now()}`;
    const res=await fetch(url,{method:'GET',signal:controller.signal});
    clearTimeout(timeoutId);
    if(!res.ok)throw new Error(`HTTP ${res.status}`);
    const data=await res.json();
    if(!data||!data.ok||!Array.isArray(data.records))throw new Error((data&&data.error)||'Invalid response from Google Sheets backend.');
    state.sheetsRecords=data.records;
    state.lastSyncedAt=data.updatedAt||new Date().toISOString();
    saveStore(STORAGE_KEYS.lastSyncedAt,state.lastSyncedAt);
    state.addedRecords=state.addedRecords.filter(loc=>!data.records.some(rem=>rem.regNo&&loc.regNo&&rem.regNo===loc.regNo));
    saveStore(STORAGE_KEYS.addedRecords,state.addedRecords);
    updateConnectionUI('connected',`Live sync active • ${data.records.length} records`);
    populateDataFilters();syncCounts();renderDashboard();
    if(state.activeView==='data')renderDataTable();
    if(state.activeView==='reports')renderReportsView();
    if(!silent)showToast(`Synced ${data.records.length} records from Google Sheets.`,'success');
    return true;
  }catch(err){
    clearTimeout(timeoutId);
    const msg=err.name==='AbortError'?'Google Sheets request timed out. Please try Refresh Data again.':`Could not connect to Google Sheets (${err.message}). Showing your anonymized snapshot.`;
    updateConnectionUI('error','Fallback snapshot active',msg);
    if(!silent)showToast('Connection error — showing saved snapshot.','error');
    return false;
  }
}
async function saveRecordToGoogleSheets(payload){
  if(!isSheetsConfigured())return {live:false,ok:false,reason:'not_configured'};
  updateConnectionUI('updating','Saving message to Google Sheets…');
  try{
    const res=await fetch(DGAI_CONFIG.SHEETS_API_URL.trim(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload)});
    const data=await res.json();
    if(!data||!data.ok){updateConnectionUI('connected',state.sheetsRecords?`Live sync active • ${state.sheetsRecords.length} records`:'Live sync active');return {live:true,ok:false,duplicate:!!data.duplicate,error:(data&&data.error)||'Backend rejected submission.'}}
    if(Array.isArray(data.records)){state.sheetsRecords=data.records;state.lastSyncedAt=data.updatedAt||new Date().toISOString();saveStore(STORAGE_KEYS.lastSyncedAt,state.lastSyncedAt)}
    updateConnectionUI('connected',`Live sync active • ${data.totalRecords} records`);
    populateDataFilters();syncCounts();renderDashboard();
    if(state.activeView==='data')renderDataTable();
    return {live:true,ok:true,totalRecords:data.totalRecords};
  }catch(err){
    updateConnectionUI('error','Save failed','Could not save to Google Sheets right now. Please try again.');
    return {live:true,ok:false,error:err.message};
  }
}
function initAdminControls(){
  const unlockBtn=document.getElementById('admin-unlock-btn'),lockBtn=document.getElementById('admin-lock-btn'),tokenInput=document.getElementById('admin-token-input'),titleEl=document.getElementById('admin-status-title'),descEl=document.getElementById('admin-status-desc');
  if(!unlockBtn||!lockBtn)return;
  unlockBtn.addEventListener('click',async()=>{
    const token=tokenInput.value.trim();
    if(!isSheetsConfigured()){showToast('Admin unlock requires a live Google Sheets backend connection.','info');return}
    if(!token){showToast('Enter your administrator access key first.','warning');tokenInput.focus();return}
    unlockBtn.disabled=true;unlockBtn.textContent='Checking…';
    try{
      const url=`${DGAI_CONFIG.SHEETS_API_URL.trim()}?action=admin&token=${encodeURIComponent(token)}&_=${Date.now()}`;
      const res=await fetch(url);const data=await res.json();
      if(!data||!data.ok||!Array.isArray(data.records))throw new Error((data&&data.error)||'Invalid administrator key.');
      state.isAdminUnlocked=true;state.adminRecords=data.records;state.privacyMode=false;
      document.getElementById('privacy-toggle').checked=false;
      tokenInput.value='';tokenInput.classList.add('hidden');unlockBtn.classList.add('hidden');lockBtn.classList.remove('hidden');
      titleEl.innerHTML=`<span class="inline-icon">${getIcon('shieldCheck')}</span> Administrator View Active`;
      descEl.textContent='Full records loaded from Google Sheets for this session only.';
      renderDataTable();showToast('Administrator access granted.','success');
    }catch(err){showToast(err.message||'Access denied.','error')}
    finally{unlockBtn.disabled=false;unlockBtn.textContent='Admin Unlock'}
  });
  lockBtn.addEventListener('click',()=>{
    state.isAdminUnlocked=false;state.adminRecords=null;state.privacyMode=true;
    document.getElementById('privacy-toggle').checked=true;
    tokenInput.classList.remove('hidden');unlockBtn.classList.remove('hidden');lockBtn.classList.add('hidden');
    titleEl.innerHTML=`<span class="inline-icon">${getIcon('lock')}</span> Public Anonymized View`;
    descEl.textContent='Names and student IDs are hidden to protect participant privacy.';
    renderDataTable();renderReportsView();showToast('Locked — returned to public anonymized view.','info');
  });
}
function maskName(name){const c=String(name||'Participant').trim();if(!state.privacyMode||!c.length)return c;if(/^Participant\s+\d+$/i.test(c))return c;if(c.length<=2)return c[0]+'*';return c[0]+'*'.repeat(Math.min(c.length-1,5))}
function maskRegNo(reg){const c=String(reg||'—').trim();if(!state.privacyMode)return c;if(/^STU-\d+$/i.test(c))return 'Hidden';const p=c.split('-');if(p.length>=2)return `${p[0]}-****-${p[p.length-1]}`;return c.length>3?`${c.slice(0,1)}***${c.slice(-1)}`:'***'}
function formatDateOnly(iso,fb){if(!iso)return fb||'—';const d=new Date(iso);if(Number.isNaN(d.getTime()))return fb||iso;return `${String(d.getDate()).padStart(2,'0')} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`}
function formatDateDisplay(iso,fb){if(!iso)return fb||'—';const d=new Date(iso);if(Number.isNaN(d.getTime()))return fb||iso;return `${formatDateOnly(iso,fb)}, ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`}
function countBy(records,getter){const m=new Map();records.forEach(r=>{const k=String(getter(r)||'Unknown').trim()||'Unknown';m.set(k,(m.get(k)||0)+1)});return Array.from(m.entries()).map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value)}
function riskPillHtml(l){if(l==='High-Risk')return '<span class="pill pill-danger">High-Risk</span>';if(l==='Suspicious')return '<span class="pill pill-warning">Suspicious</span>';if(l==='Low Risk')return '<span class="pill pill-safe">Low Risk</span>';return '<span class="pill pill-white">N/A</span>'}
function showToast(msg,type='info'){const c=document.getElementById('toast-container');if(!c)return;const el=document.createElement('div');el.className=`toast ${type}`;const ic=type==='success'?'checkCircle':type==='error'?'shieldAlert':type==='warning'?'alertTriangle':'info';el.innerHTML=`<span class="inline-icon">${getIcon(ic)}</span><span>${escapeHtml(msg)}</span>`;c.appendChild(el);setTimeout(()=>{el.style.opacity='0';el.style.transform='translateX(20px)';el.style.transition='all 0.25s ease';setTimeout(()=>el.remove(),260)},3200)}
function switchView(viewId){
  if(!VIEW_META[viewId])return;state.activeView=viewId;
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.getAttribute('data-view')===viewId));
  document.querySelectorAll('.view').forEach(s=>s.classList.toggle('active',s.id===`view-${viewId}`));
  document.getElementById('page-title').textContent=VIEW_META[viewId].title;
  document.getElementById('page-subtitle').textContent=VIEW_META[viewId].subtitle;
  closeMobileSidebar();
  if(viewId==='dashboard')renderDashboard();
  if(viewId==='data')renderDataTable();
  if(viewId==='reports')renderReportsView();
  if(viewId==='learning')updateLearningProgress();
  if(viewId==='analyzer')renderAnalyzerHistory();
  window.scrollTo({top:0,behavior:'smooth'});
}
function closeMobileSidebar(){document.getElementById('sidebar').classList.remove('open');document.getElementById('sidebar-backdrop').classList.remove('show')}
function syncCounts(){
  const total=getAllRecords().length;
  const srcLabel=state.sheetsRecords?'Google Sheets':state.importedRecords?'Imported CSV':'Survey Data';
  document.getElementById('sidebar-record-count').textContent=total;
  document.getElementById('nav-data-count').textContent=total;
  document.getElementById('topbar-count').textContent=total;
  const topSrc=document.getElementById('topbar-source-label');if(topSrc)topSrc.textContent=srcLabel;
  const bannerSrc=document.getElementById('banner-source-name');
  if(bannerSrc){const b=state.sheetsRecords?'Google Sheets (live)':state.importedRecords?'your imported CSV file':'the project dataset';bannerSrc.textContent=state.addedRecords.length?`${b} (plus ${state.addedRecords.length} local)`:b}
  document.querySelectorAll('.total-n').forEach(el=>{el.textContent=total});
}
function renderDashboard(){
  syncCounts();
  const records=getAllRecords(),total=records.length;
  const lowCount=records.filter(r=>r.riskLevel==='Low Risk').length;
  const suspCount=records.filter(r=>r.riskLevel==='Suspicious').length;
  const highCount=records.filter(r=>r.riskLevel==='High-Risk').length;
  const urlYes=records.filter(r=>r.hasUrl==='Yes').length;
  const urlMaybe=records.filter(r=>r.hasUrl==='Maybe').length;
  const unknownSender=records.filter(r=>r.sender==='Unknown').length;
  const needAwareness=records.filter(r=>r.needsAwareness==='Yes').length;
  const shareInfo=records.filter(r=>r.requestedAction==='Share personal information').length;
  const pct=n=>total?((n/total)*100).toFixed(1):'0.0';
  const isStrict=state.riskMode==='strict';
  document.getElementById('dashboard-kpis').innerHTML=`
    <div class="kpi-card" style="--accent:#29B6D1;--accent-bg:rgba(41,182,209,0.16);"><div class="kpi-top"><span class="kpi-label">Total Messages Analyzed</span><span class="kpi-icon">${getIcon('barChart')}</span></div><div class="kpi-value">${total}</div><div class="kpi-foot"><span>${state.sheetsRecords?'Google Sheets live':state.importedRecords?'Imported CSV':'Survey dataset'}${state.addedRecords.length?` + ${state.addedRecords.length} local`:''}</span><span class="pill pill-blue">Verified</span></div></div>
    <div class="kpi-card" style="--accent:#38B88A;--accent-bg:rgba(56,184,138,0.18);"><div class="kpi-top"><span class="kpi-label">Safe Messages</span><span class="kpi-icon">${getIcon('shieldCheck')}</span></div><div class="kpi-value ${isStrict?'na-value':''}">${isStrict?'Not Included':lowCount}</div><div class="kpi-foot"><span>${isStrict?'Not in original survey':`${pct(lowCount)}% of submissions`}</span><span class="pill ${isStrict?'pill-white':'pill-safe'}">${isStrict?'Original Data':'Estimated'}</span></div></div>
    <div class="kpi-card" style="--accent:#F3B84B;--accent-bg:rgba(243,184,75,0.18);"><div class="kpi-top"><span class="kpi-label">Suspicious Messages</span><span class="kpi-icon">${getIcon('alertTriangle')}</span></div><div class="kpi-value ${isStrict?'na-value':''}">${isStrict?'Not Included':suspCount}</div><div class="kpi-foot"><span>${isStrict?'Switch to Estimated Risk':`${pct(suspCount)}% • Worth verifying`}</span><span class="pill ${isStrict?'pill-white':'pill-warning'}">${isStrict?'Original Data':'Estimated'}</span></div></div>
    <div class="kpi-card" style="--accent:#E56B72;--accent-bg:rgba(229,107,114,0.2);"><div class="kpi-top"><span class="kpi-label">High-Risk Messages</span><span class="kpi-icon">${getIcon('shieldAlert')}</span></div><div class="kpi-value ${isStrict?'na-value':''}">${isStrict?'Not Included':highCount}</div><div class="kpi-foot"><span>${isStrict?'Switch to Estimated Risk':`${pct(highCount)}% • Strong red flags`}</span><span class="pill ${isStrict?'pill-white':'pill-danger'}">${isStrict?'Original Data':'Estimated'}</span></div></div>`;
  document.getElementById('dashboard-mini-kpis').innerHTML=`
    <div class="mini-kpi"><div class="mini-kpi-icon">${getIcon('link')}</div><div><div class="mini-kpi-val">${urlYes} <small style="font-size:0.75rem;color:#9eb9d2;font-weight:500;">(+${urlMaybe} maybe)</small></div><div class="mini-kpi-lbl">Contain Clickable Links (${pct(urlYes)}%)</div></div></div>
    <div class="mini-kpi"><div class="mini-kpi-icon">${getIcon('userX')}</div><div><div class="mini-kpi-val">${unknownSender}</div><div class="mini-kpi-lbl">Unknown Senders (${pct(unknownSender)}%)</div></div></div>
    <div class="mini-kpi"><div class="mini-kpi-icon">${getIcon('lock')}</div><div><div class="mini-kpi-val">${shareInfo}</div><div class="mini-kpi-lbl">Ask for Personal Info (${pct(shareInfo)}%)</div></div></div>
    <div class="mini-kpi"><div class="mini-kpi-icon">${getIcon('graduationCap')}</div><div><div class="mini-kpi-val">${needAwareness}</div><div class="mini-kpi-lbl">Need Awareness (${pct(needAwareness)}%)</div></div></div>`;
  const riskBadge=document.getElementById('risk-chart-badge'),riskSubtitle=document.getElementById('risk-chart-subtitle'),riskBarBadge=document.getElementById('risk-bar-badge'),riskBarSubtitle=document.getElementById('risk-bar-subtitle'),riskNote=document.getElementById('note-risk-distribution'),riskBarNote=document.getElementById('note-risk-comparison');
  if(isStrict){
    riskBadge.textContent='Missing Column';riskBadge.className='pill pill-warning';riskSubtitle.textContent='Add a Risk Level column in Google Sheets to plot raw labels';
    const mh=`<div class="empty-state" style="padding:1.4rem;"><div class="empty-icon">${getIcon('helpCircle')}</div><h3>Risk Level Column Not Found</h3><p>To display unestimated risk labels directly from Google Sheets, add a <strong>Risk Level</strong> column (Safe / Suspicious / High-Risk). Or switch to <strong>Estimated Risk</strong> above to compute them transparently from warning indicators.</p></div>`;
    document.getElementById('chart-risk-distribution').innerHTML=mh;document.getElementById('chart-risk-comparison').innerHTML=mh;
    if(riskBarBadge){riskBarBadge.textContent='Missing Column';riskBarBadge.className='pill pill-warning'}
    if(riskBarSubtitle)riskBarSubtitle.textContent='Waiting for Risk Level column in spreadsheet';
    if(riskNote)riskNote.textContent='No values were invented — switch to Estimated Risk to view rule-based risk categories.';
    if(riskBarNote)riskBarNote.textContent='No values were invented — a Risk Level column is required for raw comparison.';
  }else{
    riskBadge.textContent='Estimated';riskBadge.className='pill pill-blue';riskSubtitle.textContent='Safe, suspicious, and high-risk messages';
    const ri=[{label:'Safe',value:lowCount,color:'#38B88A'},{label:'Suspicious',value:suspCount,color:'#F3B84B'},{label:'High-Risk',value:highCount,color:'#E56B72'}];
    renderRadialChart('chart-risk-distribution',ri,{donut:true,size:195,centerValue:total,centerLabel:'Messages'});
    renderVerticalBarChart('chart-risk-comparison',ri);
    if(riskBarBadge){riskBarBadge.textContent='Estimated';riskBarBadge.className='pill pill-blue'}
    if(riskBarSubtitle)riskBarSubtitle.textContent='Side-by-side comparison of Safe, Suspicious, and High-Risk';
    if(riskNote)riskNote.textContent=`Out of ${total} messages, ${highCount} (${pct(highCount)}%) are high-risk, ${suspCount} (${pct(suspCount)}%) are suspicious, and ${lowCount} (${pct(lowCount)}%) are safe. Results are rule-based indications, not proof of fraud.`;
    if(riskBarNote)riskBarNote.textContent=`High-Risk messages represent ${pct(highCount)}% of the current dataset. Always verify unexpected alerts through official channels.`;
  }
  const categories=countBy(records,r=>r.category).map((it,i)=>({...it,color:['#29B6D1','#56c7dd','#6ea8fe','#F3B84B','#38B88A'][i%5]}));
  renderRadialChart('chart-category-distribution',categories,{donut:false,size:195});
  const catNote=document.getElementById('note-category-distribution');if(catNote&&categories.length)catNote.textContent=`Largest category: ${categories[0].label} (${categories[0].value} messages, ${pct(categories[0].value)}%).`;
  const ps={'Did not receive any such message':'No Msg','Social Media':'Social','WhatsApp':'WhatsApp','Website':'Website','Email':'Email','SMS':'SMS'};
  const platforms=countBy(records,r=>r.platform).map((it,i)=>({...it,shortLabel:ps[it.label]||it.label.slice(0,10),color:['#29B6D1','#56c7dd','#6ea8fe','#38B88A','#F3B84B','#7b93ad'][i%6]}));
  renderVerticalBarChart('chart-platform-distribution',platforms);
  const platNote=document.getElementById('note-platform-distribution');if(platNote&&platforms.length)platNote.textContent=`Most messages were reported on ${platforms[0].label} (${platforms[0].value}, ${pct(platforms[0].value)}%).`;
  const warningSigns=countBy(records,r=>r.warningSign).map((it,i)=>({...it,color:['#E56B72','#F3B84B','#29B6D1','#6ea8fe','#38B88A','#56c7dd'][i%6]}));
  renderHorizontalBars('chart-warning-signs',warningSigns,{denominator:total});
  const warnNote=document.getElementById('note-warning-signs');if(warnNote&&warningSigns.length)warnNote.textContent=`Most frequent warning sign: ${warningSigns[0].label} (${warningSigns[0].value} of ${total}, ${pct(warningSigns[0].value)}%).`;
  renderTimelineChart(records);
  const db=countBy(records.filter(r=>r.isoTimestamp),r=>formatDateOnly(r.isoTimestamp,r.rawTimestamp));
  const tn=document.getElementById('note-timeline');if(tn&&db.length)tn.textContent=`Submissions across ${db.length} day${db.length>1?'s':''}: ${db.slice(0,4).map(d=>`${d.label} (${d.value})`).join(', ')}.`;
  const sc={Unknown:'#E56B72',Known:'#38B88A','Not sure':'#F3B84B'};
  const senders=countBy(records,r=>r.sender).map(it=>({...it,color:sc[it.label]||'#29B6D1'}));
  renderRadialChart('chart-sender',senders,{donut:true,size:175,centerValue:total,centerLabel:'Senders'});
  const sn=document.getElementById('note-sender');if(sn)sn.textContent=`${unknownSender} of ${total} messages (${pct(unknownSender)}%) came from unknown senders — always verify before replying.`;
  const am=[{label:'Click a link',color:'#29B6D1'},{label:'Share personal information',color:'#E56B72'},{label:'Claim a reward',color:'#F3B84B'},{label:'Make a payment',color:'#6ea8fe'}];
  const ac=am.map(a=>({label:a.label,value:records.filter(r=>r.requestedAction===a.label).length,color:a.color}));
  const ay=total?((needAwareness/total)*100).toFixed(1):'0.0',an=total?(((total-needAwareness)/total)*100).toFixed(1):'0.0';
  renderHorizontalBars('chart-actions-awareness',ac,{denominator:total,extraHtml:`<div class="awareness-split"><div class="hbar-top"><span class="hbar-name">Interested in online safety tips?</span><span class="hbar-stat">${ay}% Yes</span></div><div class="awareness-bar" title="Yes: ${needAwareness} (${ay}%) | No: ${total-needAwareness} (${an}%)"><div class="awareness-yes" style="width:${ay}%"></div><div class="awareness-no" style="width:${an}%"></div></div><div class="awareness-labels"><span><strong style="color:#29B6D1">${needAwareness}</strong> Yes (${ay}%)</span><span><strong>${total-needAwareness}</strong> No (${an}%)</span></div></div>`});
  const actn=document.getElementById('note-actions-awareness');if(actn)actn.textContent=`${ay}% (${needAwareness} of ${total}) expressed interest in learning more about recognizing online scams.`;
}
function renderTimelineChart(records){
  const b=new Map();
  records.forEach(r=>{
    const d=new Date(r.isoTimestamp);if(Number.isNaN(d.getTime()))return;
    const dl=formatDateOnly(r.isoTimestamp,r.rawTimestamp);
    let key,label,shortLabel;
    if(state.timelineGranularity==='day'){key=r.isoTimestamp.slice(0,10);label=dl;shortLabel=dl}
    else{const hr=String(d.getHours()).padStart(2,'0');key=`${r.isoTimestamp.slice(0,10)}T${hr}`;label=`${dl}, ${hr}:00`;shortLabel=`${String(d.getDate()).padStart(2,'0')} ${MONTH_NAMES[d.getMonth()]} ${hr}h`}
    if(!b.has(key))b.set(key,{key,label,shortLabel,value:0});
    b.get(key).value+=1;
  });
  renderLineChart('chart-timeline',Array.from(b.values()).sort((a,b)=>a.key.localeCompare(b.key)));
}

function initAnalyzer(){
  const pw=document.getElementById('analyzer-presets');
  pw.innerHTML=ANALYZER_PRESETS.map((p,i)=>`<button class="chip-btn" data-preset="${i}">${escapeHtml(p.label)}</button>`).join('');
  pw.querySelectorAll('button[data-preset]').forEach(btn=>btn.addEventListener('click',()=>{
    const p=ANALYZER_PRESETS[Number(btn.getAttribute('data-preset'))];
    document.getElementById('analyzer-text').value=p.text;
    document.getElementById('analyzer-platform').value=p.platform;
    document.getElementById('analyzer-sender').value=p.sender;
    updateAnalyzerCharCount();runAnalyzer();
  }));
  const ta=document.getElementById('analyzer-text');
  ta.addEventListener('input',updateAnalyzerCharCount);
  document.getElementById('analyze-btn').addEventListener('click',runAnalyzer);
  document.getElementById('analyzer-clear-btn').addEventListener('click',()=>{ta.value='';updateAnalyzerCharCount();document.getElementById('analyzer-empty-state').classList.remove('hidden');document.getElementById('analyzer-output').classList.add('hidden');state.lastAnalysis=null});
  document.getElementById('clear-history-btn').addEventListener('click',()=>{state.analyzerHistory=[];saveStore(STORAGE_KEYS.analyzerHistory,[]);renderAnalyzerHistory();showToast('Analyzer session history cleared.','info')});
  renderAnalyzerHistory();
}
function updateAnalyzerCharCount(){const t=document.getElementById('analyzer-text').value;document.getElementById('analyzer-char-count').textContent=`${t.length} characters`;document.getElementById('analyzer-sensitive-warning').classList.toggle('hidden',!detectSensitiveDataWarning(t))}
function runAnalyzer(){
  const text=document.getElementById('analyzer-text').value.trim();
  if(!text){showToast('Please paste or enter a message before analyzing.','warning');document.getElementById('analyzer-text').focus();return}
  const result=analyzeMessage(text,document.getElementById('analyzer-platform').value,document.getElementById('analyzer-sender').value);
  state.lastAnalysis=result;
  state.analyzerHistory=[result,...state.analyzerHistory.filter(h=>h.id!==result.id)].slice(0,15);
  saveStore(STORAGE_KEYS.analyzerHistory,state.analyzerHistory);
  renderAnalyzerResult(result);renderAnalyzerHistory();
  showToast(`Analysis complete: ${result.riskLevel} (score ${result.score})`,result.riskClass==='high'?'warning':'success');
}
function renderAnalyzerResult(res){
  document.getElementById('analyzer-empty-state').classList.add('hidden');
  const out=document.getElementById('analyzer-output');out.classList.remove('hidden');
  const sc=res.riskClass==='high'?'#E56B72':res.riskClass==='suspicious'?'#F3B84B':'#38B88A';
  const ih=res.indicators.length?res.indicators.map(ind=>`<div class="indicator-item"><div><strong>${escapeHtml(ind.label)}</strong><small>${escapeHtml(ind.description)}</small><div style="margin-top:0.3rem;display:flex;flex-wrap:wrap;gap:0.3rem;">${ind.matches.map(m=>`<span class="pill ${ind.severity==='high'?'pill-danger':'pill-warning'} mono">${escapeHtml(m)}</span>`).join('')}</div></div><span class="pill pill-white">+${ind.weight} pts</span></div>`).join(''):'<div class="indicator-item"><div><strong>No major rule triggers matched</strong><small>Remember: sophisticated scams may still avoid basic keywords. Always verify independently.</small></div></div>';
  out.innerHTML=`<div class="risk-banner ${res.riskClass}"><div><span class="pill ${res.riskClass==='high'?'pill-danger':res.riskClass==='suspicious'?'pill-warning':'pill-safe'}">Rule-Based Indication (Not Proof)</span><div class="risk-banner-title">${escapeHtml(res.riskLevel)}</div><div style="font-size:0.82rem;color:#dce8f7;">Suggested Category: <strong>${escapeHtml(res.suggestedCategory)}</strong></div></div><div class="risk-score-dial"><div class="risk-score-num" style="color:${sc}">${res.score}</div><div class="risk-score-lbl">Risk Score</div></div></div><p style="margin:0 0 0.7rem;font-size:0.84rem;color:var(--text-secondary);">${escapeHtml(res.riskSummary)}</p><div class="result-subhead">Highlighted Message Preview</div><div class="highlighted-message-box">${res.highlightedHtml}</div><div class="result-subhead">Detected Warning Indicators (${res.indicators.length})</div><div class="indicator-list">${ih}</div><div class="result-subhead">Safety Recommendations</div><ul class="rec-list">${res.recommendations.map(r=>`<li>${escapeHtml(r)}</li>`).join('')}</ul><div class="disclaimer-strip"><span class="inline-icon">${getIcon('info')}</span><span>This result is an <strong>educational indication</strong> generated by simple rules, not proof that the message is fraudulent or safe.</span></div><div class="result-action-row"><button class="btn btn-primary btn-sm" id="save-analysis-to-data"><span class="inline-icon">${getIcon('database')}</span><span>Save to Threat Data</span></button><button class="btn btn-outline btn-sm" id="open-analysis-report"><span class="inline-icon">${getIcon('fileText')}</span><span>View Safety Report</span></button></div>`;
  const saveBtn=document.getElementById('save-analysis-to-data');
  const alreadySaved=state.addedRecords.some(r=>r.regNo===res.id)||(state.sheetsRecords||[]).some(r=>r.regNo===res.id);
  if(alreadySaved){saveBtn.disabled=true;saveBtn.innerHTML=`<span class="inline-icon">${getIcon('checkCircle')}</span><span>Saved</span>`}
  saveBtn.addEventListener('click',async()=>{
    if(saveBtn.disabled)return;
    saveBtn.disabled=true;saveBtn.innerHTML=`<span class="inline-icon spin-icon">${getIcon('rotateCcw')}</span><span>Saving…</span>`;
    const lr=await saveRecordToGoogleSheets({requestId:res.id,category:res.suggestedCategory,platform:res.platform,hasUrl:res.hasUrl,sender:res.sender,warningSign:res.primaryWarningSign,requestedAction:res.requestedAction,needsAwareness:'Yes',reason:res.text.slice(0,1200)});
    if(lr.live){
      if(lr.ok){saveBtn.innerHTML=`<span class="inline-icon">${getIcon('checkCircle')}</span><span>Saved to Google Sheets</span>`;showToast('Saved to Google Sheets! Dashboard statistics updated.','success')}
      else if(lr.duplicate){saveBtn.innerHTML=`<span class="inline-icon">${getIcon('checkCircle')}</span><span>Already Saved</span>`;showToast(lr.error||'Duplicate submission prevented.','warning')}
      else{saveBtn.disabled=false;saveBtn.innerHTML=`<span class="inline-icon">${getIcon('database')}</span><span>Retry Save</span>`;showToast(lr.error||'Could not save to Google Sheets.','error')}
      return;
    }
    const newId=Math.max(0,...getAllRecords().map(r=>r.id))+1;
    state.addedRecords.push({id:newId,rawTimestamp:new Date().toLocaleString('en-GB'),isoTimestamp:res.timestamp,respondent:`Participant ${String(newId).padStart(2,'0')}`,regNo:res.id,category:res.suggestedCategory,platform:res.platform,hasUrl:res.hasUrl,sender:res.sender,warningSign:res.primaryWarningSign,requestedAction:res.requestedAction,needsAwareness:'Yes',reason:res.text.slice(0,240),source:'Analyzer',analyzerRiskLevel:res.riskLevel,analyzerScore:res.score,analyzerBreakdown:res.indicators.map(i=>`${i.label} (+${i.weight} pts)`)});
    saveStore(STORAGE_KEYS.addedRecords,state.addedRecords);
    populateDataFilters();syncCounts();renderDashboard();
    saveBtn.innerHTML=`<span class="inline-icon">${getIcon('checkCircle')}</span><span>Saved Locally (#${newId})</span>`;
    showToast(`Saved locally as Record #${newId}. Connect Google Sheets to save online.`,'info');
  });
  document.getElementById('open-analysis-report').addEventListener('click',()=>openReportById(`anl-${res.id}`));
}
function renderAnalyzerHistory(){
  const w=document.getElementById('analyzer-history-list');
  if(!state.analyzerHistory.length){w.innerHTML='<p class="muted-note" style="margin:0;">No messages checked yet during this session.</p>';return}
  w.innerHTML=state.analyzerHistory.map(h=>`<div class="history-item"><div style="display:flex;align-items:center;gap:0.55rem;">${riskPillHtml(h.riskLevel)}<span class="mono muted-note">Score ${h.score}</span></div><div class="history-snippet" title="${escapeHtml(h.text)}">${escapeHtml(h.text)}</div><div style="display:flex;gap:0.4rem;"><button class="btn btn-outline btn-sm" data-hist-load="${h.id}">View</button><button class="btn btn-ghost btn-sm" data-hist-report="${h.id}">Report</button></div></div>`).join('');
  w.querySelectorAll('button[data-hist-load]').forEach(btn=>btn.addEventListener('click',()=>{const h=state.analyzerHistory.find(x=>x.id===btn.getAttribute('data-hist-load'));if(!h)return;document.getElementById('analyzer-text').value=h.text;document.getElementById('analyzer-platform').value=h.platform;document.getElementById('analyzer-sender').value=h.sender;updateAnalyzerCharCount();renderAnalyzerResult(h)}));
  w.querySelectorAll('button[data-hist-report]').forEach(btn=>btn.addEventListener('click',()=>openReportById(`anl-${btn.getAttribute('data-hist-report')}`)));
}
function initChatbot(){
  const tw=document.getElementById('chatbot-topics');
  tw.innerHTML=CHATBOT_KB.map(t=>`<button class="topic-btn" data-kb-id="${t.id}"><span>${escapeHtml(t.title)}</span><span class="inline-icon">${getIcon('arrowRight')}</span></button>`).join('');
  tw.querySelectorAll('button[data-kb-id]').forEach(btn=>btn.addEventListener('click',()=>{const t=CHATBOT_KB.find(x=>x.id===btn.getAttribute('data-kb-id'));if(t)sendChatMessage(t.title)}));
  const qp=['How can I identify a phishing message?','How do I protect my passwords?','How can I recognize a fake website?','What should I do if I receive a suspicious link?','How can I protect my personal information online?'];
  const qw=document.getElementById('chat-quick-prompts');
  qw.innerHTML=qp.map(q=>`<button class="chip-btn" data-qp="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join('');
  qw.querySelectorAll('button[data-qp]').forEach(btn=>btn.addEventListener('click',()=>sendChatMessage(btn.getAttribute('data-qp'))));
  document.getElementById('chat-form').addEventListener('submit',e=>{e.preventDefault();const inp=document.getElementById('chat-input');const q=inp.value.trim();if(!q)return;inp.value='';sendChatMessage(q)});
  document.getElementById('chatbot-clear-btn').addEventListener('click',()=>{document.getElementById('chat-messages').innerHTML='';addBotGreeting()});
  addBotGreeting();
}
function addBotGreeting(){appendBotBubble('Hello! I\'m your <strong>Digital Safety Assistant</strong>. Ask me anything about phishing, online scams, password protection or staying safe online.',[],['How can I identify a phishing message?','How do I protect my passwords?','How can I recognize a fake website?'])}
function appendUserBubble(t){const b=document.getElementById('chat-messages'),d=document.createElement('div');d.className='chat-bubble user';d.textContent=t;b.appendChild(d);b.scrollTop=b.scrollHeight}
function appendBotBubble(ht,bu=[],fu=[]){
  const b=document.getElementById('chat-messages'),d=document.createElement('div');d.className='chat-bubble bot';
  let inner=`<div>${ht}</div>`;if(bu&&bu.length)inner+=`<ul>${bu.map(x=>`<li>${x}</li>`).join('')}</ul>`;if(fu&&fu.length)inner+=`<div class="chat-followups">${fu.map(f=>`<button class="chip-btn" data-follow="${escapeHtml(f)}">${escapeHtml(f)}</button>`).join('')}</div>`;
  d.innerHTML=inner;d.querySelectorAll('button[data-follow]').forEach(btn=>btn.addEventListener('click',()=>sendChatMessage(btn.getAttribute('data-follow'))));b.appendChild(d);b.scrollTop=b.scrollHeight;
}
function sendChatMessage(text){appendUserBubble(text);const b=document.getElementById('chat-messages'),t=document.createElement('div');t.className='chat-bubble bot';t.innerHTML='<div class="typing-dots"><span></span><span></span><span></span></div>';b.appendChild(t);b.scrollTop=b.scrollHeight;setTimeout(()=>{t.remove();const r=matchChatbotKnowledge(text);appendBotBubble(r.answer,r.bullets,r.followUps)},420)}
function matchChatbotKnowledge(query){
  const q=query.toLowerCase().trim();
  if(/^(hi|hello|hey|assalam|salam|good\s*(morning|afternoon|evening))\b/.test(q))return {answer:'Assalam-o-Alaikum & welcome! How can I help you stay safe online today?',bullets:['Ask about <strong>phishing</strong>, <strong>suspicious links</strong>, <strong>password safety</strong>, or <strong>privacy</strong>.'],followUps:['How can I identify a phishing message?','Safe internet usage','About Digital Guardian AI']};
  let best=null,bs=0;CHATBOT_KB.forEach(e=>{let s=0;if(q.includes(e.title.toLowerCase()))s+=5;e.keywords.forEach(k=>{if(q.includes(k))s+=k.includes(' ')?3:2});if(s>bs){bs=s;best=e}});
  if(best&&bs>=2)return best;
  return {answer:'Try asking about one of these core online safety topics:',bullets:['Phishing attacks & fake account verification','Online scams, prize claims & fake job offers','Strong passwords, OTPs & Two-Factor Authentication (2FA)','Suspicious links, fake websites & privacy protection','What to do if you clicked a scam link'],followUps:['How can I identify a phishing message?','How do I protect my passwords?','How can I recognize a fake website?']};
}
function initLearningCenter(){
  document.querySelectorAll('.subtab').forEach(btn=>btn.addEventListener('click',()=>{const t=btn.getAttribute('data-ltab');document.querySelectorAll('.subtab').forEach(b=>b.classList.toggle('active',b===btn));document.querySelectorAll('.ltab-panel').forEach(p=>p.classList.toggle('active',p.id===`ltab-${t}`))}));
  renderLessons();renderSafetyTips();renderQuiz();updateLearningProgress();
}
function renderLessons(){
  const g=document.getElementById('lessons-grid');
  g.innerHTML=LEARNING_LESSONS.map(l=>{const done=state.completedLessons.includes(l.id);return `<article class="card lesson-card" data-lesson-id="${l.id}"><div class="lesson-top"><div class="lesson-icon">${getIcon(l.icon)}</div>${done?'<span class="pill pill-safe">Completed</span>':`<span class="pill pill-blue">${escapeHtml(l.clo)}</span>`}</div><h3>${escapeHtml(l.title)}</h3><p>${escapeHtml(l.summary)}</p><div class="lesson-meta"><span>${escapeHtml(l.level)} • ${escapeHtml(l.duration)}</span><span style="color:var(--blue-300);font-weight:600;">${done?'Review →':'Read Lesson →'}</span></div></article>`}).join('');
  g.querySelectorAll('article[data-lesson-id]').forEach(c=>c.addEventListener('click',()=>openLessonModal(c.getAttribute('data-lesson-id'))));
}
function openLessonModal(id){
  const l=LEARNING_LESSONS.find(x=>x.id===id);if(!l)return;const done=state.completedLessons.includes(l.id);
  document.getElementById('lesson-modal-title').textContent=l.title;
  document.getElementById('lesson-modal-body').innerHTML=`<div style="display:flex;gap:0.5rem;margin-bottom:1rem;flex-wrap:wrap;"><span class="pill pill-blue">${escapeHtml(l.clo)}</span><span class="pill pill-white">${escapeHtml(l.level)}</span><span class="pill pill-white">${escapeHtml(l.duration)}</span></div>${l.content.map(s=>`<div style="margin-bottom:1.1rem;"><h4 style="margin:0 0 0.35rem;color:var(--blue-300);">${escapeHtml(s.heading)}</h4>${s.text?`<p style="margin:0;color:var(--text-secondary);">${s.text}</p>`:''}${s.list?`<ul class="styled-list" style="margin-top:0.35rem;">${s.list.map(i=>`<li>${escapeHtml(i)}</li>`).join('')}</ul>`:''}</div>`).join('')}`;
  document.getElementById('lesson-modal-footer').innerHTML=`<button class="btn btn-outline" data-close-modal="lesson-modal">Close</button><button class="btn btn-primary" id="mark-lesson-done-btn"><span class="inline-icon">${getIcon('checkCircle')}</span><span>${done?'Completed (Click to Unmark)':'Mark Lesson Completed'}</span></button>`;
  document.getElementById('mark-lesson-done-btn').addEventListener('click',()=>{if(done)state.completedLessons=state.completedLessons.filter(x=>x!==l.id);else{state.completedLessons.push(l.id);showToast(`Completed: ${l.title}`,'success')}saveStore(STORAGE_KEYS.completedLessons,state.completedLessons);renderLessons();updateLearningProgress();closeModal('lesson-modal')});
  bindCloseModalButtons();openModal('lesson-modal');
}
function renderSafetyTips(){
  const w=document.getElementById('tips-container');
  w.innerHTML=SAFETY_TIPS_GROUPS.map((g,gi)=>`<article class="card"><div class="card-header"><div style="display:flex;align-items:center;gap:0.65rem;"><div class="mini-kpi-icon">${getIcon(g.icon)}</div><h3>${escapeHtml(g.title)}</h3></div></div><div>${g.items.map((tip,ti)=>{const tid=`${gi}-${ti}`,ch=state.checkedTips.includes(tid);return `<label class="checklist-item ${ch?'checked':''}"><input type="checkbox" data-tip-id="${tid}" ${ch?'checked':''}/><span>${escapeHtml(tip)}</span></label>`}).join('')}</div></article>`).join('');
  w.querySelectorAll('input[data-tip-id]').forEach(cb=>cb.addEventListener('change',()=>{const id=cb.getAttribute('data-tip-id');if(cb.checked){if(!state.checkedTips.includes(id))state.checkedTips.push(id)}else state.checkedTips=state.checkedTips.filter(x=>x!==id);cb.closest('.checklist-item').classList.toggle('checked',cb.checked);saveStore(STORAGE_KEYS.checkedTips,state.checkedTips)}));
}
function updateLearningProgress(){const d=state.completedLessons.length,t=LEARNING_LESSONS.length;document.getElementById('lessons-progress-text').textContent=`${d} / ${t}`;document.getElementById('lessons-progress-bar').style.width=`${(d/t)*100}%`;document.getElementById('quiz-best-score').textContent=state.bestQuiz!=null?`${state.bestQuiz} / ${QUIZ_QUESTIONS.length}`:'Not taken'}
function renderQuiz(){
  const c=document.getElementById('quiz-container'),qs=state.quiz;
  if(qs.finished){const pct=Math.round((qs.score/QUIZ_QUESTIONS.length)*100),badge=pct>=80?'Cyber Safety Champion!':pct>=60?'Good Awareness — Keep Practicing!':'Review the Lessons & Try Again!';c.innerHTML=`<div class="quiz-summary"><div class="quiz-score-circle">${qs.score}/${QUIZ_QUESTIONS.length}<span>${pct}%</span></div><h3>${badge}</h3><p class="card-desc" style="margin:0.4rem auto 1.25rem;max-width:460px;">You answered ${qs.score} out of ${QUIZ_QUESTIONS.length} cybersecurity awareness questions correctly.</p><button class="btn btn-primary" id="retake-quiz-btn"><span class="inline-icon">${getIcon('rotateCcw')}</span><span>Retake Quiz</span></button></div>`;document.getElementById('retake-quiz-btn').addEventListener('click',()=>{state.quiz={idx:0,score:0,answered:false,finished:false};renderQuiz()});return}
  const it=QUIZ_QUESTIONS[qs.idx],pp=((qs.idx+(qs.answered?1:0))/QUIZ_QUESTIONS.length)*100;
  c.innerHTML=`<div class="quiz-header"><span class="pill pill-blue">Question ${qs.idx+1} of ${QUIZ_QUESTIONS.length}</span><span class="muted-note">Current Score: <strong style="color:#fff">${qs.score}</strong></span></div><div class="progress-bar"><div class="progress-bar-fill" style="width:${pp}%"></div></div><div class="quiz-question">${escapeHtml(it.q)}</div><div class="quiz-options">${it.options.map((o,i)=>`<button class="quiz-option" data-opt="${i}">${escapeHtml(o)}</button>`).join('')}</div><div id="quiz-feedback" class="hidden"></div><div style="display:flex;justify-content:flex-end;margin-top:1.1rem;"><button id="quiz-next-btn" class="btn btn-primary hidden">${qs.idx===QUIZ_QUESTIONS.length-1?'Finish Quiz':'Next Question →'}</button></div>`;
  c.querySelectorAll('button[data-opt]').forEach(btn=>btn.addEventListener('click',()=>{if(state.quiz.answered)return;state.quiz.answered=true;const ch=Number(btn.getAttribute('data-opt')),ok=ch===it.correct;if(ok)state.quiz.score+=1;c.querySelectorAll('button[data-opt]').forEach((b,i)=>{b.disabled=true;if(i===it.correct)b.classList.add('correct');else if(i===ch&&!ok)b.classList.add('wrong')});const fb=document.getElementById('quiz-feedback');fb.className='quiz-feedback';fb.innerHTML=`<strong style="color:${ok?'#8ee5c4':'#f8b1b5'}">${ok?'✓ Correct!':'✗ Not quite.'}</strong> ${escapeHtml(it.explanation)}`;document.getElementById('quiz-next-btn').classList.remove('hidden')}));
  document.getElementById('quiz-next-btn').addEventListener('click',()=>{if(state.quiz.idx<QUIZ_QUESTIONS.length-1){state.quiz.idx+=1;state.quiz.answered=false}else{state.quiz.finished=true;if(state.bestQuiz==null||state.quiz.score>state.bestQuiz){state.bestQuiz=state.quiz.score;saveStore(STORAGE_KEYS.bestQuiz,state.bestQuiz);updateLearningProgress()}showToast(`Quiz finished! Score: ${state.quiz.score}/${QUIZ_QUESTIONS.length}`,'success')}renderQuiz()});
}
function initDataManagement(){
  populateDataFilters();
  ['data-search','filter-category','filter-platform','filter-risk','filter-sender'].forEach(id=>{const el=document.getElementById(id);el.addEventListener(id==='data-search'?'input':'change',renderDataTable)});
  document.getElementById('clear-filters-btn').addEventListener('click',()=>{document.getElementById('data-search').value='';document.getElementById('filter-category').value='ALL';document.getElementById('filter-platform').value='ALL';document.getElementById('filter-risk').value='ALL';document.getElementById('filter-sender').value='ALL';renderDataTable()});
  document.querySelectorAll('#threat-data-table th[data-sort]').forEach(th=>th.addEventListener('click',()=>{const k=th.getAttribute('data-sort');if(state.sort.key===k)state.sort.dir=state.sort.dir==='asc'?'desc':'asc';else{state.sort.key=k;state.sort.dir='asc'}renderDataTable()}));
  document.getElementById('add-record-btn').addEventListener('click',()=>openModal('add-record-modal'));
  document.getElementById('add-record-form').addEventListener('submit',e=>{
    e.preventDefault();const newId=Math.max(0,...getAllRecords().map(r=>r.id))+1,now=new Date();
    state.addedRecords.push({id:newId,rawTimestamp:now.toLocaleString('en-GB'),isoTimestamp:now.toISOString(),respondent:document.getElementById('new-respondent').value.trim(),regNo:document.getElementById('new-regno').value.trim(),category:document.getElementById('new-category').value,platform:document.getElementById('new-platform').value,hasUrl:document.getElementById('new-url').value,sender:document.getElementById('new-sender').value,warningSign:document.getElementById('new-warning').value,requestedAction:document.getElementById('new-action').value,needsAwareness:document.getElementById('new-awareness').value,reason:document.getElementById('new-reason').value.trim(),source:'Added'});
    saveStore(STORAGE_KEYS.addedRecords,state.addedRecords);e.target.reset();closeModal('add-record-modal');populateDataFilters();syncCounts();renderDataTable();renderDashboard();showToast(`Record #${newId} added and dashboard updated!`,'success');
  });
  document.getElementById('export-csv-btn').addEventListener('click',exportDatasetCsv);
  document.getElementById('csv-import-input').addEventListener('change',handleCsvImport);
  document.getElementById('reset-data-btn').addEventListener('click',()=>{if(!confirm('Restore the exact 22 original survey records? This will clear locally added or imported records.'))return;state.addedRecords=[];state.importedRecords=null;saveStore(STORAGE_KEYS.addedRecords,[]);saveStore(STORAGE_KEYS.importedRecords,null);populateDataFilters();syncCounts();renderDataTable();renderDashboard();showToast('Restored original 22 anonymized records.','info')});
}
function populateDataFilters(){
  const recs=getAllRecords(),cs=document.getElementById('filter-category'),ps=document.getElementById('filter-platform'),pc=cs.value,pp=ps.value;
  const cats=[...new Set(recs.map(r=>r.category))].sort(),plats=[...new Set(recs.map(r=>r.platform))].sort();
  cs.innerHTML='<option value="ALL">All Categories</option>'+cats.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  ps.innerHTML='<option value="ALL">All Platforms</option>'+plats.map(p=>`<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('');
  if(cats.includes(pc))cs.value=pc;if(plats.includes(pp))ps.value=pp;
}
function getFilteredSortedRecords(){
  const recs=getAllRecords(),q=document.getElementById('data-search').value.trim().toLowerCase(),cat=document.getElementById('filter-category').value,plat=document.getElementById('filter-platform').value,risk=document.getElementById('filter-risk').value,sender=document.getElementById('filter-sender').value;
  const f=recs.filter(r=>{if(cat!=='ALL'&&r.category!==cat)return false;if(plat!=='ALL'&&r.platform!==plat)return false;if(risk!=='ALL'&&r.riskLevel!==risk)return false;if(sender!=='ALL'&&r.sender!==sender)return false;if(q){const h=[r.id,r.respondent,r.regNo,r.category,r.platform,r.warningSign,r.requestedAction,r.reason,r.source].join(' ').toLowerCase();if(!h.includes(q))return false}return true});
  const {key,dir}=state.sort;f.sort((a,b)=>{let av=a[key],bv=b[key];if(typeof av==='number'&&typeof bv==='number')return dir==='asc'?av-bv:bv-av;av=String(av||'').toLowerCase();bv=String(bv||'').toLowerCase();return dir==='asc'?av.localeCompare(bv):bv.localeCompare(av)});
  return {filtered:f,total:recs.length};
}
function renderDataTable(){
  const {filtered,total}=getFilteredSortedRecords();
  document.getElementById('data-table-count').textContent=`Showing ${filtered.length} of ${total} records`;
  document.querySelectorAll('#threat-data-table th[data-sort]').forEach(th=>{th.classList.remove('sort-asc','sort-desc');if(th.getAttribute('data-sort')===state.sort.key)th.classList.add(state.sort.dir==='asc'?'sort-asc':'sort-desc')});
  const tb=document.getElementById('threat-data-tbody'),em=document.getElementById('data-empty-state');
  if(!filtered.length){tb.innerHTML='';em.classList.remove('hidden');return}em.classList.add('hidden');
  tb.innerHTML=filtered.map(r=>`<tr class="clickable-row" data-rec-id="${r.id}"><td class="mono">#${r.id}${r.source!=='Excel'?` <span class="pill pill-blue" style="font-size:0.62rem;padding:0.1rem 0.35rem;">${escapeHtml(r.source)}</span>`:''}</td><td style="white-space:nowrap;">${escapeHtml(formatDateOnly(r.isoTimestamp,r.rawTimestamp))}</td><td><span class="cell-primary">${escapeHtml(maskName(r.respondent))}</span>${state.privacyMode?'':`<span class="cell-sub mono">${escapeHtml(r.regNo)}</span>`}</td><td>${escapeHtml(r.category)}</td><td>${escapeHtml(r.platform==='Did not receive any such message'?'No message':r.platform)}</td><td>${escapeHtml(r.hasUrl)}</td><td>${escapeHtml(r.sender)}</td><td>${escapeHtml(r.warningSign)}</td><td>${riskPillHtml(r.riskLevel)}</td><td style="white-space:nowrap;"><button class="btn btn-outline btn-sm" data-view-rec="${r.id}">View</button> <button class="btn btn-ghost btn-sm" data-report-rec="${r.id}">Report</button></td></tr>`).join('');
  tb.querySelectorAll('tr[data-rec-id]').forEach(row=>row.addEventListener('click',e=>{if(e.target.closest('button'))return;openRecordModal(Number(row.getAttribute('data-rec-id')))}));
  tb.querySelectorAll('button[data-view-rec]').forEach(b=>b.addEventListener('click',()=>openRecordModal(Number(b.getAttribute('data-view-rec')))));
  tb.querySelectorAll('button[data-report-rec]').forEach(b=>b.addEventListener('click',()=>openReportById(`excel-${b.getAttribute('data-report-rec')}`)));
}
function openRecordModal(id){
  const rec=getAllRecords().find(r=>r.id===id);if(!rec)return;
  document.getElementById('record-modal-title').textContent=`Record #${rec.id} — ${rec.source} Entry`;
  document.getElementById('record-modal-body').innerHTML=`<div class="risk-banner ${rec.riskLevel==='High-Risk'?'high':rec.riskLevel==='Suspicious'?'suspicious':'low'}"><div><span class="pill pill-white">Rule-Based Estimate</span><div class="risk-banner-title">${escapeHtml(rec.riskLevel)}</div><small style="color:#dce8f7;">${escapeHtml(rec.category)} • ${escapeHtml(rec.platform)}</small></div><div class="risk-score-dial"><div class="risk-score-num">${rec.riskScore}</div><div class="risk-score-lbl">Est. Score</div></div></div><div class="detail-grid"><div class="detail-item"><strong>Participant</strong><span>${escapeHtml(maskName(rec.respondent))}</span></div><div class="detail-item"><strong>Reference ID</strong><span class="mono">${escapeHtml(maskRegNo(rec.regNo))}</span></div><div class="detail-item"><strong>Date &amp; Time</strong><span>${escapeHtml(formatDateDisplay(rec.isoTimestamp,rec.rawTimestamp))}</span></div><div class="detail-item"><strong>Contains URL?</strong><span>${escapeHtml(rec.hasUrl)}</span></div><div class="detail-item"><strong>Sender Identity</strong><span>${escapeHtml(rec.sender)}</span></div><div class="detail-item"><strong>Warning Sign</strong><span>${escapeHtml(rec.warningSign)}</span></div><div class="detail-item"><strong>Requested Action</strong><span>${escapeHtml(rec.requestedAction)}</span></div><div class="detail-item"><strong>Needs Awareness?</strong><span>${escapeHtml(rec.needsAwareness)}</span></div></div><div class="result-subhead">Suspicion Reason / Notes</div><div class="highlighted-message-box">${escapeHtml(rec.reason||'No written explanation provided.')}</div><div class="result-subhead">Risk Score Breakdown</div><ul class="rec-list">${rec.riskBreakdown.map(b=>`<li>${escapeHtml(b)}</li>`).join('')}</ul>`;
  const cd=rec.source!=='Excel'&&rec.source!=='Google Sheets';
  document.getElementById('record-modal-footer').innerHTML=`${cd?'<button class="btn btn-danger btn-sm" id="delete-record-btn" style="margin-right:auto;">Delete Added Record</button>':''}<button class="btn btn-outline" data-close-modal="record-modal">Close</button><button class="btn btn-primary" id="modal-open-report-btn">Open Safety Report</button>`;
  document.getElementById('modal-open-report-btn').addEventListener('click',()=>{closeModal('record-modal');openReportById(`excel-${rec.id}`)});
  if(cd)document.getElementById('delete-record-btn').addEventListener('click',()=>{state.addedRecords=state.addedRecords.filter(x=>x.id!==rec.id);saveStore(STORAGE_KEYS.addedRecords,state.addedRecords);closeModal('record-modal');populateDataFilters();syncCounts();renderDataTable();renderDashboard();showToast(`Deleted added record #${rec.id}.`,'info')});
  bindCloseModalButtons();openModal('record-modal');
}
function csvCell(v){return `"${String(v==null?'':v).replace(/"/g,'""')}"`}
function exportDatasetCsv(){
  const recs=getAllRecords(),h=['Timestamp','Respondent','Registration NO','Category','Platform','Contains URL','Sender','Warning Sign','Requested Action','Needs Awareness','Reason','ID','Estimated Risk Level','Estimated Risk Score','Source'];
  const rows=recs.map(r=>[r.isoTimestamp,maskName(r.respondent),maskRegNo(r.regNo),r.category,r.platform,r.hasUrl,r.sender,r.warningSign,r.requestedAction,r.needsAwareness,r.reason,r.id,r.riskLevel,r.riskScore,r.source].map(csvCell).join(','));
  downloadBlob([h.map(csvCell).join(','),...rows].join('\r\n'),'digital-guardian-threat-data.csv','text/csv;charset=utf-8;');
  showToast(state.privacyMode?`Exported ${recs.length} records (Privacy Mode masked).`:`Exported ${recs.length} records to CSV.`,'success');
}
function parseCsvText(t){const rows=[];let r=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i],n=t[i+1];if(q){if(c==='"'&&n==='"'){f+='"';i++}else if(c==='"')q=false;else f+=c}else{if(c==='"')q=true;else if(c===','){r.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&n==='\n')i++;r.push(f);if(r.some(x=>x.trim()!==''))rows.push(r);r=[];f=''}else f+=c}}r.push(f);if(r.some(x=>x.trim()!==''))rows.push(r);return rows}
function handleCsvImport(e){const file=e.target.files[0];e.target.value='';if(!file)return;const reader=new FileReader();reader.onload=ev=>{try{const rows=parseCsvText(String(ev.target.result||'').replace(/^\uFEFF/,''));if(rows.length<2)throw new Error('CSV must include a header row and at least 1 data row.');const parsed=rows.slice(1).map((cols,idx)=>({id:idx+1,excelRow:idx+2,rawTimestamp:(cols[0]||'').trim(),isoTimestamp:normalizeMixedDate((cols[0]||'').trim()),respondent:(cols[1]||`Respondent ${idx+1}`).trim(),regNo:(cols[2]||'—').trim(),category:(cols[3]||'Other / Unknown').trim(),platform:(cols[4]||'Other').trim(),hasUrl:(cols[5]||'Not sure').trim(),sender:(cols[6]||'Not sure').trim(),warningSign:(cols[7]||'Suspicious links').trim(),requestedAction:(cols[8]||'Click a link').trim(),needsAwareness:(cols[9]||'Yes').trim(),reason:(cols[10]||'').trim(),source:'Imported CSV'}));state.importedRecords=parsed;saveStore(STORAGE_KEYS.importedRecords,parsed);populateDataFilters();syncCounts();renderDataTable();renderDashboard();showToast(`Imported ${parsed.length} records from ${file.name}!`,'success')}catch(err){showToast(`CSV Import Error: ${err.message}`,'error')}};reader.readAsText(file)}
function normalizeMixedDate(raw){const m=String(raw||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);if(!m){const p=Date.parse(raw);return Number.isNaN(p)?new Date().toISOString():new Date(p).toISOString()}const a=Number(m[1]),b=Number(m[2]),day=a>12?a:b>12?b:b,mon=a>12?b:b>12?a:a;return `${m[3]}-${String(mon).padStart(2,'0')}-${String(day).padStart(2,'0')}T${String(m[4]||'00').padStart(2,'0')}:${String(m[5]||'00').padStart(2,'0')}:${String(m[6]||'00').padStart(2,'0')}`}
function buildUnifiedReports(){
  const ar=state.analyzerHistory.map(a=>({uid:`anl-${a.id}`,origin:'analyzer',title:`${a.suggestedCategory} — ${a.platform}`,subtitle:`${a.id} • ${formatDateDisplay(a.timestamp)}`,date:a.timestamp,riskLevel:a.riskLevel,riskClass:a.riskClass,riskScore:a.score,category:a.suggestedCategory,platform:a.platform,sender:a.sender,hasUrl:a.hasUrl,respondent:'Checker Submission',regNo:a.id,messageText:a.text,warningSigns:a.indicators.length?a.indicators.map(i=>`${i.label} (+${i.weight} pts)`):['None matched by basic rules'],explanation:a.riskSummary,recommendations:a.recommendations,note:'Generated directly from the Message Checker using simple rule-based indicators.'}));
  const er=getAllRecords().map(r=>({uid:`excel-${r.id}`,origin:'excel',title:`Record #${r.id}: ${r.category}`,subtitle:`${maskName(r.respondent)} • ${r.platform==='Did not receive any such message'?'No message':r.platform}`,date:r.isoTimestamp,riskLevel:r.riskLevel,riskClass:r.riskLevel==='High-Risk'?'high':r.riskLevel==='Suspicious'?'suspicious':'low',riskScore:r.riskScore,category:r.category,platform:r.platform,sender:r.sender,hasUrl:r.hasUrl,respondent:maskName(r.respondent),regNo:maskRegNo(r.regNo),messageText:r.reason||'(No written description provided for this record.)',warningSigns:[r.warningSign,...(r.hasUrl==='Yes'?['Message contains URL or clickable link']:r.hasUrl==='Maybe'?['Possibly contains a link']:[]),...(r.sender==='Unknown'?['Unknown sender']:[]),`Requested action: ${r.requestedAction}`],explanation:r.riskBreakdown&&r.riskBreakdown.length?`Risk level "${r.riskLevel}" (score ${r.riskScore}) was determined from: ${r.riskBreakdown.join('; ')}.`:'Risk level is an educational estimate based on the reported warning signs.',recommendations:buildRecommendationsForRecord(r),note:r.source==='Google Sheets'?'Live record loaded from Google Sheets with privacy masking applied.':r.source==='Excel'?'Anonymized survey record from the project dataset. Risk label is a rule-based estimate.':`Record origin: ${r.source}.`}));
  return [...ar,...er];
}
function buildRecommendationsForRecord(r){if(r.platform&&r.platform.toLowerCase().includes('did not receive'))return ['Explore the Learning Center lessons to learn how to recognize phishing, prize scams, and fake job offers.','Enable Two-Factor Authentication (2FA) on email and social accounts proactively.'];const recs=[];if(r.hasUrl==='Yes'||r.hasUrl==='Maybe')recs.push('Avoid clicking embedded links directly; verify the sender via an official website or app.');if(r.requestedAction==='Share personal information'||r.warningSign==='Collecting personal information')recs.push('Never share passwords, OTPs, bank account numbers, or CNIC details over SMS, WhatsApp, or unofficial websites.');if(r.warningSign==='Unusual prizes or rewards'||r.requestedAction==='Claim a reward')recs.push('Treat unexpected cash prizes or lucky-draw messages as suspicious unless verified through an official helpline.');if(r.category==='Fake Job / Scholarship Offer')recs.push('Verify job and scholarship announcements on official university or company portals before applying or paying any fee.');if(r.sender==='Unknown')recs.push('Do not reply to unknown senders requesting urgent actions; block and report suspected scam numbers inside the app.');recs.push('Always double-check important alerts with a trusted official channel before acting.');return recs}
function initReports(){document.querySelectorAll('.report-source-tabs button[data-rsrc]').forEach(btn=>btn.addEventListener('click',()=>{state.reportFilter=btn.getAttribute('data-rsrc');document.querySelectorAll('.report-source-tabs button').forEach(b=>b.classList.toggle('active',b===btn));renderReportsView()}));document.getElementById('report-print-btn').addEventListener('click',()=>window.print());document.getElementById('report-download-txt-btn').addEventListener('click',downloadSelectedReportTxt);document.getElementById('report-download-json-btn').addEventListener('click',downloadSelectedReportJson);document.getElementById('report-download-html-btn').addEventListener('click',downloadSelectedReportHtml)}
function openReportById(uid){state.selectedReportId=uid;state.reportFilter='all';document.querySelectorAll('.report-source-tabs button').forEach(b=>b.classList.toggle('active',b.getAttribute('data-rsrc')==='all'));switchView('reports')}
function getSelectedReport(){const all=buildUnifiedReports(),f=state.reportFilter==='all'?all:all.filter(r=>r.origin===state.reportFilter);if(!f.length)return {list:f,selected:null};const s=f.find(r=>r.uid===state.selectedReportId)||f[0];state.selectedReportId=s.uid;return {list:f,selected:s}}
function renderReportsView(){
  const {list,selected}=getSelectedReport(),le=document.getElementById('reports-list');
  if(!list.length){le.innerHTML='<p class="muted-note" style="padding:0.75rem;">No reports in this category yet. Run the Message Checker to create one.</p>';document.getElementById('printable-report').innerHTML='<p style="color:#475569;">No report selected.</p>';return}
  le.innerHTML=list.map(r=>`<button class="report-list-item ${r.uid===selected.uid?'active':''}" data-select-report="${r.uid}"><div class="report-list-top"><span class="pill ${r.origin==='analyzer'?'pill-blue':'pill-white'}" style="font-size:0.65rem;">${r.origin==='analyzer'?'Checker':(state.sheetsRecords?'Sheets':'Survey')}</span>${riskPillHtml(r.riskLevel)}</div><span class="report-list-title">${escapeHtml(r.title)}</span><span class="report-list-meta">${escapeHtml(r.subtitle)}</span></button>`).join('');
  le.querySelectorAll('button[data-select-report]').forEach(btn=>btn.addEventListener('click',()=>{state.selectedReportId=btn.getAttribute('data-select-report');renderReportsView()}));
  document.getElementById('report-selected-label').textContent=`Previewing: ${selected.title}`;
  document.getElementById('printable-report').innerHTML=`<div class="report-doc-header"><div class="report-doc-brand"><h2>DIGITAL GUARDIAN AI</h2><p>Digital Safety &amp; Suspicious Message Analysis Report</p></div><div class="report-doc-meta"><div><strong>Report ID:</strong> ${escapeHtml(selected.uid.toUpperCase())}</div><div><strong>Date:</strong> ${escapeHtml(formatDateDisplay(selected.date))}</div><div><strong>Source:</strong> ${selected.origin==='analyzer'?'Message Checker':(state.sheetsRecords?'Google Sheets':'Survey Dataset')}</div></div></div><div class="report-risk-box ${selected.riskClass}"><div><div style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.06em;font-weight:700;color:#475569;">Risk Classification (Rule-Based Indication)</div><div style="font-size:1.35rem;font-weight:800;color:#0f172a;">${escapeHtml(selected.riskLevel)}</div></div><div style="text-align:right;"><div style="font-size:0.72rem;text-transform:uppercase;color:#475569;">Rule Score</div><div style="font-size:1.45rem;font-weight:800;color:#10243B;">${selected.riskScore}</div></div></div><div class="report-section"><h4>Submission Metadata</h4><div class="report-kv-grid"><div class="report-kv"><strong>Category</strong>${escapeHtml(selected.category)}</div><div class="report-kv"><strong>Platform</strong>${escapeHtml(selected.platform)}</div><div class="report-kv"><strong>Sender Identity</strong>${escapeHtml(selected.sender)}</div><div class="report-kv"><strong>Contains URL / Link?</strong>${escapeHtml(selected.hasUrl)}</div><div class="report-kv"><strong>Submitted By</strong>${escapeHtml(selected.respondent)}</div><div class="report-kv"><strong>Reference / ID</strong>${escapeHtml(selected.regNo)}</div></div></div><div class="report-section"><h4>Submitted Message / Description</h4><div class="report-message-box">${escapeHtml(selected.messageText)}</div></div><div class="report-section"><h4>Explanation of Classification</h4><p style="margin:0;font-size:0.88rem;color:#1e293b;">${escapeHtml(selected.explanation||'Risk level is based on simple rule checks of reported warning signs.')}</p></div><div class="report-section"><h4>Detected Warning Signs</h4><div class="report-tag-list">${selected.warningSigns.map(w=>`<span class="report-tag">${escapeHtml(w)}</span>`).join('')}</div></div><div class="report-section"><h4>Recommended Safety Actions</h4><ul class="report-doc-list">${selected.recommendations.map(r=>`<li>${escapeHtml(r)}</li>`).join('')}</ul></div><div class="report-doc-footer"><strong>Disclaimer &amp; Responsible Use:</strong> ${escapeHtml(selected.note)} Simple rule-based checks may produce false positives or miss sophisticated threats. A result is only an educational indication, not proof that a message is safe or fraudulent. Always verify important messages through official channels.</div>`;
}
function downloadBlob(content,filename,mime){const b=new Blob([content],{type:mime}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),500)}
function downloadSelectedReportTxt(){const {selected}=getSelectedReport();if(!selected)return;const txt=['====================================================','DIGITAL GUARDIAN AI — SAFETY ANALYSIS REPORT','====================================================',`Report ID      : ${selected.uid.toUpperCase()}`,`Date           : ${formatDateDisplay(selected.date)}`,`Risk Label     : ${selected.riskLevel} (Rule-Based Score: ${selected.riskScore})`,`Category       : ${selected.category}`,`Platform       : ${selected.platform}`,`Sender         : ${selected.sender}`,`Contains URL   : ${selected.hasUrl}`,`Submitted By   : ${selected.respondent} (${selected.regNo})`,'','SUBMITTED MESSAGE / DESCRIPTION:',selected.messageText,'','EXPLANATION OF CLASSIFICATION:',selected.explanation||'Risk level is based on simple rule checks.','','DETECTED WARNING SIGNS:',...selected.warningSigns.map(w=>`- ${w}`),'','RECOMMENDED SAFETY ACTIONS:',...selected.recommendations.map(r=>`- ${r}`),'','DISCLAIMER:','Educational indication only — NOT proof of fraud or safety.'].join('\r\n');downloadBlob(txt,`safety-report-${selected.uid}.txt`,'text/plain;charset=utf-8;');showToast('Report downloaded as TXT.','success')}
function downloadSelectedReportJson(){const {selected}=getSelectedReport();if(!selected)return;downloadBlob(JSON.stringify(selected,null,2),`safety-report-${selected.uid}.json`,'application/json');showToast('Report downloaded as JSON.','success')}
function downloadSelectedReportHtml(){const {selected}=getSelectedReport();if(!selected)return;const bh=document.getElementById('printable-report').innerHTML;downloadBlob(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Safety Report - ${escapeHtml(selected.uid)}</title><style>body{font-family:'Segoe UI',Arial,sans-serif;max-width:820px;margin:28px auto;padding:24px;color:#0f172a;line-height:1.5}.report-doc-header{display:flex;justify-content:space-between;border-bottom:3px solid #10243B;padding-bottom:14px;margin-bottom:20px}.report-doc-brand h2{margin:0;color:#10243B}.report-doc-brand p{margin:4px 0 0;color:#475569;font-size:13px}.report-doc-meta{text-align:right;font-size:12.5px;color:#334155}.report-risk-box{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-radius:8px;margin-bottom:18px;border-left:5px solid #29B6D1;background:#f0f9ff}.report-risk-box.high{border-left-color:#E56B72;background:#fef2f2}.report-risk-box.suspicious{border-left-color:#F3B84B;background:#fffbeb}.report-risk-box.low{border-left-color:#38B88A;background:#f0fdf4}.report-section{margin-bottom:18px}.report-section h4{margin:0 0 8px;font-size:12px;text-transform:uppercase;color:#10243B;border-bottom:1px solid #cbd5e1;padding-bottom:4px}.report-kv-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 20px;font-size:13.5px}.report-kv strong{display:block;font-size:11px;text-transform:uppercase;color:#64748b}.report-message-box{background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:12px;white-space:pre-wrap}.report-tag{display:inline-block;padding:4px 10px;border-radius:99px;background:#e0f2fe;color:#0c4a6e;font-size:12px;font-weight:600;margin:0 6px 6px 0}.report-doc-footer{margin-top:22px;padding-top:12px;border-top:1px solid #cbd5e1;font-size:11.5px;color:#64748b}</style></head><body>${bh}</body></html>`,`safety-report-${selected.uid}.html`,'text/html;charset=utf-8;');showToast('Printable HTML report downloaded.','success')}
function renderOverviewPage(){
  document.getElementById('proposal-objectives').innerHTML=PROPOSAL_DATA.objectives.map(o=>`<li>${escapeHtml(o)}</li>`).join('');
  document.getElementById('proposal-clos').innerHTML=PROPOSAL_DATA.clos.map(c=>`<div class="clo-item"><strong>${escapeHtml(c.id)}</strong><span>${escapeHtml(c.desc)}</span></div>`).join('');
  document.getElementById('proposal-workflow').innerHTML=PROPOSAL_DATA.workflow.map(w=>`<div class="workflow-step"><div class="step-num">${w.step}</div><strong>${escapeHtml(w.title)}</strong><p>${escapeHtml(w.desc)}</p></div>`).join('');
  document.getElementById('proposal-modules-tbody').innerHTML=PROPOSAL_DATA.modules.map(m=>`<tr><td class="cell-primary">${escapeHtml(m.name)}</td><td>${escapeHtml(m.purpose)}</td><td><span class="pill pill-blue">${escapeHtml(m.tool)}</span></td></tr>`).join('');
  document.getElementById('proposal-limitations').innerHTML=PROPOSAL_DATA.limitations.map(l=>`<li>${escapeHtml(l)}</li>`).join('');
  document.getElementById('audit-findings').innerHTML=EXCEL_AUDIT.findings.map(f=>`<div class="audit-card"><strong>${escapeHtml(f.title)}</strong><p>${escapeHtml(f.detail)}</p></div>`).join('');
  document.getElementById('column-mapping-tbody').innerHTML=EXCEL_AUDIT.columnMap.map(c=>`<tr><td class="mono cell-primary">${escapeHtml(c.col)}</td><td>${escapeHtml(c.raw)}</td><td class="mono" style="color:var(--blue-300);">${escapeHtml(c.field)}</td><td>${escapeHtml(c.note)}</td></tr>`).join('');
}
function openModal(id){const el=document.getElementById(id);if(el)el.classList.remove('hidden')}
function closeModal(id){const el=document.getElementById(id);if(el)el.classList.add('hidden')}
function bindCloseModalButtons(){document.querySelectorAll('[data-close-modal]').forEach(btn=>{btn.onclick=()=>closeModal(btn.getAttribute('data-close-modal'))})}
function initModalBackdrops(){document.querySelectorAll('.modal-backdrop').forEach(bd=>bd.addEventListener('click',e=>{if(e.target===bd)bd.classList.add('hidden')}))}
document.addEventListener('DOMContentLoaded',()=>{
  hydrateIcons();
  document.getElementById('loader-icon').innerHTML=getIcon('shieldCheck');
  document.getElementById('brand-shield-icon').innerHTML=getIcon('shield');
  document.getElementById('menu-toggle-btn').innerHTML=getIcon('menu');
  document.getElementById('sidebar-close-btn').innerHTML=getIcon('x');
  document.querySelectorAll('.modal-header .icon-btn').forEach(btn=>{btn.innerHTML=getIcon('x')});
  document.querySelectorAll('.nav-item[data-view]').forEach(btn=>btn.addEventListener('click',()=>switchView(btn.getAttribute('data-view'))));
  document.querySelectorAll('[data-goto]').forEach(btn=>btn.addEventListener('click',()=>switchView(btn.getAttribute('data-goto'))));
  document.getElementById('quick-analyze-btn').addEventListener('click',()=>switchView('analyzer'));
  document.getElementById('menu-toggle-btn').addEventListener('click',()=>{document.getElementById('sidebar').classList.add('open');document.getElementById('sidebar-backdrop').classList.add('show')});
  document.getElementById('sidebar-close-btn').addEventListener('click',closeMobileSidebar);
  document.getElementById('sidebar-backdrop').addEventListener('click',closeMobileSidebar);
  const pt=document.getElementById('privacy-toggle');pt.checked=state.privacyMode;
  pt.addEventListener('change',()=>{state.privacyMode=pt.checked;saveStore(STORAGE_KEYS.privacyMode,state.privacyMode);if(state.activeView==='dashboard')renderDashboard();if(state.activeView==='data')renderDataTable();if(state.activeView==='reports')renderReportsView();showToast(state.privacyMode?'Privacy Mode enabled: names & IDs hidden.':'Privacy Mode off: reference IDs shown.','info')});
  document.querySelectorAll('[data-risk-mode]').forEach(btn=>btn.addEventListener('click',()=>{state.riskMode=btn.getAttribute('data-risk-mode');document.querySelectorAll('[data-risk-mode]').forEach(b=>b.classList.toggle('active',b===btn));renderDashboard()}));
  document.querySelectorAll('#timeline-granularity button[data-gran]').forEach(btn=>btn.addEventListener('click',()=>{state.timelineGranularity=btn.getAttribute('data-gran');document.querySelectorAll('#timeline-granularity button').forEach(b=>b.classList.toggle('active',b===btn));renderTimelineChart(getAllRecords())}));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach(m=>m.classList.add('hidden'));closeMobileSidebar()}});
  bindCloseModalButtons();initModalBackdrops();
  renderDashboard();initAnalyzer();initChatbot();initLearningCenter();initDataManagement();initAdminControls();initReports();renderOverviewPage();
  const rb=document.getElementById('refresh-data-btn');if(rb)rb.addEventListener('click',()=>fetchFromGoogleSheets(false));
  fetchFromGoogleSheets(true);
  setTimeout(()=>{const l=document.getElementById('loading-overlay');if(l){l.classList.add('fade-out');setTimeout(()=>l.remove(),500)}},420);
});
