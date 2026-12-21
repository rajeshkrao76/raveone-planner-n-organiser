'use strict';

const CONFIG = {
  // Paste the deployed Apps Script Web App URL ending in /exec.
  webAppUrl: 'https://script.google.com/a/macros/raveone.in/s/AKfycbygAyKnx_UQLcumSsiZoyBCqEQu5cPDJSoCTcnUZW03_u1-RbXvyUT8H_kqd1tPsvqm/exec',
  bridgeTimeoutMs: 45000
};

const S = {
  tasks: [], goals: [], projects: [], habits: [], notes: [], reviews: [], events: [],
  diary: null, habitChecks: [], pending: new Map(), calendar: null, bridgeReady: false,
  workspace: 'all'
};
const $ = id => document.getElementById(id);
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const TITLES = {
  dashboard:'Your day, in focus.', calendar:'Plan your time. Protect your priorities.',
  diary:'Make today meaningful.', tasks:'Move the important things forward.',
  projects:'Turn plans into progress.', goals:'Give your year direction.',
  personal:'Your personal life.', professional:'Your professional life.',
  habits:'Small actions, repeated.', notes:'Capture your thinking.',
  documents:'Your documents, in one place.', reviews:'Reflect and reset.',
  settings:'Make the system work for you.', lifecompass:'Align your habits, purpose and daily actions.'
};

function init() {
  // ... existing UI setup, date fields, event listeners, etc. ...

  if (!CONFIG.webAppUrl.startsWith('https://') || !CONFIG.webAppUrl.includes('/exec')) {
    setStatus(false, 'Apps Script URL not configured');
    showConnectionHelp('Paste your deployed Apps Script Web App URL in frontend/app.js, then publish the GitHub Pages files again.');
    renderAll(); return;
  }

  const frame = document.createElement('iframe');
  frame.id = 'gasBridge';
  frame.src = CONFIG.webAppUrl;
  frame.title = 'Secure Google Apps Script connection';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:absolute;width:1px;height:1px;left:-10000px;top:-10000px;border:0;';
  document.body.appendChild(frame);

  // Listen for the bridge's own "ready" announcement (diagnostic only).
  window.addEventListener('message', event => {
    const f = $('gasBridge');
    if (!f || event.source !== f.contentWindow) return;
    const m = event.data;
    if (m && m.source === 'raveone-planner-bridge-v4' && m.event === 'ready') {
      console.log('Bridge iframe reported origin:', m.origin);
    }
  });

  frame.addEventListener('load', async () => {
    try {
      const ping = await api('ping', {}, 20000);

      if (ping && ping.spreadsheetReady === false) {
        S.bridgeReady = false;
        setStatus(false, 'Bridge connected — database not set up');
        showConnectionHelp(
          'The Apps Script bridge is responding, but the planner database is not initialised. ' +
          'Open the Apps Script editor, run setupDatabase() once, then refresh this planner.' +
          (ping.spreadsheetError ? ' (' + ping.spreadsheetError + ')' : '')
        );
        renderAll();
        return;
      }

      S.bridgeReady = true;
      await loadAll();
    } catch (error) {
      S.bridgeReady = false;
      setStatus(false, 'Google connection needs attention');
      showConnectionHelp(diagnoseConnectionError(error));
    }
  });

  frame.addEventListener('error', () => {
    setStatus(false, 'Could not load Apps Script');
    showConnectionHelp(
      'Check the Web App URL and deployment access settings. ' +
      'The deployment must be set to "Anyone" for the iframe bridge to work without a Google sign-in page.'
    );
  });
}

