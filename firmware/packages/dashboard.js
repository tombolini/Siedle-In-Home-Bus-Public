/* Siedle dashboard: no dependencies, polling, remote fonts, or second web server.
 * Uses ESPHome 2026.10's name-based REST IDs and one /events connection.
 */
export const UI_VERSION = '1.0.0';
export function wifiStrength(value) {
  const n = Number(value);
  if (value == null || !Number.isFinite(n)) return { bars: 0, label: 'Unbekannt' };
  return n >= -50 ? {bars:4,label:'Sehr gut'} : n >= -60 ? {bars:3,label:'Gut'} :
    n >= -70 ? {bars:2,label:'Ausreichend'} : n >= -80 ? {bars:1,label:'Schwach'} : {bars:0,label:'Sehr schwach'};
}
export const entityPath = id => '/' + id.split('/').map(encodeURIComponent).join('/');
export function lastRingText(entity) {
  if (!entity || entity.state == null || entity.state === 'NA') return 'Lade…';
  return ringTime(entity.state) || 'Noch nicht geklingelt';
}
export function mergeStartupStates(entities, states, receivedAt, refresh) {
  for (const [id, state] of Object.entries(states || {})) {
    if (!id.includes('/') || !state || typeof state !== 'object') continue;
    const current=entities.get(id);
    if(current && (!refresh || current.liveRevision>refresh.afterRevision))continue;
    entities.set(id,{...current,...state,value:state.value,id,receivedAt,...(refresh?{confirmedSession:refresh.session}:{})});
  }
}

export function parseHistoryPage(data) {
  if (!Array.isArray(data) || data.length > 24 || data.some(v => typeof v !== 'string' || v.length > 255))
    throw new Error('Ungültiger Verlauf.');
  return data;
}
export async function readHistorySnapshot(readPage) {
  for (let attempt=0;attempt<2;attempt++) {
    const entries=[];let revision,changed=false;
    for (let page=1;page<=4;page++) {
      const result=await readPage(page);
      if(page===1)revision=result.revision;
      else if(result.revision!==revision){changed=true;break;}
      entries.push(...parseHistoryPage(result.entries));
    }
    if(!changed)return entries;
  }
  throw new Error('Der Verlauf wurde während des Ladens geändert. Bitte erneut aktualisieren.');
}
export const isOn = entity => !!entity && (entity.value === true || entity.state === 'ON');
export function activityParts(value) {
  const parts = String(value || '').split(' - ');
  return parts.length > 1 ? { time: parts.shift(), message: parts.join(' - ') } : { time: '', message: String(value || '') };
}
// Group only adjacent, addressed RX commands. Four seconds covers the observed 3 s cadence.
// This measures a command sequence, never the physical latch or a held button.
export function groupUnlocks(entries) {
  const seconds = stamp => {
    if (/^\+\d+s$/.test(stamp)) return Number(stamp.slice(1,-1));
    const m = /^(\d{2})\.(\d{2})\. (\d{2}):(\d{2}):(\d{2})$/.exec(stamp);
    return m ? Date.UTC(2000,Number(m[2])-1,Number(m[1]),Number(m[3]),Number(m[4]),Number(m[5]))/1000 : null;
  };
  const groups=[];
  for (const entry of entries) {
    const parts=activityParts(entry);
    const addressed=/^Unlock requested - (your|another) handset, address: (\d+), entrance: (\d+)$/.test(parts.message);
    const at=seconds(parts.time), previous=groups.at(-1);
    if(addressed && at!==null && previous?.message===parts.message && previous.oldest!==null &&
       previous.oldest>=at && previous.oldest-at<=4) {
      previous.oldest=at;previous.start=parts.time;previous.count++;previous.duration=previous.newest-at;
    } else groups.push({...parts,start:parts.time,count:1,duration:0,newest:at,oldest:at});
  }
  return groups;
}
export function unlockSequenceText(group) {
  return german(group.message)+(group.count>1 ? ` · ${group.count} Öffnungsbefehle über ${group.duration} s` : '');
}
export const unlockSequenceHint = 'Zeitspanne zwischen erstem und letztem empfangenen Öffnungsbefehl. Befehle derselben Adresse mit höchstens 4 s Abstand werden zusammengefasst. Gedrückte Taste und tatsächliche Türöffnungsdauer sind nicht messbar.';
export function activityDetails(group) {
  const match=/^(Unlock requested - (?:your|another) handset), address: (\d+), entrance: (\d+)$/.exec(group.message);
  return {title:german(match?match[1]:group.message),handset:match?match[2]:null,entrance:match?match[3]:null,
    sequence:group.count>1?`${group.count} Öffnungsbefehle über ${group.duration} s`:null};
}
function activityCopy(group) {
  const info=activityDetails(group),copy=document.createElement('div');copy.className='activity-copy';
  const title=document.createElement('span');title.className='activity-message';title.textContent=info.title;copy.append(title);
  const meta=document.createElement('div');meta.className='activity-meta';
  const badge=(path,label)=>{
    const span=document.createElement('span');span.className='activity-tag';
    if(path)span.innerHTML=`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${path}</svg>`;
    span.append(document.createTextNode(label));meta.append(span);
  };
  if(info.handset)badge('<path d="M8 3h8v18H8zM10 6h4M11 18h2"/>','Haustelefon '+info.handset);
  if(info.entrance)badge('<path d="M5 21V3h14v18M3 21h18M15 12h.01"/>','Türstation '+info.entrance);
  if(info.sequence){badge('',info.sequence);meta.lastChild.title=unlockSequenceHint;}
  if(meta.childElementCount)copy.append(meta);
  return copy;
}
function activityStamp(group) {
  const end=group.time,start=group.start;
  const sameDay=/^\d{2}\.\d{2}\. /.test(start)&&start.slice(0,7)===end.slice(0,7);
  return friendlyStamp(start)+(group.count>1?' – '+(sameDay?end.slice(7):friendlyStamp(end)):'');
}
// "14.11. 09:58:12" -> "Heute 09:58:12" / "Gestern 09:58:12" / unchanged for older days.
export function friendlyStamp(stamp, now = new Date()) {
  if (/^\+\d+s \(previous boot\)$/.test(stamp)) return stamp.replace('(previous boot)','(vorheriger Start)');
  const m = /^(\d{2})\.(\d{2})\. (\d{2}:\d{2}(?::\d{2})?)$/.exec(String(stamp || ''));
  if (!m) return String(stamp || '');
  const same = d => Number(m[1]) === d.getDate() && Number(m[2]) === d.getMonth() + 1;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return same(now) ? 'Heute ' + m[3] : same(yesterday) ? 'Gestern ' + m[3] : stamp;
}
export function ringTime(value, now = new Date()) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return friendlyStamp(pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '. ' + pad(date.getHours()) + ':' + pad(date.getMinutes()), now);
}
export function canUnlock(connected, enabled, button, busy) {
  return connected && isOn(enabled) && !!button && !busy;
}