function diagnoseConnectionError(error) {
  const message = String((error && error.message) || error || 'Unknown connection error');
  const lower = message.toLowerCase();

  if (lower.includes('origin mismatch')) {
    return message + ' Fix: update ALLOWED_ORIGINS in Bridge.html to match this page\'s exact origin (DevTools → console → location.origin).';
  }
  if (lower.includes('timed out') || lower.includes('did not respond')) {
    return (
      'No response from the Apps Script bridge. Most common cause: the Web App deployment access is not set to "Anyone". ' +
      'A Google sign-in page cannot run inside an iframe. ' +
      'Steps: Deploy → Manage deployments → Edit → Who has access = "Anyone" → Deploy. ' +
      'Then open the Web App URL in a new tab to confirm the bridge page loads without a login prompt, and refresh this planner.'
    );
  }
  if (lower.includes('not initialised') || lower.includes('setupdatabase')) {
    return message;
  }
  return message + ' Check the deployment URL, spreadsheet setup and Google account permissions.';
}

  const frame = document.createElement('iframe');
  frame.id='gasBridge'; frame.src=CONFIG.webAppUrl; frame.title='Secure Google Apps Script connection';
  frame.setAttribute('aria-hidden','true'); frame.tabIndex=-1;
  frame.style.cssText='position:absolute;width:1px;height:1px;left:-10000px;top:-10000px;border:0;';
  document.body.appendChild(frame);
  frame.addEventListener('load', async () => {
    try {
      await api('ping',{},12000);
      S.bridgeReady=true;
      await loadAll();
    } catch(error) {
      S.bridgeReady=false;
      setStatus(false,'Google connection needs attention');
      showConnectionHelp(diagnoseConnectionError(error));
    }
  });
  frame.addEventListener('error',()=>{setStatus(false,'Could not load Apps Script');showConnectionHelp('Check the Web App URL and deployment access settings.');});
}

function setStatus(online,message) {
  $('statusDot').classList.toggle('online',!!online);
  $('connectionStatus').textContent=message;
  $('appMessage').textContent=message;
}
function showConnectionHelp(message) {
  const url=CONFIG.webAppUrl;
  const link=(url.startsWith('https://') && url.includes('/exec'))
    ? ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener">Open Google sign-in / Apps Script</a> and then refresh this planner.` : '';
  $('appMessage').innerHTML=`${escapeHtml(message)}${link}`;
}
function diagnoseConnectionError(error) {
  const message=String(error && error.message || error || 'Unknown connection error');
  if(message.toLowerCase().includes('timed out')) return 'No response from the Apps Script bridge. Open the Web App link to sign in, confirm the deployment is active, then refresh. Also check that Bridge.html allows https://rajeshkrao76.github.io.';
  return message+' Check the deployment URL, spreadsheet setup and Google account permissions.';
}

// postMessage is sent to the iframe's WindowProxy. The bridge independently validates
// event.origin against the one permitted GitHub Pages origin before running any action.
function api(action,payload={},timeoutMs=CONFIG.bridgeTimeoutMs) {
  return new Promise((resolve,reject)=>{
    const frame=$('gasBridge');
    if(!frame || !frame.contentWindow){reject(new Error('Google Apps Script frame has not loaded.'));return;}
    const id=(window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'rpo-'+Date.now()+'-'+Math.random().toString(36).slice(2);
    const timer=setTimeout(()=>{S.pending.delete(id);reject(new Error(`Apps Script did not respond within ${Math.round(timeoutMs/1000)} seconds. Check Google sign-in, Web App deployment and Bridge.html origin.`));},timeoutMs);
    S.pending.set(id,{resolve,reject,timer});
    try { frame.contentWindow.postMessage({source:'raveone-planner-v4',id,action,payload},'*'); }
    catch(error){clearTimeout(timer);S.pending.delete(id);reject(error);}
  });
}
window.addEventListener('message',event=>{
  const frame=$('gasBridge');
  if(!frame || event.source!==frame.contentWindow) return;
  const message=event.data;
  if(!message || message.source!=='raveone-planner-bridge-v4') return;
  const pending=S.pending.get(message.id); if(!pending)return;
  clearTimeout(pending.timer); S.pending.delete(message.id);
  if(message.ok)pending.resolve(message.data); else pending.reject(new Error(message.error||'Apps Script request failed.'));
});

async function loadAll() {
  setStatus(false, 'Loading planner data…');
  const data = await api('getInitialData', {}, 60000);
  ['tasks','goals','projects','habits','notes','reviews'].forEach(
    key => S[key] = Array.isArray(data[key]) ? data[key] : []
  );
  if (data.spreadsheetUrl) $('sheetLink').href = data.spreadsheetUrl;
  renderAll();
  setStatus(true, 'Connected · Google Sheets');
  const results = await Promise.allSettled([loadDiary(), loadHabits(), loadCalendarData()]);
  const calendarResult = results[2];
  if (calendarResult.status === 'rejected') {
    $('calendarWidget').innerHTML =
      `<div class="empty-state">Calendar could not load: ${escapeHtml(calendarResult.reason.message)}. Your other planner modules remain available.</div>`;
  }
}

function openView(view) {
  document.querySelectorAll('.view').forEach(element=>element.classList.remove('active'));
  const target=$(view); if(!target)return;
  target.classList.add('active');
  document.querySelectorAll('.nav').forEach(button=>button.classList.toggle('active',button.dataset.view===view));
  $('viewTitle').textContent=TITLES[view]||'Raveone Planner';
  if(view==='diary')loadDiary(); if(view==='calendar'&&S.calendar)S.calendar.updateSize();
  if(view==='documents')loadDrive(); if(view==='habits')loadHabits();
}
function renderAll(){renderDashboard();renderTasks();renderGoals();renderProjects();renderNotes();renderWorkspaceSummaries();renderHabits();}
function visibleTasks(){return S.tasks.filter(task=>S.workspace==='all'||task.workspace===S.workspace);}
function renderDashboard(){
  const tasks=visibleTasks();
  $('statOpen').textContent=tasks.filter(task=>task.status!=='Done').length;
  $('statDone').textContent=tasks.filter(task=>task.status==='Done').length;
  $('statGoals').textContent=S.goals.filter(goal=>goal.status!=='Completed'&&(S.workspace==='all'||goal.workspace===S.workspace)).length;
  $('statProjects').textContent=S.projects.filter(project=>project.status!=='Completed'&&(S.workspace==='all'||project.workspace===S.workspace)).length;
  const priorities=S.diary&&S.diary.priorities||[];
  $('dashPriorities').innerHTML=priorities.filter(Boolean).map((value,index)=>`<div class="task-row"><span class="tag">P${index+1}</span><div class="task-copy"><b>${escapeHtml(value)}</b></div></div>`).join('')||'<div class="empty-state">Add your priorities in Daily Diary.</div>';
  $('dashTasks').innerHTML=tasks.filter(task=>task.status!=='Done').slice(0,5).map(taskHtml).join('')||'<div class="empty-state">No open tasks. Enjoy the breathing room.</div>';
  $('dashEvents').innerHTML=S.events.slice(0,5).map(eventHtml).join('')||'<div class="empty-state">No upcoming events returned by Google Calendar.</div>';
}
function taskHtml(task,withCheckbox=false){
  return `<div class="task-row">${withCheckbox?`<input type="checkbox" data-done="${escapeHtml(task.id)}" ${task.status==='Done'?'checked':''} aria-label="Mark ${escapeHtml(task.title)} complete">`:''}<div class="task-copy"><b>${escapeHtml(task.title)}</b><small>${escapeHtml(task.workspace==='personal'?'My Life':'My Work')} · ${escapeHtml(task.dueDate||'No due date')}${task.project?' · '+escapeHtml(task.project):''}</small></div><span class="tag ${escapeHtml(task.priority||'Medium')}">${escapeHtml(task.priority||'Medium')}</span></div>`;
}
function renderTasks(){
  const status=$('taskStatusFilter').value,workspace=$('taskWsFilter').value,priority=$('taskPriorityFilter').value;
  const rows=S.tasks.filter(task=>(status==='all'||(status==='Done'?task.status==='Done':task.status!=='Done'))&&(workspace==='all'||task.workspace===workspace)&&(priority==='all'||task.priority===priority));
  $('taskRows').innerHTML=rows.map(task=>taskHtml(task,true)).join('')||'<div class="empty-state">No tasks match these filters.</div>';
}
async function updateTask(id,done){
  const task=S.tasks.find(item=>item.id===id);if(!task)return;
  const old=task.status;task.status=done?'Done':'Open';renderAll();
  try{await api('updateTask',{id,status:task.status});const fresh=await api('getInitialData');S.tasks=fresh.tasks||[];renderAll();toast('Task updated.');}
  catch(error){task.status=old;renderAll();toast(error.message,true);}
}
function renderGoals(){$('goalRows').innerHTML=S.goals.map(goal=>`<article class="entity-card"><span class="kicker">${escapeHtml(goal.area||'Goal')} · ${escapeHtml(goal.workspace||'')}</span><h3>${escapeHtml(goal.title)}</h3><p>${escapeHtml(goal.description||'')}</p><small>Target ${escapeHtml(goal.dueDate||'Not set')}</small></article>`).join('')||'<div class="empty-state">Add a goal to give your year direction.</div>';}
function renderProjects(){$('projectRows').innerHTML=S.projects.map(project=>`<article class="entity-card"><span class="kicker">${escapeHtml(project.workspace)} · ${escapeHtml(project.status)}</span><h3>${escapeHtml(project.title)}</h3><p>${escapeHtml(project.description||'')}</p><small>${escapeHtml(project.dueDate||'No target date')}</small></article>`).join('')||'<div class="empty-state">No projects yet. Start with one meaningful outcome.</div>';}
function renderNotes(){$('noteRows').innerHTML=S.notes.map(note=>`<article class="entity-card"><span class="kicker">${escapeHtml(note.category||'Note')} · ${escapeHtml(note.workspace||'')}</span><h3>${escapeHtml(note.title)}</h3><p>${escapeHtml(note.body)}</p></article>`).join('')||'<div class="empty-state">No notes saved yet.</div>';}
function renderWorkspaceSummaries(){
  ['personal','professional'].forEach(workspace=>{
    const element=$(workspace==='personal'?'personalSummary':'professionalSummary');
    element.innerHTML=`<article class="entity-card"><span class="kicker">OPEN TASKS</span><h3>${S.tasks.filter(task=>task.workspace===workspace&&task.status!=='Done').length}</h3></article><article class="entity-card"><span class="kicker">PROJECTS</span><h3>${S.projects.filter(project=>project.workspace===workspace).length}</h3></article><article class="entity-card"><span class="kicker">GOALS</span><h3>${S.goals.filter(goal=>goal.workspace===workspace).length}</h3></article>`;
  });
}
function renderHabits(){
  if(!$('habitRows'))return;
  const checks=S.habitChecks||[];
  const active=S.habits.filter(habit=>habit.status!=='Inactive');
  $('habitRows').innerHTML=active.map(habit=>`<div class="habit-row"><input type="checkbox" data-habit="${escapeHtml(habit.id)}" ${checks.some(check=>check.habitId===habit.id&&check.done)?'checked':''} aria-label="Mark ${escapeHtml(habit.title)} done"><b>${escapeHtml(habit.title)}</b><span class="tag">${escapeHtml(habit.frequency||'Daily')}</span></div>`).join('')||'<div class="empty-state">Add a habit to start tracking consistency.</div>';
}

function openModal(type,forcedWorkspace){
  const selected=forcedWorkspace||'professional';
  const workspaceField=`<label>Workspace</label><select name="workspace"><option value="personal" ${selected==='personal'?'selected':''}>My Life</option><option value="professional" ${selected==='professional'?'selected':''}>My Work</option></select>`;
  const forms={
    task:['Add task',`<label>Task</label><input name="title" maxlength="250" required autofocus>${workspaceField}<label>Priority</label><select name="priority"><option>Medium</option><option>High</option><option>Low</option></select><label>Due date</label><input name="dueDate" type="date"><label>Reminder (minutes before 9 AM on due date)</label><input name="reminderMinutes" type="number" min="0" max="10080" value="30"><label>Repeat</label><select name="recurrence"><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select><label>Project / category</label><input name="project" maxlength="120">`],
    goal:['Add goal',`<label>Goal</label><input name="title" maxlength="250" required>${workspaceField}<label>Area</label><select name="area"><option>Personal</option><option>Professional</option><option>Financial</option><option>Learning</option><option>Wellbeing</option><option>Family</option><option>Spiritual</option></select><label>Description</label><textarea name="description" rows="3"></textarea><label>Target date</label><input name="dueDate" type="date">`],
    project:['Add project',`<label>Project name</label><input name="title" maxlength="250" required>${workspaceField}<label>Description</label><textarea name="description" rows="3"></textarea><label>Target date</label><input name="dueDate" type="date">`],
    habit:['Add habit',`<label>Habit</label><input name="title" maxlength="200" required>${workspaceField}<label>Frequency</label><select name="frequency"><option>Daily</option><option>Weekdays</option><option>Weekly</option></select>`],
    note:['New note',`<label>Title</label><input name="title" maxlength="250" required>${workspaceField}<label>Category</label><input name="category" maxlength="80"><label>Note</label><textarea name="body" rows="5" required></textarea>`],
    event:['Add event / time block',`<label>Event title</label><input name="title" maxlength="250" required><label>Start</label><input name="start" type="datetime-local" required><label>End</label><input name="end" type="datetime-local" required><label>Description</label><textarea name="description" rows="3"></textarea>`]
  };
  const form=forms[type];if(!form){toast('Unknown form type: '+type,true);return;}
  $('modalTitle').textContent=form[0];$('modalFields').innerHTML=form[1];$('modal').dataset.type=type;$('modal').showModal();
}
async function saveModal(event){
  event.preventDefault();const type=$('modal').dataset.type,form=$('modalForm'),data=Object.fromEntries(new FormData(form).entries());
  const submit=form.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent='Saving…';
  try{
    const action='create'+type.charAt(0).toUpperCase()+type.slice(1);
    const record=await api(action,data,90000);
    const key={task:'tasks',goal:'goals',project:'projects',habit:'habits',note:'notes',event:'events'}[type];
    if(key)S[key].unshift(record);
    $('modal').close();form.reset();renderAll();if(type==='event'&&S.calendar)renderCalendar();if(type==='habit')await loadHabits();toast('Saved successfully.');
  }catch(error){toast(error.message,true);}finally{submit.disabled=false;submit.textContent='Save';}
}

async function loadDiary(){
  try{const data=await api('getDiary',{date:$('diaryDate').value||today()});S.diary=data;const priorities=data.priorities||[];['p1','p2','p3'].forEach((id,index)=>$(id).value=priorities[index]||'');$('diarySchedule').value=data.schedule||'';$('diaryJournal').value=data.journal||'';$('diaryGratitude').value=data.gratitude||'';$('diaryTomorrow').value=data.tomorrow||'';$('diaryMessage').textContent='Diary loaded.';renderDashboard();}
  catch(error){$('diaryMessage').textContent=error.message;throw error;}
}
async function saveDiary(){
  const button=$('saveDiary'),data={date:$('diaryDate').value,priorities:[$('p1').value,$('p2').value,$('p3').value],schedule:$('diarySchedule').value,journal:$('diaryJournal').value,gratitude:$('diaryGratitude').value,tomorrow:$('diaryTomorrow').value};
  button.disabled=true;button.textContent='Saving…';
  try{S.diary=await api('saveDiary',data,60000);$('diaryMessage').textContent='Saved to Google Sheets · '+new Date().toLocaleTimeString();renderDashboard();toast('Diary saved.');}
  catch(error){$('diaryMessage').textContent='Save failed: '+error.message;toast(error.message,true);}
  finally{button.disabled=false;button.textContent='Save diary';}
}

async function loadCalendarData(){S.events=await api('getEvents',{},60000);renderCalendar();renderDashboard();}
function eventToCalendar(event){return{id:event.id,title:event.title,start:event.start,end:event.end||undefined,allDay:!!event.allDay,extendedProps:{description:event.description||''}};}
function renderCalendar(){
  if(!window.FullCalendar){$('calendarWidget').innerHTML='<div class="empty-state">The calendar library did not load. Check your internet connection or CDN access.</div>';return;}
  if(S.calendar){S.calendar.removeAllEvents();S.events.forEach(event=>S.calendar.addEvent(eventToCalendar(event)));S.calendar.updateSize();return;}
  S.calendar=new FullCalendar.Calendar($('calendarWidget'),{
    initialView:'timeGridWeek',height:'auto',nowIndicator:true,editable:true,selectable:true,dayMaxEvents:true,
    headerToolbar:{left:'prev,next today',center:'title',right:'dayGridMonth,timeGridWeek,timeGridDay'},
    events:S.events.map(eventToCalendar),
    select:info=>{openModal('event');$('modalFields').querySelector('[name="start"]').value=toLocalInput(info.start);$('modalFields').querySelector('[name="end"]').value=toLocalInput(info.end);S.calendar.unselect();},
    eventDrop:info=>moveEvent(info.event,info.revert),eventResize:info=>moveEvent(info.event,info.revert),
    eventClick:info=>{if(confirm('Delete this Google Calendar event?'))deleteEvent(info.event.id,()=>info.event.remove());}
  });
  S.calendar.render();
}
function toLocalInput(date){const adjusted=new Date(date.getTime()-date.getTimezoneOffset()*60000);return adjusted.toISOString().slice(0,16);}
async function moveEvent(event,revert){try{await api('updateEvent',{id:event.id,start:event.start.toISOString(),end:(event.end||event.start).toISOString()},60000);toast('Calendar event updated.');}catch(error){revert();toast(error.message,true);}}
async function deleteEvent(id,remove){try{await api('deleteEvent',{id},60000);remove();S.events=S.events.filter(event=>event.id!==id);renderDashboard();toast('Calendar event deleted.');}catch(error){toast(error.message,true);}}
async function syncCalendar(){const button=$('syncCalendar');button.disabled=true;button.textContent='Syncing…';try{S.events=await api('syncCalendar',{},60000);renderCalendar();renderDashboard();toast('Google Calendar synchronised.');}catch(error){toast(error.message,true);}finally{button.disabled=false;button.textContent='↻ Sync Google Calendar';}}
function eventHtml(event){return `<div class="event-row"><span class="event-date">${escapeHtml(event.dateLabel||'')}</span><div class="task-copy"><b>${escapeHtml(event.title)}</b><small>${escapeHtml(event.timeLabel||'')}</small></div></div>`;}

async function loadHabits(){S.habitChecks=await api('getHabitsForDate',{date:$('habitDate').value||today()});renderHabits();}
async function markHabit(id,done){
  try{await api('markHabit',{id,date:$('habitDate').value||today(),done});const check=S.habitChecks.find(item=>item.habitId===id);if(check)check.done=done;else S.habitChecks.push({habitId:id,date:$('habitDate').value,done:done});renderHabits();}
  catch(error){toast(error.message,true);await loadHabits();}
}
async function loadDrive(){
  $('driveRows').innerHTML='<div class="loading-state">Loading files from Google Drive…</div>';
  try{const files=await api('listDriveFiles',{},60000);$('driveRows').innerHTML=files.map(file=>`<div class="drive-row"><span>▤</span><a href="${escapeHtml(file.url)}" target="_blank" rel="noopener">${escapeHtml(file.name)}</a><small>${escapeHtml(file.mimeType)} · ${escapeHtml(file.modified||'')}</small></div>`).join('')||'<div class="empty-state">No files in the planner folder yet.</div>';}
  catch(error){$('driveRows').innerHTML=`<div class="empty-state">${escapeHtml(error.message)}</div>`;}
}
async function uploadFile(){
  const file=$('driveFile').files[0];if(!file)return;
  if(file.size>8*1024*1024){toast('Please choose a file smaller than 8 MB.',true);return;}
  $('uploadDrive').disabled=true;$('uploadDrive').textContent='Uploading…';
  try{
    const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Could not read this file.'));reader.readAsDataURL(file);});
    await api('uploadDriveFile',{name:file.name,mimeType:file.type||'application/octet-stream',base64:base64},120000);
    $('driveFile').value='';toast('File uploaded to Google Drive.');await loadDrive();
  }catch(error){toast(error.message,true);}finally{$('uploadDrive').disabled=false;$('uploadDrive').textContent='＋ Upload file';}
}
async function generateReport(period){try{const report=await api('generateReport',{period},90000);$('reportRows').innerHTML=`<article class="report-card"><h3>${escapeHtml(report.title)}</h3><pre>${escapeHtml(report.body)}</pre></article>`+$('reportRows').innerHTML;toast('Report generated and saved.');}catch(error){toast(error.message,true);}}
async function exportJson(){try{const data=await api('exportAll',{},120000);downloadFile('raveone-planner-export.json',JSON.stringify(data,null,2),'application/json');}catch(error){toast(error.message,true);}}
async function exportCsv(){try{const csv=await api('exportTasksCsv',{},60000);downloadFile('raveone-tasks.csv',csv,'text/csv;charset=utf-8');}catch(error){toast(error.message,true);}}
function downloadFile(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),anchor=document.createElement('a');anchor.href=url;anchor.download=name;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function backupNow(){const button=$('backupNow');button.disabled=true;try{const result=await api('backupDatabase',{},120000);$('backupMessage').innerHTML=`Backup created: <a href="${escapeHtml(result.url)}" target="_blank" rel="noopener">${escapeHtml(result.name)}</a>`;toast('Spreadsheet backup created in Drive.');}catch(error){$('backupMessage').textContent=error.message;toast(error.message,true);}finally{button.disabled=false;}}
async function installTriggers(){try{const result=await api('installAutomations',{},60000);toast(result.message);}catch(error){toast(error.message,true);}}

let searchTimer=null;
function debounceSearch(){clearTimeout(searchTimer);const query=$('globalSearch').value.trim();if(!query){$('searchResults').hidden=true;$('searchResults').innerHTML='';return;}searchTimer=setTimeout(()=>runSearch(query),400);}
async function runSearch(query){try{const hits=await api('search',{query},60000);$('searchResults').hidden=false;$('searchResults').innerHTML=hits.length?hits.slice(0,20).map(hit=>`<div class="search-hit"><b>${escapeHtml(hit.type)} · ${escapeHtml(hit.title)}</b><small>${escapeHtml(hit.date||'')} ${escapeHtml(hit.snippet||'')}</small></div>`).join(''):'<div class="empty-state">No matching diary entries, tasks or notes.</div>';}catch(error){$('searchResults').hidden=false;$('searchResults').textContent=error.message;}}
function escapeHtml(value){return String(value===undefined||value===null?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function toast(message,isError=false){
  let node=$('toast');if(!node){node=document.createElement('div');node.id='toast';node.className='toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');document.body.appendChild(node);}
  node.textContent=message;node.classList.toggle('error',!!isError);node.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove('show'),5000);
}
async function saveLifeLog(event){
  event.preventDefault();const form=event.target,data=Object.fromEntries(new FormData(form).entries()),button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent='Saving…';
  try{await api('saveLifeLog',data,60000);$('lifeLogStatus').textContent='Saved to your planner database.';form.elements.namedItem('intention').value='';form.elements.namedItem('action').value='';form.elements.namedItem('reflection').value='';toast('Life-planning entry saved.');}
  catch(error){$('lifeLogStatus').textContent=error.message;toast(error.message,true);}finally{button.disabled=false;button.textContent='Save life-planning entry';}
}
async function generateAiPlan(){
  const button=$('generateAiPlan'),output=$('aiPlanOutput'),status=$('aiPlanStatus');button.disabled=true;button.textContent='Creating plan…';status.textContent='Reviewing your tasks, goals, projects and life priorities. This may take up to two minutes.';output.hidden=true;
  try{const result=await api('generateAiPlan',{horizon:$('aiHorizon').value,context:$('aiContext').value},150000);output.hidden=false;output.innerHTML=`<h4>${escapeHtml(result.title||'Your suggested plan')}</h4><div class="ai-text">${escapeHtml(result.plan||'No plan returned.')}</div>`;status.textContent='Draft generated and archived. Review it before making changes to your tasks or calendar.';toast('AI plan generated.');}
  catch(error){status.textContent=error.message;toast(error.message,true);}finally{button.disabled=false;button.textContent='Generate my plan';}
}

document.addEventListener('DOMContentLoaded',init);