// Labels are presentation-only. Entity IDs, REST paths and option values stay English.
const ICON = {
  Off: '<circle cx="12" cy="12" r="8"/><path d="M6.6 17.4 17.4 6.6"/>',
  Once: '<circle cx="12" cy="12" r="8"/><path d="M10.5 9.5 12.5 8v8"/>',
  Party: '<path d="M4 20 9 8l7 7-12 5Z"/><path d="M14 3.5v2.5M20.5 10H18M18.5 5.5l-2 2"/>',
  Schedule: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
};
// Activity icons (24px line icons). Kind is derived from the English firmware message.
const ACTIVITY_ICON = {
  ring: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  door: '<path d="M3.5 20.5h17"/><path d="M6 20.5V3.5h9"/><path d="M15 3.5 19 5v15.5l-4-1.2V3.5Z"/><path d="M17 12.5v.5"/>',
  auto: '<path d="m4 20 10-10"/><path d="m12.5 8.5 3 3"/><path d="M17 3v3M15.5 4.5h3M20 9v2M19 10h2M10 3v2M9 4h2"/>',
  light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>',
  learn: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M18 5l2 2"/>',
  warning: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
};
export function activityKind(message) {
  const m = String(message || '');
  if (/[Bb]locked|[Ff]ailed|[Cc]ancelled|unavailable|queue full|Wait 3 seconds|already queued/.test(m)) return 'warning';
  if (/^Doorbell/.test(m)) return 'ring';
  if (/automatic/.test(m)) return 'auto';
  if (/^Unlock/.test(m)) return 'door';
  if (/[Ll]ight/.test(m)) return 'light';
  if (/restarted|[Ff]irmware update/.test(m)) return 'restart';
  if (/^Addresses learned/.test(m)) return 'learn';
  return 'info';
}
function activityIcon(message) {
  const kind = activityKind(message), span = document.createElement('span');
  span.className = 'activity-icon kind-' + kind; span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none">${ACTIVITY_ICON[kind]}</svg>`;
  return span;
}
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">${ICON[name]}</svg>`;
export const MODES = Object.freeze([
  { value: 'Off', label: 'Aus' }, { value: 'Once', label: 'Einmal' },
  { value: 'Party', label: 'Party' }, { value: 'Schedule', label: 'Zeitplan' },
]);
// Backups restore configuration, never silently start a fresh timed opening session.
export function restoreModePlan(currentMode, desiredMode, changedIds) {
  const durationId = currentMode === 'Once' ? 'number/Once mode timeout' : currentMode === 'Party' ? 'number/Party mode duration' : null;
  const preserveMode = currentMode === desiredMode && (!durationId || !changedIds.includes(durationId));
  const needsActivation = !preserveMode && ['Once','Party'].includes(desiredMode);
  return {preserveMode, needsActivation, modeAfter: needsActivation ? 'Off' : desiredMode};
}
const GERMAN = {
  'Auto open Monday':'Montag', 'Auto open Tuesday':'Dienstag', 'Auto open Wednesday':'Mittwoch',
  'Auto open Thursday':'Donnerstag', 'Auto open Friday':'Freitag', 'Auto open Saturday':'Samstag', 'Auto open Sunday':'Sonntag',
  'Auto open second window':'Zweites Zeitfenster', 'Auto open from 2':'Zweites Fenster von', 'Auto open until 2':'Zweites Fenster bis',
  'Auto open remaining':'Automatik-Restzeit',
  'Auto open armed':'Automatik bereit', 'Auto open status':'Automatik-Status', 'Auto open expires':'Automatik endet',
  'API connected':'API verbunden', 'Clock valid':'Uhrzeit gültig', 'WiFi connected':'WLAN verbunden',
  'Free heap':'Freier Arbeitsspeicher', 'Minimum free heap':'Minimal freier Arbeitsspeicher', 'Clock sync age':'Letzte Zeitsynchronisierung (s)',
  'Firmware version':'Firmware-Version', 'Fallback WiFi SSID':'Notfall-WLAN', 'Opener result code':'Ergebniscode',
  // Legacy history entries written by firmware before 3.5.0.
  'Automatic opening paused':'Automatisches Öffnen pausiert', 'Automatic opening resumed':'Automatisches Öffnen fortgesetzt',
  'Automatic mode changed':'Automatikmodus geändert', 'Settings saved':'Einstellungen gespeichert', 'Device restarted':'Gerät neu gestartet',
  'Other event':'Anderes Ereignis', 'Firmware update started':'Firmware-Update gestartet',
  'Cancelled: automatic opening no longer allowed':'Abgebrochen: Automatik nicht mehr aktiv',
  'off':'Aus', 'armed':'Aktiv', 'disabled':'Türöffnung gesperrt',
  'hotspot_blocked':'Gesperrt ohne Heim-WLAN',
  'expired':'Zeit abgelaufen', 'clock_invalid':'Warte auf gültige Uhrzeit', 'outside_schedule':'Außerhalb des Zeitfensters',
  'Off': 'Aus', 'Once': 'Einmal', 'Party': 'Party', 'Schedule': 'Zeitplan',
  'ON': 'Ein', 'OFF': 'Aus', 'NONE': 'Unbekannt', 'LOCKED': 'Verriegelt', 'UNLOCKED': 'Entriegelt',
  'Door opener': 'Tür öffnen', 'Light': 'Treppenhauslicht', 'Door opener enabled': 'Türöffnung erlauben',
  'Door opener via hotspot': 'Auch über Notfall-WLAN', 'Learn addresses': 'Adressen lernen',
  'Door station address': 'Adresse der Türstation', 'Handset address': 'Adresse des Haustelefons', 'Ring command': 'Klingel-Befehl',
  'Auto open': 'Automatisches Öffnen', 'Auto open from': 'Von', 'Auto open until': 'Bis',
  'Once mode timeout': 'Einmal-Modus gültig für (Min.)', 'Party mode duration': 'Party-Dauer (Std.)',
  'Restart': 'Neustart', 'Reset brownout counter': 'Unterspannungszähler zurücksetzen',
  'Doorbell': 'Klingel', 'Doorbell ring': 'Klingelereignis', 'Other ring': 'Klingeln an anderer Türstation',
  'Door opened': 'Türöffnungsereignis', 'Entrance lock': 'Eingangsschloss',
  'Door opens total': 'Türöffnungen gesamt', 'Last door open': 'Letzte Türöffnungsanfrage',
  'Last ring': 'Zuletzt geklingelt', 'Rings today': 'Heute geklingelt', 'Rings total': 'Klingeln gesamt',
  'Bus timer start errors': 'Bus-Timer konnte nicht starten', 'Boot count': 'Gerätestarts', 'WiFi disconnects': 'WLAN-Abbrüche', 'API disconnects': 'API-Abbrüche', 'DNS resolution failures': 'Fehlgeschlagene Namensauflösungen', 'DNS resolution': 'Namensauflösung',
  'WiFi disconnected': 'WLAN-Verbindung verloren', 'WiFi restored': 'WLAN wieder verbunden', 'API disconnected': 'API-Verbindung verloren', 'API restored': 'API wieder verbunden', 'DNS resolution failed': 'Namensauflösung fehlgeschlagen', 'DNS resolution restored': 'Namensauflösung funktioniert wieder',
  'Ring history': 'Klingelverlauf', 'Ring pattern': 'Klingelmuster', 'Last opener result': 'Letzte Anfrage',
  'Bus telegram log': 'Busprotokoll', 'Last bus telegram': 'Letztes Bustelegramm',
  'Bus telegrams received': 'Telegramme empfangen', 'Bus telegrams sent': 'Telegramme gesendet',
  'Bus receive errors': 'Abgebrochene Telegramme', 'Bus send errors': 'Sendefehler', 'Bus noise pulses': 'Störimpulse',
  'Last activity': 'Letzte Aktivität',
  'Bus telegrams unusual frame': 'Auffällige Telegramme', 'Brownout resets': 'Unterspannungs-Neustarts',
  'WiFi signal': 'WLAN-Signal', 'Uptime': 'Betriebszeit', 'IP address': 'IP-Adresse',
  'ESPHome version': 'ESPHome-Version', 'Reset reason': 'Neustartgrund', 'Status': 'Verbindungsstatus',
  'Sent': 'Geöffnet', 'Ready': 'Bereit', 'Disabled - enable Door opener enabled': 'Gesperrt',
  'Blocked - Door opener enabled is OFF': 'Blockiert: gesperrt',
  'Blocked: door opener disabled': 'Blockiert: gesperrt',
  'Blocked - opening via fallback hotspot is disabled': 'Blockiert: Notfall-WLAN',
  'Wait 3 seconds between unlocks': 'Bitte 3 s warten',
  'Queued - waiting for bus': 'Wartet auf Bus',
  'Sent - lock movement is not monitored': 'Geöffnet',
  'Unlock already queued': 'Wartet bereits', 'Sending unavailable': 'Senden nicht möglich',
  'Send queue full': 'Sendewarteschlange voll', 'Failed: bus busy / transmit unavailable': 'Fehlgeschlagen: Bus belegt',
  'Cancelled: door opener disabled': 'Abgebrochen: gesperrt',
  'Sending disabled (update in progress)': 'Gesperrt während Update',
  'Remote locking unavailable - this intercom only releases the latch': 'Verriegeln nicht möglich – diese Anlage kann nur den Türöffner betätigen',
  'Doorbell rang - entrance': 'Geklingelt',
  'Doorbell rang - other station': 'Geklingelt (andere Türstation)',
  'Unlock requested - your handset': 'Am Haustelefon geöffnet',
  'Unlock requested - another handset': 'An anderem Haustelefon geöffnet',
  'Unlock sent - automatic': 'Automatisch geöffnet', 'Unlock sent - ESP32': 'Geöffnet',
  'Light requested - your handset': 'Licht am Haustelefon',
  'Light command sent - ESP32': 'Licht eingeschaltet', 'Brownout counter cleared': 'Unterspannungszähler zurückgesetzt',
  'Unlock blocked - opener disabled': 'Öffnen blockiert: gesperrt',
  'Unlock blocked - hotspot access disabled': 'Öffnen blockiert: Notfall-WLAN',
  'No activity since restart': 'Noch keine Aktivität seit dem Neustart',
  'door_open': 'Türöffnung', 'ring': 'Klingeln', 'light': 'Licht',
  'sound_active': 'Sprechen aktiv', 'sound_stop': 'Sprechen beendet',
};
export function german(value) {
  const text = String(value ?? '');
  if (Object.hasOwn(GERMAN, text)) return GERMAN[text];
  const addressed=text.match(/^(Unlock requested - (?:your|another) handset), address: (\d+), entrance: (\d+)$/);
  if(addressed)return german(addressed[1])+' · Adresse '+addressed[2]+' · Türstation '+addressed[3];
  const boot=text.match(/^Device restarted, reason: reset=(\d+), boot=(\d+)$/);
  if(boot){
    const reasons={1:'Strom eingeschaltet',2:'Externer Reset',3:'Software-Neustart',4:'Programmfehler (Panic)',5:'Interrupt-Watchdog',6:'Task-Watchdog',7:'Watchdog',8:'Aufwachen aus Tiefschlaf',9:'Unterspannung'};
    return (reasons[Number(boot[1])]||'Neustartgrund '+boot[1])+' · Gerätestart '+boot[2];
  }
  // "Unlock sent - ESP32, reason: Paket" (reason from Home Assistant, shown as entered)
  const note = text.match(/^(.*?), reason: (.*)$/);
  if (note) return german(note[1]) + ' · ' + note[2];
  const learned = text.match(/^Addresses learned: entrance (\d+), handset (\d+)$/);
  if (learned) return 'Adressen gelernt: Türstation ' + learned[1] + ', Haustelefon ' + learned[2];
  if (text.startsWith('Unlock: ')) return german(text.slice(8));
  return text;
}
// Where a device entity is shown on the page. Entities not listed get no row.
const SETUP = ['Learn addresses', 'Door station address', 'Handset address', 'Ring command'];
const DAYS = [['Monday','Mo'],['Tuesday','Di'],['Wednesday','Mi'],['Thursday','Do'],['Friday','Fr'],['Saturday','Sa'],['Sunday','So']];
// Quick choices; the current value is added when it is not one of them.
export function durationChoices(mode, current) {
  const base = mode === 'Party' ? [1, 2, 4, 8, 12] : [15, 30, 60, 120, 240];
  const n = Number(current);
  return Number.isFinite(n) && n > 0 && !base.includes(n) ? [...base, n].sort((a, b) => a - b) : base;
}
export function formatCountdown(seconds) {
  const n = Math.max(0, Math.ceil(seconds)), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), sec = n % 60;
  const pad = v => String(v).padStart(2, '0');
  return h ? h + ':' + pad(m) + ':' + pad(sec) : m + ':' + pad(sec);
}
const MAINTENANCE = ['Restart', 'Reset brownout counter'];
const DIAGNOSTIC = ['Boot count', 'WiFi disconnects', 'API disconnects', 'Bus timer start errors', 'Bus telegrams unusual frame', 'Free heap', 'Minimum free heap', 'Clock sync age', 'Reset reason', 'ESPHome version', 'Ring pattern', 'Ring history', 'Opener result code'];
const COUNTER_HELP = {
  'Bus receive errors': 'Empfang begonnen, Signal vor dem letzten Bit weg. Seit Neustart.',
  'Bus noise pulses': 'Signal kürzer als 1 ms, kein Telegramm. Seit Neustart.',
  'Bus send errors': 'Nicht gesendet: Bus belegt, Warteschlange voll oder Update läuft.',
  'Brownout resets': 'Neustarts wegen zu niedriger Versorgungsspannung.',
};
export function entityTarget(name) {
  return SETUP.includes(name) ? 'setup-entities' :
    MAINTENANCE.includes(name) ? 'maintenance-entities' : DIAGNOSTIC.includes(name) ? 'diagnostic-entities' : null;
}
export function modeLabel(value) { return MODES.find(mode => mode.value === value)?.label ?? 'Unbekannt'; }
export function modeSettingsVisible(name, mode) {
  return name === 'Once mode timeout' ? mode === 'Once' : name === 'Party mode duration' ? mode === 'Party' :
    /^(Auto open (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|second window|from 2|until 2))$/.test(name) ? mode === 'Schedule' :
    ['Auto open from', 'Auto open until'].includes(name) ? mode === 'Schedule' : true;
}

if (typeof document !== 'undefined') startDashboard();

function startDashboard() {
  document.title = 'Siedle · Hauseingang';
  document.documentElement.lang = 'de';
  const favicon = document.querySelector('link[rel="icon"][type="image/svg+xml"]') || document.createElement('link');
  favicon.rel = 'icon'; favicon.type = 'image/svg+xml';
  favicon.href = '/favicon.svg';
  document.head.append(favicon);
  let viewport = document.querySelector('meta[name="viewport"]');
  if (!viewport) { viewport = document.createElement('meta'); viewport.name = 'viewport'; document.head.append(viewport); }
  viewport.content = 'width=device-width, initial-scale=1';
  const app = document.createElement('main');
  app.className = 'dashboard';
  // This markup is fixed; device states are only inserted with textContent/value.
  app.innerHTML = `
    <header class="topbar"><a class="brand" href="/" aria-label="Siedle-Startseite"><span class="brand-mark">S</span><span>SIEDLE<span class="brand-sub">IN-HOME BUS</span></span></a><div class="top-actions"><span id="connection" class="connection" role="status">Verbinde…</span><button class="icon-button" id="theme" aria-label="Farbschema wechseln">◐</button></div></header>
    <div id="version-warning" class="notice" hidden>Firmware und Oberfläche passen nicht zusammen. <button id="reload-page" class="small-button">Neu laden</button></div>
    <section id="health-notices" class="health-notices" aria-label="Gerätehinweise" aria-live="polite" hidden></section>
    <section class="page-heading"><h1>Hauseingang</h1><a href="#settings" class="quiet-link">Einstellungen</a></section>
    <div class="primary-grid">
      <section class="card entrance-card" aria-labelledby="entrance-title"><div class="card-top"><span class="eyebrow" id="entrance-title">TÜRÖFFNER</span><span id="permission-pill" class="pill">…</span></div><div class="entrance-body"><div class="door-illustration" aria-hidden="true"><svg viewBox="0 0 110 126" fill="none"><path d="M19 115V13h62v102M11 115h78"/><path d="M30 104V25h40v79H30Z"/><path d="M59 62v9"/><circle cx="54" cy="66" r="1.5"/><path class="door-wave" d="M86 43c7 10 7 27 0 37M93 35c11 15 11 36 0 52"/></svg></div><div class="entrance-copy" aria-live="polite"><h2 id="opener-state">Verbinde…</h2><p id="opener-hint" class="muted"></p></div></div><button class="unlock-button" id="unlock" disabled><span class="unlock-icon" aria-hidden="true">↗</span><span id="unlock-label">Tür öffnen</span><span class="button-arrow" aria-hidden="true">→</span></button><button class="secondary-button light-button" id="light" hidden disabled>Treppenhauslicht</button></section>
      <section class="card activity-card" aria-labelledby="activity-title"><div class="card-top"><h2 id="activity-title">Letzte Aktivitäten</h2><button class="quiet-button" id="open-history">Alle</button></div><ol id="activity" class="activity-list"><li class="empty">Lade…</li></ol></section>
    </div>
    <section class="card auto-card" aria-labelledby="auto-title"><div class="auto-heading"><h2 id="auto-title">Automatisch öffnen</h2><span id="auto-state" class="pill"></span></div><div class="mode-buttons" role="radiogroup" aria-label="Automatisch öffnen">${MODES.map(mode => `<button type="button" role="radio" aria-checked="false" tabindex="${mode.value === 'Off' ? '0' : '-1'}" data-mode="${mode.value}" disabled>${icon(mode.value)}<span>${mode.label}</span></button>`).join('')}</div><p class="warn-line" id="auto-help" hidden></p><div id="auto-panel" class="auto-panel" hidden></div></section>
    <section class="stats-grid" aria-label="Auf einen Blick"><div class="stat"><span class="small-label">ZULETZT GEKLINGELT</span><strong id="last-ring">—</strong></div><div class="stat"><span class="small-label">HEUTE GEKLINGELT</span><strong id="rings-today">—</strong></div><div class="stat"><span class="small-label">ZULETZT GEÖFFNET</span><strong id="last-open">—</strong></div></section>
    <details class="card disclosure" id="history-panel"><summary><span>Verlauf</span></summary><div class="history-tools"><select id="history-filter" aria-label="Filter"><option value="all">Alles</option><option value="ring">Klingeln</option><option value="unlock">Türöffnungen</option><option value="error">Fehler</option></select><button id="refresh-history" class="small-button">Aktualisieren</button><span id="history-status" class="muted"></span></div><ol id="long-history" class="activity-list"></ol></details>
    <section class="settings-section" id="settings"><div class="section-heading"><h2>Einstellungen</h2></div><section class="card settings-card settings-unified" aria-label="Geräteeinstellungen"><div class="settings-permissions"><h3>Freigaben</h3><div class="permission-controls"><div class="setting-row"><label for="permission">Türöffnung erlauben</label><input class="toggle" type="checkbox" role="switch" id="permission" disabled></div><div class="setting-row"><label for="hotspot">Auch über Notfall-WLAN</label><input class="toggle" type="checkbox" role="switch" id="hotspot" disabled></div></div></div><div class="settings-device"><h3>Gerät</h3><dl class="connection-details device-details"><div><dt>WLAN</dt><dd id="wifi"><span id="wifi-bars" class="wifi-bars" role="img"><i></i><i></i><i></i><i></i></span><span id="wifi-label">Unbekannt</span> <span id="wifi-dbm" class="muted"></span></dd></div><div><dt>Home Assistant</dt><dd id="api-connected">—</dd></div><div><dt>Uhrzeit</dt><dd id="clock-valid">—</dd></div><div><dt>Betriebszeit</dt><dd id="uptime">—</dd></div><div><dt>IP-Adresse</dt><dd id="ip">—</dd></div><div><dt>Firmware</dt><dd id="version">—</dd></div></dl></div></section></section>
    <details class="card disclosure" id="setup"><summary><span>Busadressen</span></summary><p class="help">„Adressen lernen“ einschalten, dann klingeln oder am Haustelefon die Türöffnertaste drücken.</p><p class="help">Bleibt „Klingel“ beim Klingeln aus: einmal klingeln, unter „Diagnose“ in der Zeile unter der Tabelle den Befehl (cmd 0x…) ablesen und bei „Klingel-Befehl“ dezimal eintragen (0x09 = 9, 0x31 = 49).</p><div id="setup-entities" class="entity-list"></div></details>
    <details class="card disclosure" id="fallback-panel"><summary><span>Notfall-WLAN</span></summary><dl class="connection-details"><div><dt>WLAN-Name</dt><dd id="fallback-ssid">—</dd></div><div><dt>Adresse</dt><dd><a href="http://192.168.4.1">192.168.4.1</a></dd></div><div><dt>WLAN einrichten</dt><dd><a href="http://192.168.4.1/wifi">192.168.4.1/wifi</a></dd></div></dl><p class="help">Das Passwort findest du in deiner ESPHome-Konfiguration unter <code>fallback_ap_password</code>.</p><p class="help">Startet nach 2 Minuten ohne Heim-WLAN.</p></details>
    <details class="card disclosure" id="diagnostics"><summary><span>Diagnose</span></summary><div class="diagnostic-stats" id="diagnostic-stats"></div><div class="table-scroll"><table class="bus-table"><thead><tr><th>Zeit</th><th></th><th>Befehl</th><th>Von → An</th></tr></thead><tbody id="bus-log"></tbody></table></div><p id="last-raw" class="raw-value"></p><div id="diagnostic-entities" class="entity-list"></div><button id="export-diagnostics" class="secondary-button">Diagnose herunterladen</button></details>
    <details class="card disclosure" id="maintenance"><summary><span>Wartung</span></summary><div id="maintenance-entities" class="entity-list"></div><form id="ota-form" action="/update" method="post" enctype="multipart/form-data" hidden><label for="firmware-file">Firmware hochladen (.ota.bin)</label><div class="upload-row"><input type="file" name="update" id="firmware-file" accept=".bin" required><button class="secondary-button" type="submit">Hochladen</button></div></form><div class="backup-tools"><button id="export-settings" class="secondary-button">Einstellungen sichern</button><label for="import-settings" class="secondary-button file-button">Sicherung wiederherstellen<input id="import-settings" type="file" accept="application/json,.json"></label></div></details>
    <div id="toast" class="toast" role="status" hidden></div>`;
  document.body.replaceChildren(app);
  const $ = id => document.getElementById(id);
  const entities = new Map();
  const rows = new Map();
  let connectedAt = 0;
  let historyEntries = [], recentEntries = [], recentFor = null, recentLoading = false;
  let session = 0, deviceUptime = null, startupDiagnostics = null, historyError = null;
  let recentRetryAt = 0, historySession = -1, recentSession = -1;
  let refreshing = false, stateRevision = 0;
  let connectionIssue = false, startupSession = -1, startupAt = 0;
  let connected = false, busy = false, cooldownUntil = 0, lastEvent = Date.now(), renderTimer, toastTimer, pendingMode = null, modeTimer, modeSequence = 0;
  const found = (domain, name) => {
    const entity=entities.get(domain+'/'+name);
    return domain==='button'||(entity&&entity.state!=null&&entity.state!=='NA')?entity:undefined;
  };
  const value = (domain, name, fallback = '—') => { const e = found(domain, name); return e && e.state != null && e.state !== 'NA' ? String(e.state) : fallback; };
  const fresh = entity => !!entity && entity.confirmedSession===session;
  const canControl = entity => connected && !refreshing && fresh(entity);
  const canOpen = () => canControl(found('switch','Door opener enabled')) && canControl(found('button','Door opener')) && canUnlock(connected,found('switch','Door opener enabled'),found('button','Door opener'),busy);
  function beginRefresh(reuseStream=false) {
    const previous=session++;
    // On a healthy stream, cached metadata/settings remain current. Reconfirm opener permissions.
    if(reuseStream)for(const [id,entity] of entities)
      if(entity.confirmedSession===previous&&!['switch/Door opener enabled','switch/Door opener via hotspot'].includes(id))entity.confirmedSession=session;
    refreshing=entities.size>0;connectionIssue=false;
    recentLoading=false;historyLoading=false;recentRetryAt=0;historySession=-1;
    pendingMode=null;modeSequence++;clearTimeout(modeTimer);
  }
  // Incident acknowledgements belong to this browser/origin, never to the ESP flash.
  const healthKey='siedle-health-v1';
  let health={}, healthSaved='', healthSignature='';
  try {const raw=localStorage.getItem(healthKey);if(raw&&raw.length<2048){const saved=JSON.parse(raw);if(saved&&saved.schema===1)health=saved;}}catch(_){}
  function saveHealth() {
    const data=JSON.stringify({...health,schema:1});
    if(data===healthSaved)return;
    healthSaved=data;try{localStorage.setItem(healthKey,data);}catch(_){}
  }
  function healthNumber(name,field) {
    const entity=found('sensor',name);
    const n=fresh(entity)&&entity.receivedAt>=startupAt?Number(entity.value??entity.state):Number(startupDiagnostics?.[field]);
    return Number.isSafeInteger(n)&&n>=0?n:null;
  }
  function renderHealth() {
    // Cached presentation must never invent a new incident before device confirmation.
    if(startupSession!==session)return;
    const notices=[],boot=healthNumber('Boot count','boot_count');
    const brownouts=healthNumber('Brownout resets','brownout_resets');
    const brownoutBoot=brownouts===null&&startupDiagnostics?.reset_reason===9&&boot!==null;
    const brownoutToken=brownouts>0?'count/'+brownouts:brownoutBoot?'boot/'+boot:null;
    if(brownouts===0&&!brownoutBoot)delete health.brownoutDismissed;
    if(brownoutToken&&health.brownoutDismissed!==brownoutToken)notices.push({kind:'brownout',token:brownoutToken,title:'Unterspannung erkannt',text:'Der ESP wurde wegen zu niedriger Versorgungsspannung neu gestartet. Bitte die Stromversorgung prüfen.'});
    if(startupDiagnostics?.api_enabled===true&&boot!==null) {
      const api=found('binary_sensor','API connected'), count=healthNumber('API disconnects','api_disconnects');
      if(fresh(api)&&count!==null) {
        if(!health.api||health.api.boot!==boot||!Number.isSafeInteger(health.api.count)||!Number.isSafeInteger(health.api.incident)||!Number.isSafeInteger(health.api.dismissed))health.api={boot,count:0,incident:0,dismissed:0};
        const record=health.api,on=isOn(api),edge=record.wasOn===true&&!on;
        // Reserve the next counter on a live falling edge, so its delayed sensor update
        // does not show a second banner for the same disconnection.
        const advanced=count>record.count;
        if(advanced||(edge&&!record.awaitingOff)||(!on&&record.incident===0)) {
          record.incident++;
          record.awaitingOff=advanced&&on&&record.wasOn===true;
          record.count=Math.max(count,record.count+(edge&&!advanced&&!record.awaitingOff?1:0));
        }
        if(!on)record.awaitingOff=false;
        record.wasOn=on;
        if(record.incident>record.dismissed)notices.push({kind:'api',token:record.incident,title:on?'Home-Assistant-Verbindung war unterbrochen':'Home Assistant ist nicht verbunden',text:on?'Die API-Verbindung ist wieder hergestellt. Lokale Bedienung und Automatik laufen unabhängig davon weiter.':'Das kann zum Beispiel bei einem Neustart von Home Assistant passieren. Lokale Bedienung und Automatik laufen unabhängig davon weiter.'});
      }
    }
    saveHealth();
    const signature=JSON.stringify(notices);if(signature===healthSignature)return;healthSignature=signature;
    const region=$('health-notices');region.replaceChildren();region.hidden=!notices.length;
    for(const item of notices) {
      const box=document.createElement('div');box.className='health-notice';box.dataset.kind=item.kind;
      const symbol=document.createElement('span');symbol.className='health-symbol';symbol.textContent=item.kind==='brownout'?'ϟ':'!';symbol.setAttribute('aria-hidden','true');
      const copy=document.createElement('div');copy.className='health-copy';
      const title=document.createElement('strong');title.textContent=item.title;
      const text=document.createElement('p');text.textContent=item.text;copy.append(title,text);
      const actions=document.createElement('div');actions.className='health-actions';
      const report=document.createElement('button');report.className='small-button';report.textContent='Diagnose herunterladen';report.addEventListener('click',()=>exportDiagnostics(report));
      const close=document.createElement('button');close.className='icon-button';close.textContent='×';close.setAttribute('aria-label',item.title+' – Hinweis schließen');
      close.addEventListener('click',()=>{if(item.kind==='brownout')health.brownoutDismissed=item.token;else health.api.dismissed=item.token;saveHealth();healthSignature='';renderHealth();});
      actions.append(report,close);box.append(symbol,copy,actions);region.append(box);
    }
  }
  // Presentation-only cache. Restored records never count as confirmed device state.
  const viewCacheKey='siedle-view-v1', visuallyEnabled=new Set();
  function controlKey(control) {
    return control.id || (control.dataset.mode?'mode/'+control.dataset.mode:control.dataset.day?'day/'+control.dataset.day:control.dataset.value?'duration/'+value('select','Auto open')+'/'+control.dataset.value:'');
  }
  function controlEntity(control) {
    if(control.dataset.entityId)return entities.get(control.dataset.entityId);
    const id=control.id;
    if(id==='unlock')return found('button','Door opener');
    if(id==='permission')return found('switch','Door opener enabled');
    if(id==='hotspot')return found('switch','Door opener via hotspot');
    if(id==='light')return found('button','Light');
    if(control.dataset.mode)return found('select','Auto open');
    if(control.dataset.day)return found('switch','Auto open '+control.dataset.day);
    if(control.dataset.value)return found('number',value('select','Auto open')==='Party'?'Party mode duration':'Once mode timeout');
    const times={'from-1':'Auto open from','until-1':'Auto open until','from-2':'Auto open from 2','until-2':'Auto open until 2'};
    if(times[id])return found('time',times[id]);
    if(id==='add-2'||id==='remove-2')return found('switch','Auto open second window');
    return null;
  }
  function preserveControlAppearance() {
    for(const control of app.querySelectorAll('button,input,select')) {
      const key=controlKey(control),entity=controlEntity(control);
      if(!key||!entity)continue;
      const enabled=found('switch','Door opener enabled');
      const confirmedOff=control.id==='unlock'&&fresh(enabled)&&!isOn(enabled);
      const pending=!connectionIssue&&!confirmedOff&&(refreshing||!connected||!fresh(entity)||(control.id==='unlock'&&!fresh(enabled)));
      const keep=pending&&visuallyEnabled.has(key)&&control.disabled;
      if(keep)control.dataset.keepAppearance='true';else delete control.dataset.keepAppearance;
      if(!pending&&connected&&!connectionIssue) {
        if(control.disabled)visuallyEnabled.delete(key);else visuallyEnabled.add(key);
      }
    }
  }
  function saveView() {
    try {
      const states=[];
      for(const [id,e]of entities) {
        if(/password|secret|encryption|api.key/i.test(id)||e.mode===1||states.length>=150)continue;
        const entry={id};
        for(const field of ['state','value','min_value','max_value','step','mode'])
          if(typeof e[field]==='boolean'||typeof e[field]==='number'&&Number.isFinite(e[field])||typeof e[field]==='string'&&e[field].length<=1024)entry[field]=e[field];
        if(Array.isArray(e.option)&&e.option.length<=16&&e.option.every(v=>typeof v==='string'&&v.length<=100))entry.option=e.option;
        states.push(entry);
      }
      if(!states.length)return;
      const data=JSON.stringify({schema:1,saved:Date.now(),states,enabled:[...visuallyEnabled],recent:recentEntries,recentFor,uptime:deviceUptime});
      if(data.length<=65536)sessionStorage.setItem(viewCacheKey,data);
    }catch(_){/* Storage can be disabled or full; in-memory tab caching still works. */}
  }
  function restoreView() {
    try {
      const text=sessionStorage.getItem(viewCacheKey);if(!text||text.length>65536)return;
      const data=JSON.parse(text);
      if(data.schema!==1||!Number.isFinite(data.saved)||Date.now()-data.saved<0||Date.now()-data.saved>86400000||!Array.isArray(data.states)||data.states.length>150)return;
      for(const e of data.states) {
        if(!e||typeof e.id!=='string'||e.id.length>150||!/^(button|switch|select|number|time|sensor|binary_sensor|text_sensor)\//.test(e.id)||/password|secret|encryption|api.key/i.test(e.id)||e.mode===1)continue;
        const entry={id:e.id,receivedAt:data.saved};
        for(const field of ['state','value','min_value','max_value','step','mode'])
          if(typeof e[field]==='boolean'||typeof e[field]==='number'&&Number.isFinite(e[field])||typeof e[field]==='string'&&e[field].length<=1024)entry[field]=e[field];
        if(Array.isArray(e.option)&&e.option.length<=16&&e.option.every(v=>typeof v==='string'&&v.length<=100))entry.option=e.option;
        entities.set(e.id,entry);
      }
      if(Array.isArray(data.enabled)&&data.enabled.length<=300)for(const key of data.enabled)if(typeof key==='string'&&key.length<=200)visuallyEnabled.add(key);
      if(Array.isArray(data.recent)&&typeof data.recentFor==='string'&&data.recentFor.length<=255){recentEntries=parseHistoryPage(data.recent);recentFor=data.recentFor;}
      if(data.uptime&&Number.isFinite(data.uptime.value)&&data.uptime.value>=0&&Number.isFinite(data.uptime.at)&&data.uptime.at<=data.saved)deviceUptime=data.uptime;
      refreshing=entities.size>0;
    }catch(_){/* Malformed or unavailable storage is not a reason to block startup. */}
  }
  restoreView();
  const notify = (message, error = false) => { $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000); };
  const scheduleRender = () => { clearTimeout(renderTimer); renderTimer = setTimeout(render, 60); };
  const request = async (entity, action, params = {}) => {
    if (!canControl(entity)) throw new Error('Keine Verbindung zum Gerät. Bitte auf die Live-Verbindung warten.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const query = new URLSearchParams(params).toString();
      const response = await fetch(entityPath(entity.id) + '/' + action + (query ? '?' + query : ''), { method: 'POST', credentials: 'same-origin', signal: controller.signal });
      if (!response.ok) throw new Error(response.status === 401 ? 'Bitte erneut anmelden, um das Gerät zu bedienen.' : 'Das Gerät hat die Anfrage abgelehnt (' + response.status + ').');
    } finally { clearTimeout(timeout); }
    // Never retry control requests automatically: the device may already have acted.
  };
  const change = async (entity, action, params, control) => {
    if (control) control.disabled = true;
    try { await request(entity, action, params); }
    catch (error) { notify(error.name === 'AbortError' ? 'Zeitüberschreitung; Ergebnis unbekannt. Vor einem neuen Versuch die Aktivitäten prüfen.' : error.message, true); }
    finally { if (control) control.disabled = !canControl(entity); scheduleRender(); }
  };
  $('unlock').addEventListener('click', async () => {
    const opener = found('button', 'Door opener');
    if (!canOpen() || Date.now() < cooldownUntil) return;
    busy = true; render();
    try {
      await request(opener, 'press');
      cooldownUntil = Date.now() + 3000;
    } catch (error) { notify(error.name === 'AbortError' ? 'Zeitüberschreitung; Ergebnis unbekannt. Vor einem neuen Versuch die Aktivitäten prüfen.' : error.message, true); }
    finally { busy = false; render(); }
  });
  $('light').addEventListener('click', () => change(found('button', 'Light'), 'press', {}, $('light')));
  $('hotspot').addEventListener('change', event => change(found('switch', 'Door opener via hotspot'), event.target.checked ? 'turn_on' : 'turn_off', {}, event.target));
  $('permission').addEventListener('change', event => change(found('switch', 'Door opener enabled'), event.target.checked ? 'turn_on' : 'turn_off', {}, event.target));
  const modeButtons = Array.from(app.querySelectorAll('[data-mode]'));
  const chooseMode = async mode => {
    const entity = found('select', 'Auto open');
    if (!canControl(entity) || pendingMode || entity.state === mode) return;
    const sequence = ++modeSequence;
    pendingMode = mode; render();
    try {
      await request(entity, 'set', { option: mode });
      if (sequence !== modeSequence) return;
      // Only the next device state confirms the selection; never activate on HTTP success alone.
      if (pendingMode && found('select', 'Auto open')?.state === mode) pendingMode = null;
      if (pendingMode) modeTimer = setTimeout(() => {
        if (sequence !== modeSequence) return;
        pendingMode = null; notify('Keine Modusbestätigung vom Gerät. Bitte den angezeigten Modus prüfen.', true); render();
      }, 8000);
    } catch (error) { if (sequence !== modeSequence) return; pendingMode = null; notify(error.name === 'AbortError' ? 'Zeitüberschreitung; bitte den bestätigten Modus prüfen.' : error.message, true); }
    finally { render(); }
  };
  for (const button of modeButtons) {
    button.addEventListener('click', () => chooseMode(button.dataset.mode));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      if (pendingMode) return;
      const index = modeButtons.indexOf(button);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? modeButtons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + modeButtons.length) % modeButtons.length;
      if (!modeButtons[next].disabled) { modeButtons[next].focus(); chooseMode(modeButtons[next].dataset.mode); }
    });
  }
  let theme = 'dark';
  try { theme = localStorage.getItem('siedle-theme') || 'dark'; } catch (_) { /* storage can be disabled */ }
  const applyTheme = () => { document.documentElement.dataset.theme = theme; $('theme').setAttribute('aria-label', theme === 'dark' ? 'Helles Farbschema einschalten' : 'Dunkles Farbschema einschalten'); };
  applyTheme();
  $('theme').addEventListener('click', () => { theme = theme === 'dark' ? 'light' : 'dark'; applyTheme(); try { localStorage.setItem('siedle-theme', theme); } catch (_) {} });
  $('ota-form').addEventListener('submit', event => {
    if (!connected || !$('firmware-file').files.length || !confirm('Diese Firmware installieren und den ESP32 neu starten? Die Busversorgung bis zum Abschluss angeschlossen lassen.')) event.preventDefault();
  });
  function showEntity(entity) {
    const [domain, ...parts] = entity.id.split('/');
    if (!parts.length) return;
    // The dedicated mode buttons are the only Auto open control on the page.
    if (domain === 'select' && parts[parts.length - 1] === 'Auto open') return;
    const name = entity.name || parts[parts.length - 1];
    const key = entity.id;
    const target = entityTarget(name);
    // Only entities with a place on the page get a row; everything else stays in Home Assistant.
    if (!target) return;
    let row = rows.get(key);
    if (!row) {
      row = document.createElement('div'); row.className = 'entity-row';
      const label = document.createElement('label'); label.textContent = german(name);
      const controlId = 'entity-' + rows.size; label.htmlFor = controlId; row.append(label);
      let control;
      if (domain === 'button') {
        control = document.createElement('button'); control.className = 'small-button'; control.textContent = name === 'Restart' ? 'Neu starten' : 'Ausführen';
        control.addEventListener('click', () => { if (name === 'Restart' && !confirm('ESP32 neu starten?')) return; change(entities.get(key), 'press', {}, control); });
      } else if (domain === 'switch') {
        control = document.createElement('input'); control.type = 'checkbox'; control.className = 'toggle'; control.setAttribute('role', 'switch');
        control.addEventListener('change', () => change(entities.get(key), control.checked ? 'turn_on' : 'turn_off', {}, control));
      } else if (['number', 'time', 'select', 'text'].includes(domain)) {
        control = document.createElement(domain === 'select' ? 'select' : 'input');
        if (domain !== 'select') { control.type = domain === 'number' ? 'number' : domain === 'time' ? 'time' : entity.mode === 1 ? 'password' : 'text'; }
        if (domain === 'number') { control.min = entity.min_value ?? 0; control.max = entity.max_value ?? 100; control.step = entity.step ?? 1; }
        const apply = document.createElement('button'); apply.type='button'; apply.className='small-button'; apply.textContent='Übernehmen'; apply.disabled=true;
        const saved = document.createElement('span'); saved.className='save-status';
        row.applyButton=apply; row.saved=saved;
        control.addEventListener('input',()=>{row.dataset.dirty='true';apply.disabled=!canControl(entities.get(key));saved.textContent='Ungespeichert';});
        apply.addEventListener('click',async()=>{
          if (!control.checkValidity()) { control.reportValidity(); return; }
          const requested=control.value; apply.disabled=true; saved.textContent='Wird gespeichert…';
          try { await request(entities.get(key),'set',{[domain==='select'?'option':'value']:requested}); row.dataset.dirty=''; saved.textContent='Gespeichert'; }
          catch(error){saved.textContent='Nicht gespeichert';notify(error.message,true);}
          finally{apply.disabled=!canControl(entities.get(key))||!row.dataset.dirty;scheduleRender();}
        });

      } else { control = document.createElement('span'); control.className = 'entity-value'; }
      control.id = controlId;control.dataset.entityId=key;if(row.applyButton)row.applyButton.dataset.entityId=key;row.append(control); if(row.applyButton)row.append(row.applyButton,row.saved); row.control = control; row.domain = domain;
      rows.set(key, row);
      $(target).append(row);
    }
    const c = row.control;
    if (row.domain === 'switch') { c.checked = isOn(entity); c.disabled = !canControl(entity); }
    else if (row.domain === 'button') c.disabled = !canControl(entity);
    else if (['number', 'time', 'select', 'text'].includes(row.domain)) {
      if (row.domain === 'select' && entity.option) {
        const options = Array.from(c.options, o => o.value);
        if (JSON.stringify(options) !== JSON.stringify(entity.option)) {
          c.replaceChildren(...entity.option.map(v => { const option = document.createElement('option'); option.value = v; option.textContent = german(v); return option; }));
        }
      }
      if (document.activeElement !== c && !row.dataset.dirty) c.value = entity.value ?? entity.state ?? '';
      c.disabled = !canControl(entity);
      if(row.applyButton) row.applyButton.disabled=!canControl(entity)||!row.dataset.dirty;
    } else c.textContent = german(entity.state ?? '—');
    if (row.parentElement !== $(target)) $(target).append(row);
    if(['Door station address','Handset address','Ring command'].includes(name)){
      if(!row.addressHint){row.addressHint=document.createElement('span');row.addressHint.className='address-hint';row.append(row.addressHint);}
      const address=Number(entity.value);row.addressHint.textContent=Number.isFinite(address)?'dez. '+address+' · hex 0x'+address.toString(16).toUpperCase().padStart(2,'0'):'';
    }
  }
  function renderActivity() {
    const last = value('text_sensor', 'Last activity', '');
    const entries = recentFor!==null ? recentEntries : historyError&&last&&last!=='No activity since restart'?[last]:[];
    const loading = recentFor===null&&!historyError;
    const signature = JSON.stringify([entries, loading, historyError,new Date().toDateString()]);
    if ($('activity').dataset.signature === signature) return;
    $('activity').dataset.signature = signature;
    $('activity').replaceChildren();
    $('activity').setAttribute('aria-busy',String(loading));
    if(!entries.length&&loading){
      for(let i=0;i<5;i++){
        const li=document.createElement('li');li.className='activity-item activity-placeholder';
        li.innerHTML='<span class="activity-icon skeleton" aria-hidden="true"></span><span class="skeleton">'+(i?'':'Lade…')+'</span><span class="skeleton" aria-hidden="true"></span>';
        if(i)li.setAttribute('aria-hidden','true');$('activity').append(li);
      }
    }else if(!entries.length){const li=document.createElement('li');li.className='empty';li.textContent=historyError?'Verlauf konnte nicht geladen werden.':'Noch nichts passiert.';$('activity').append(li);}
    for (const group of groupUnlocks(entries).slice(0,5)) {
      const { time, message } = group;
      const li = document.createElement('li'); li.className = 'activity-item';
      const icon = activityIcon(message);
      const text = activityCopy(group);
      const stamp = document.createElement('time'); stamp.textContent = activityStamp(group);
      li.append(icon, text, stamp); $('activity').append(li);
    }
  }
  function renderBusLog() {
    const log = value('text_sensor', 'Bus telegram log', '');
    if ($('bus-log').dataset.value === log) return;
    $('bus-log').dataset.value = log; $('bus-log').replaceChildren();
    for (const line of log.split(' | ').filter(Boolean)) {
      const match = line.match(/^(\S+)\s+(RX|TX)\s+(\S+)\s+(\S+)$/);
      const row = document.createElement('tr');
      for (const item of match ? [match[1], match[2], german(match[3]).replaceAll('_', ' '), match[4].replace('>', ' → ')] : ['', '', line, '']) {
        const td = document.createElement('td'); td.textContent = item; row.append(td);
      }
      $('bus-log').append(row);
    }
  }
  function loading(id, pending) {
    $(id).classList.toggle('skeleton',pending);$(id).setAttribute('aria-busy',String(pending));
  }
  function render() {
    $('connection').textContent = connectionIssue ? (connected?'Stand nicht bestätigt':'Keine Verbindung') : connected ? 'Verbunden' : entities.size?'Aktualisiere…':'Verbinde…';
    $('connection').setAttribute('aria-busy',String(refreshing));$('connection').title=refreshing?'Letzte Werte bleiben sichtbar. Status wird im Hintergrund geprüft.':''; $('connection').classList.toggle('online', connected&&!connectionIssue);
    const enabled = found('switch', 'Door opener enabled');
    const ready = isOn(enabled);
    $('permission-pill').textContent = !enabled ? '…' : ready ? 'Freigegeben' : 'Gesperrt';
    $('permission-pill').classList.toggle('enabled', ready);
    $('opener-state').textContent = !connected&&connectionIssue ? 'Keine Verbindung' : !enabled ? 'Lade…' : !ready ? 'Gesperrt' : recentResult() ? german(value('text_sensor', 'Last opener result', 'Ready')) : 'Bereit';
    const lastOpen = ringTime(value('text_sensor', 'Last door open', ''));
    $('opener-hint').textContent = connected && enabled && !ready ? 'Unter Einstellungen freigeben' : lastOpen ? 'Zuletzt geöffnet ' + lastOpen : '';
    const cooldown = Date.now() < cooldownUntil;
    $('unlock').disabled = !canOpen() || cooldown;
    $('unlock-label').textContent = busy ? 'Anfrage wird gesendet…' : cooldown ? 'Bitte warten…' : 'Tür öffnen';
    $('permission').closest('.setting-row').dataset.loading=String(!enabled);
    $('permission').indeterminate=!enabled;
    $('permission').checked = ready; $('permission').disabled = !canControl(enabled);
    const hotspot = found('switch', 'Door opener via hotspot');
    $('hotspot').closest('.setting-row').dataset.loading=String(!hotspot);
    $('hotspot').indeterminate=!hotspot;
    $('hotspot').checked = isOn(hotspot); $('hotspot').disabled = !canControl(hotspot);
    $('light').hidden = !found('button', 'Light');
    $('light').disabled = !canControl(found('button','Light'));
    const mode = value('select', 'Auto open');
    for (const button of modeButtons) {
      const active = mode === button.dataset.mode;
      button.setAttribute('aria-checked', String(active));
      button.classList.toggle('active', active);
      button.tabIndex = active || (mode === '—' && button.dataset.mode === 'Off') ? 0 : -1;
      button.disabled = !canControl(found('select','Auto open'));
      button.setAttribute('aria-disabled', String(button.disabled || !!pendingMode));
    }
    $('last-open').textContent = !found('text_sensor','Last door open')?'Lade…':lastOpen||'—';
    $('last-ring').textContent = lastRingText(found('text_sensor', 'Last ring'));
    $('rings-today').textContent = value('sensor', 'Rings today');
    const signal=found('sensor','WiFi signal');const strength=wifiStrength(signal?.value);
    $('wifi-bars').dataset.bars=String(strength.bars);$('wifi-bars').setAttribute('aria-label','WLAN: '+strength.label);
    $('wifi-label').textContent=signal?strength.label:'Lade…';$('wifi-dbm').textContent=signal?'('+Math.round(Number(signal.value))+' dBm)':'—';
    $('api-connected').textContent=!found('binary_sensor','API connected')?'Lade…':isOn(found('binary_sensor','API connected'))?'Verbunden':'Getrennt';
    $('clock-valid').textContent=!found('binary_sensor','Clock valid')?'Lade…':isOn(found('binary_sensor','Clock valid'))?'Synchronisiert':'Nicht synchronisiert';
    $('fallback-ssid').textContent=value('text_sensor','Fallback WiFi SSID','Lade…');
    const uptime = found('sensor', 'Uptime');
    const secs = deviceUptime ? deviceUptime.value + (Date.now() - deviceUptime.at) / 1000 : Number(uptime?.value);
    $('uptime').textContent = (deviceUptime || uptime) && Number.isFinite(secs) ? (secs >= 3600 ? Math.floor(secs / 3600) + 'h ' : '') + Math.floor(secs % 3600 / 60) + 'm' : '—';
    $('ip').textContent = value('text_sensor', 'IP address', 'Lade…');
    const firmware=value('text_sensor','Firmware version','—');
    $('version').textContent=firmware;
    $('version-warning').hidden=firmware==='—'||firmware===UI_VERSION;
    const autoStatus=value('text_sensor','Auto open status','');
    renderAuto(mode, ready, autoStatus);
    for(const [id,domain,name] of [['permission-pill','switch','Door opener enabled'],['last-ring','text_sensor','Last ring'],['last-open','text_sensor','Last door open'],['rings-today','sensor','Rings today'],['wifi-label','sensor','WiFi signal'],['api-connected','binary_sensor','API connected'],['clock-valid','binary_sensor','Clock valid'],['ip','text_sensor','IP address'],['version','text_sensor','Firmware version'],['fallback-ssid','text_sensor','Fallback WiFi SSID']])loading(id,!found(domain,name));
    loading('opener-state',!enabled&&!connectionIssue);
    loading('uptime',!deviceUptime&&!uptime);
    loading('auto-state',mode==='—'||!autoStatus);
    $('auto-state').hidden=mode!=='—'&&mode==='Off';
    $('auto-state').textContent=mode==='—'||!autoStatus?'Lade…':$('auto-state').textContent;
    $('last-raw').textContent = value('text_sensor', 'Last bus telegram', '');
    renderActivity(); renderBusLog(); loadRecent();
    for (const entity of entities.values()) showEntity(entity);
    $('diagnostic-stats').replaceChildren();
    for (const name of ['Bus telegrams received', 'Bus telegrams sent', 'Bus receive errors', 'Bus noise pulses', 'Bus send errors', 'Brownout resets']) {
      const div = document.createElement('div'); div.title = COUNTER_HELP[name] || ''; const label = document.createElement('span'); label.textContent = german(name);
      const number = document.createElement('strong'); number.textContent = value('sensor', name); div.append(label, number); $('diagnostic-stats').append(div);
    }
    preserveControlAppearance();
    renderHealth();
  }
  // A request result is shown for 20 s after it arrives live, then the card returns to "Bereit".
  function recentResult() {
    const e = found('text_sensor', 'Last opener result');
    return fresh(e) && e.receivedAt - connectedAt > 2000 && Date.now() - e.receivedAt < 20000;
  }
  // Mode panel: built once per mode, values updated in place (keeps focus while typing a time).
  let panelMode = null;
  const send = (domain, name, action, params) => change(found(domain, name), action, params);
  function renderAuto(mode, ready, status) {
    const panel = $('auto-panel');
    $('auto-state').textContent = mode === 'Off' || mode === '—' ? '' : pendingMode ? 'Wird übernommen…' : status === 'armed' ? 'Aktiv' : german(status);
    $('auto-state').className = 'pill' + (status === 'armed' ? ' enabled' : status && status !== 'off' ? ' warning' : '');
    $('auto-state').hidden = !$('auto-state').textContent;
    $('auto-help').textContent = found('switch','Door opener enabled') && !ready && mode !== 'Off' && mode !== '—' ? 'Türöffnung ist gesperrt' : '';
    $('auto-help').hidden = !$('auto-help').textContent;
    const required=mode==='Party'?['number/Party mode duration']:mode==='Once'?['number/Once mode timeout']:mode==='Schedule'?[...DAYS.map(([day])=>'switch/Auto open '+day),'switch/Auto open second window','time/Auto open from','time/Auto open until','time/Auto open from 2','time/Auto open until 2']:[];
    const incomplete=required.some(id=>!found(...id.split('/')));
    panel.classList.toggle('settings-loading',incomplete);panel.setAttribute('aria-busy',String(incomplete));
    if(incomplete){panelMode=null;panel.hidden=false;panel.replaceChildren();return;}
    if (panelMode !== mode) {
      panelMode = mode; panel.replaceChildren(); panel.hidden = !['Once', 'Party', 'Schedule'].includes(mode);
      if (mode === 'Once' || mode === 'Party') {
        panel.innerHTML = '<div class="timer"><span class="small-label">ENDET IN</span><strong id="timer">—</strong><span id="timer-end" class="muted"></span></div><div class="duration"><span class="small-label">DAUER</span><div id="chips" class="chips" role="group" aria-label="Dauer"></div></div>';
      } else if (mode === 'Schedule') {
        panel.innerHTML = '<div class="days" role="group" aria-label="Tage">' + DAYS.map(([day, short]) => `<button type="button" class="day" data-day="${day}" aria-pressed="false">${short}</button>`).join('') + '</div>' +
          '<div class="windows"><div class="window"><input type="time" id="from-1" aria-label="Von"><span>–</span><input type="time" id="until-1" aria-label="Bis"></div>' +
          '<div class="window" id="window-2"><input type="time" id="from-2" aria-label="Von"><span>–</span><input type="time" id="until-2" aria-label="Bis"><button type="button" class="icon-button remove" id="remove-2" aria-label="Zweites Zeitfenster entfernen">×</button></div>' +
          '<button type="button" class="chip add" id="add-2">+ Zeitfenster</button></div>';
        for (const button of panel.querySelectorAll('.day')) button.addEventListener('click', () => {
          const entity = found('switch', 'Auto open ' + button.dataset.day);
          change(entity, isOn(entity) ? 'turn_off' : 'turn_on', {}, button);
        });
        for (const [id, name] of [['from-1','Auto open from'],['until-1','Auto open until'],['from-2','Auto open from 2'],['until-2','Auto open until 2']])
          $(id).addEventListener('change', event => { if (event.target.value) send('time', name, 'set', { value: event.target.value }); });
        $('add-2').addEventListener('click', () => send('switch', 'Auto open second window', 'turn_on'));
        $('remove-2').addEventListener('click', () => send('switch', 'Auto open second window', 'turn_off'));
      }
    }
    if (mode === 'Once' || mode === 'Party') {
      const name = mode === 'Party' ? 'Party mode duration' : 'Once mode timeout', unit = mode === 'Party' ? ' h' : ' min';
      const current = Number(value('number', name, ''));
      const remaining = remainingSeconds('Auto open expires', 'Auto open remaining');
      $('timer').textContent = remaining > 0 ? formatCountdown(remaining) : '—';
      const end = Date.parse(value('text_sensor', 'Auto open expires', ''));
      $('timer-end').textContent = Number.isFinite(end) && remaining > 0 ? 'um ' + new Date(end).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
      const choices = durationChoices(mode, current);
      if ($('chips').dataset.choices !== choices.join()) {
        $('chips').dataset.choices = choices.join();
        $('chips').replaceChildren(...choices.map(n => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.value = n; b.textContent = n + unit;
          b.addEventListener('click', () => change(found('number', name), 'set', { value: n }, b)); return b; }));
      }
      for (const b of $('chips').children) { b.classList.toggle('active', Number(b.dataset.value) === current); b.setAttribute('aria-pressed', String(Number(b.dataset.value) === current)); b.disabled = !canControl(found('number',name)); }
    } else if (mode === 'Schedule') {
      for (const button of panel.querySelectorAll('.day')) { const on = isOn(found('switch', 'Auto open ' + button.dataset.day)); button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); button.disabled = !canControl(found('switch','Auto open '+button.dataset.day)); }
      for (const [id, name] of [['from-1','Auto open from'],['until-1','Auto open until'],['from-2','Auto open from 2'],['until-2','Auto open until 2']]) {
        if (document.activeElement !== $(id)) $(id).value = value('time', name, '').slice(0, 5);
        $(id).disabled = !canControl(found('time',name));
      }
      const second = isOn(found('switch', 'Auto open second window'));
      $('window-2').hidden = !second; $('add-2').hidden = second;
      $('add-2').disabled=$('remove-2').disabled=!canControl(found('switch','Auto open second window'));
    }
  }
  function formatDuration(seconds) {
    const n=Math.max(0,Math.ceil(seconds)); return Math.floor(n/3600)>0?Math.floor(n/3600)+' Std. '+Math.floor(n%3600/60)+' Min.':Math.floor(n/60)+' Min. '+n%60+' Sek.';
  }
  function remainingSeconds(expiryName,remainingName) {
    const expiry=Date.parse(value('text_sensor',expiryName,''));
    if(Number.isFinite(expiry)) return Math.max(0,Math.ceil((expiry-Date.now())/1000));
    const e=found('sensor',remainingName); return e?Math.max(0,Number(e.value)-(Date.now()-(e.receivedAt||Date.now()))/1000):0;
  }
  function download(name,data,type='application/json') {
    const url=URL.createObjectURL(new Blob([type==='application/json'?JSON.stringify(data,null,2):data],{type}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function getJson(path, metadata) {
    const response=await fetch(path,{credentials:'same-origin',signal:AbortSignal.timeout(8000),cache:'no-store'});
    if(!response.ok)throw new Error('Gerätedaten konnten nicht gelesen werden ('+response.status+').');
    if(metadata)metadata.revision=response.headers?.get('X-Siedle-History-Revision')??null;
    return response.json();
  }
  async function loadStartup(epoch) {
    const afterRevision=stateRevision;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const data = await getJson('/siedle/status');
        if (epoch !== session) return;
        const {states, ...diagnostics} = data;
        startupDiagnostics = diagnostics;startupSession=epoch;startupAt=Date.now();
        mergeStartupStates(entities, states, Date.now(), {afterRevision,session:epoch});
        refreshing=false;connectionIssue=false;
        if (Number.isFinite(data.uptime)) deviceUptime = {value:data.uptime, at:Date.now()};
        scheduleRender();if(connected&&$('history-panel').open&&historySession!==session)loadHistory();return;
      } catch (_) {
        if (epoch !== session) return;
        if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    if(epoch===session){refreshing=false;connectionIssue=!connected||!fresh(found('switch','Door opener enabled'));scheduleRender();}
    // The event stream still populates states if the small startup read is unavailable.
  }
  async function loadRecent() {
    const activity = found('text_sensor', 'Last activity');
    if (!activity || recentLoading || !connected || refreshing || Date.now() < recentRetryAt) return;
    const last = activity.state ?? '';
    if (recentFor === last && recentSession===session) return;
    const epoch = session;
    recentLoading = true;
    try {
      const data = parseHistoryPage(await getJson('/siedle/history/1'));
      if (epoch !== session) return;
      recentEntries = data; recentFor = last;recentSession=epoch; historyError = null;
    } catch (error) {
      if (epoch !== session) return;
      historyError = error.message; recentRetryAt = Date.now() + 10000;
    } finally {
      if (epoch === session) { recentLoading = false; renderActivity(); }
    }
  }
  let historyLoading=false;
  async function loadHistory() {
    if(historyLoading||!connected)return false;
    const epoch = session;
    historyLoading=true;$('refresh-history').disabled=true;$('long-history').setAttribute('aria-busy','true');
    if(!historyEntries.length)$('history-status').textContent='Lade…';
    try {
      const entries=await readHistorySnapshot(async page=>{
        const metadata={};const data=await getJson('/siedle/history/'+page,metadata);
        if(epoch!==session||!connected)throw new Error('Verbindung geändert.');
        return {entries:data,revision:metadata.revision};
      });
      historyEntries=entries.slice(0,96);historySession=epoch;historyError=null;renderHistory();
      $('history-status').textContent=historyEntries.length+' Einträge';return true;
    }catch(error){
      if(epoch===session){historyError=error.message;$('history-status').textContent=error.message;}
      return false;
    }finally{if(epoch===session){historyLoading=false;$('refresh-history').disabled=!connected;$('long-history').setAttribute('aria-busy','false');}}
  }
  function renderHistory(){
    const filter=$('history-filter').value;
    const entries=groupUnlocks(historyEntries).filter(({message})=>filter==='all'||filter==='ring'&&message.includes('Doorbell')||filter==='unlock'&&/[Uu]nlock/.test(message)||filter==='error'&&/[Bb]locked|[Ff]ailed|[Cc]ancelled|unavailable/.test(message));
    const signature=JSON.stringify([filter,entries,new Date().toDateString()]);if($('long-history').dataset.signature===signature)return;
    $('long-history').dataset.signature=signature;
    $('long-history').replaceChildren();
    for(const parts of entries){const li=document.createElement('li');li.className='history-row';
      const time=document.createElement('time');time.textContent=activityStamp(parts);
      li.append(activityIcon(parts.message),activityCopy(parts),time);$('long-history').append(li);
    }
    if(!entries.length){const li=document.createElement('li');li.className='empty';li.textContent='Keine passenden Aktivitäten.';$('long-history').append(li);}
  }
  $('open-history').addEventListener('click',()=>{$('history-panel').open=true;$('history-panel').scrollIntoView({behavior:'smooth',block:'start'});loadHistory();});
  $('history-panel').addEventListener('toggle',()=>{if($('history-panel').open&&historySession!==session)loadHistory();});
  $('refresh-history').addEventListener('click',loadHistory);$('history-filter').addEventListener('change',renderHistory);
  $('reload-page').addEventListener('click',()=>location.reload());
  const isSetting=id=>{
    const [domain,name]=id.split('/');
    return ['switch','number','time','select'].includes(domain)&&(
      name==='Door opener enabled'||name==='Door opener via hotspot'||name==='Door station address'||name==='Handset address'||name==='Ring command'||
      name==='Party mode duration'||name==='Once mode timeout'||name==='Auto open'||name.startsWith('Auto open '));
  };
  $('export-settings').addEventListener('click',()=>{
    const settings={};for(const [id,e]of entities)if(isSetting(id))settings[id]=e.value??e.state;
    download('siedle-einstellungen.json',{schema:1,firmware:value('text_sensor','Firmware version'),settings});
  });
  $('import-settings').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>32768)throw new Error('Sicherung ist zu groß.');
      const data=JSON.parse(await file.text());if(data.schema!==1||!data.settings||typeof data.settings!=='object')throw new Error('Keine gültige Siedle-Sicherung.');
      const changes=[];
      for(const [id,v]of Object.entries(data.settings)){
        const e=entities.get(id);if(!isSetting(id)||!e)throw new Error('Unbekannte Einstellung: '+id);
        const domain=id.split('/')[0];
        if(domain==='number'&&(!Number.isFinite(Number(v))||Number(v)<Number(e.min_value??0)||Number(v)>Number(e.max_value??10000)))throw new Error('Ungültiger Zahlenwert: '+german(e.name));
        if(domain==='time'&&!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(v)))throw new Error('Ungültige Uhrzeit.');
        if(domain==='select'&&!MODES.some(mode=>mode.value===v))throw new Error('Ungültiger Modus.');
        if(domain==='switch'&&typeof v!=='boolean')throw new Error('Ungültiger Schaltwert.');
        if(String(e.value??e.state)!==String(v))changes.push({id,e,v,domain});
      }
      if(!changes.length){notify('Die Einstellungen sind bereits identisch.');return;}
      const modeEntity=found('select','Auto open');const desiredMode=data.settings['select/Auto open']??modeEntity?.state;
      const currentMode=modeEntity?.state??'Off';
      const plan=restoreModePlan(currentMode,desiredMode,changes.map(c=>c.id));
      // A schedule has no deadline, so it is switched off while its windows change. Once/Party keep their deadline.
      const modeOff=!!modeEntity&&(!plan.preserveMode||currentMode==='Schedule');
      const explanation=plan.preserveMode?(currentMode==='Schedule'?'Der Zeitplan wird währenddessen ausgeschaltet und danach wieder aktiviert.':'Laufende Endzeiten bleiben erhalten.'):plan.needsActivation?'Die Automatik bleibt danach aus. Einmal/Party bitte bewusst neu aktivieren.':'Die Automatik wird währenddessen ausgeschaltet und der Zeitplan zuletzt übernommen.';
      if(!confirm(changes.length+' Einstellungen übernehmen?\n\n'+changes.map(c=>german(c.e.name||c.id.split('/')[1])+': '+german(c.v)).join('\n')+'\n\n'+explanation))return;
      if(modeOff)await request(modeEntity,'set',{option:'Off'});
      for(const c of changes.filter(c=>c.id!=='select/Auto open'))await request(c.e,c.domain==='switch'?(c.v?'turn_on':'turn_off'):'set',c.domain==='switch'?{}:{[c.domain==='select'?'option':'value']:c.v});
      if(modeOff&&plan.modeAfter==='Schedule')await request(modeEntity,'set',{option:'Schedule'});
      notify(plan.needsActivation?'Einstellungen wiederhergestellt. Einmal/Party bleibt aus; bitte bei Bedarf neu aktivieren.':'Einstellungen wiederhergestellt. Laufende Endzeiten bleiben erhalten.');
    }catch(error){notify(error.message,true);}finally{event.target.value='';}
  });
  async function exportDiagnostics(button) {
    if(button.disabled)return;button.disabled=true;
    try {
      const historyRead = await loadHistory();
      const states={};for(const [id,e]of entities)if(!/password|secret|encryption|api.key/i.test(id)&&e.mode!==1)states[id]={state:e.state,value:e.value};
      download('siedle-diagnose.json',{created:new Date().toISOString(),ui:UI_VERSION,firmware:value('text_sensor','Firmware version'),states,diagnostics:startupDiagnostics,connection:{connected,refreshing,confirmed:startupSession===session},history:historyRead?historyEntries:null,historyError:historyRead?null:(historyError||'Keine Verbindung zum Gerät')});
    } catch(error) {notify('Diagnose konnte nicht erstellt werden: '+error.message,true);}
    finally {button.disabled=false;}
  }
  $('export-diagnostics').addEventListener('click',()=>exportDiagnostics($('export-diagnostics')));

  let events;
  function connectEvents() {
    if(events){events.onopen=null;events.onerror=null;events.close();}
    const stream = events = new EventSource('/events');
    let opened=false;
    function markLive() {
      if(events!==stream||events.readyState!==EventSource.OPEN)return false;
      lastEvent=Date.now();
      if(!connected){connected=true;refreshing=entities.size>0;loadStartup(session);scheduleRender();}
      return true;
    }
    events.onopen = () => {
      if(events!==stream)return;
      if(opened){beginRefresh();loadStartup(session);}
      opened=true;connected=true;connectionIssue=false;connectedAt=Date.now();lastEvent=Date.now();scheduleRender();
      if($('history-panel').open&&!refreshing)loadHistory();
    };
    events.onerror = () => { if(events!==stream)return; beginRefresh();connected=false;refreshing=false;connectionIssue=true; scheduleRender(); };
    events.addEventListener('ping', event => {
      if(!markLive())return;
      try { const config = JSON.parse(event.data); if(Number.isFinite(config.uptime))deviceUptime={value:config.uptime,at:Date.now()}; if (typeof config.ota === 'boolean') $('ota-form').hidden = !config.ota; } catch (_) {}
    });
    events.addEventListener('state', event => {
      if(!markLive())return;
      try {
        const state = JSON.parse(event.data);
        if (typeof state.id !== 'string' || !state.id.includes('/')) return;
        entities.set(state.id, { ...entities.get(state.id), ...state, receivedAt:Date.now(),liveRevision:++stateRevision,confirmedSession:session });
        if(refreshing&&fresh(found('switch','Door opener enabled'))&&fresh(found('button','Door opener'))){refreshing=false;connectionIssue=false;if($('history-panel').open&&historySession!==session)loadHistory();}
        if (state.id === 'select/Auto open' && state.state === pendingMode) { pendingMode = null; clearTimeout(modeTimer); }
        scheduleRender();
      } catch (_) { /* A malformed event must not break control of the page. */ }
    });
  }
  connectEvents();
  loadStartup(session);
  let lastResume = -Infinity;
  function resume() {
    if(document.visibilityState==='hidden'||Date.now()-lastResume<1000)return;
    lastResume=Date.now();
    const healthy=events.readyState===EventSource.OPEN&&Date.now()-lastEvent<=45000;
    beginRefresh(healthy);connected=healthy;
    if(!healthy)connectEvents();
    loadStartup(session);scheduleRender();
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveView();else resume();});
  window.addEventListener('focus',resume);
  window.addEventListener('online',resume);
  window.addEventListener('pageshow',event=>{if(event.persisted)resume();});
  // Local UI timer only: no network requests or sensor polling.
  setInterval(() => { if (Date.now() - lastEvent > 45000) {connected = false;connectionIssue=true;} render(); }, 1000);
  window.addEventListener('pagehide', event => { saveView();if (!event.persisted) {session++;connected=false;events.close();} });
  render();
}
