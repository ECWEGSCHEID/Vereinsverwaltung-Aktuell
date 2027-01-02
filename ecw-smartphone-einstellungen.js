(() => {
  'use strict';
  const groups = {
    members: {
      title: 'Mitglieder',
      qr: 'members',
      entry: 'smartphone-mitglieder.html',
      items: {
        reservation: 'Reservierungssystem', invitations: 'Turniereinladungen', planner: 'Terminplaner', hall: 'Halle',
        games: 'Spiele', tables: 'Tabellen', myresults: 'Meine Ergebnisse', overview: 'Mein Überblick', solo: 'Solo Pyramide Herren', soloFrauen: 'Solo Pyramide Damen'
      }
    },
    admin: {
      title: 'Verwaltung',
      qr: 'admin',
      entry: 'mobile-zugang.html?v=2.5.2',
      items: {
        tileTv: 'Turnierverwaltung', tilePlanner: 'Turnier / Termin anlegen',
        tileBoardPoint: 'Vorstandssitzung', tileWorkPoint: 'Arbeitseinsatz',
        tileNews: 'Vereinsnachrichten',
        tileJm: 'Ziel Jahresmeisterschaft', tileTechnik: 'Technik'
      }
    }
  };
  const documentName = 'smartphoneNavigation';

  function visible(settings, group, key) {
    return settings?.[group]?.[key] !== false;
  }

  function linkUrl(value) {
    try {
      const address = String(value || '').trim();
      if (!address) return '';
      const url = new URL(address, location.href);
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {}
    return '';
  }

  function readLinks(settings, group) {
    const links = settings?.customLinks?.[group];
    return Array.isArray(links) ? links : [];
  }

  function isInvitationRoute(url) {
    const target = new URL(url, location.href);
    const base = new URL('index.html', location.href);
    return target.origin === base.origin &&
      [base.pathname, base.pathname.replace(/index\.html$/, '')].includes(target.pathname) &&
      (['#turniere', '#turniere-monatsuebersicht'].includes(target.hash.toLowerCase()) ||
        target.searchParams.get('turniere') === 'monatsuebersicht' ||
        target.searchParams.get('seite') === 'turniere');
  }

  function internalStartPage(url) {
    const target = new URL(url);
    const base = new URL('index.html', location.href);
    const routes = new Set(['turniere-monatsuebersicht','turniere','turnierliste','turnierplaner','eigene-turniere','nachrichten','fotos','fotos-sponsoren','mannschaften','links','mitglieder','zeitungsberichte','druckdokumente']);
    if (target.origin !== base.origin || ![base.pathname, base.pathname.replace(/index\.html$/, '')].includes(target.pathname)) return null;
    if (!isInvitationRoute(target) && !routes.has(target.hash.slice(1).toLowerCase())) return null;
    target.searchParams.set('smartphoneAnsicht','1');
    return target;
  }

  function openAdminPage(title, url) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', title);
    dialog.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#202023;color:white';
    const layout = document.createElement('div');
    layout.style.cssText = 'height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto';
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.src = url;
    frame.style.cssText = 'width:100%;height:100%;border:0';
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = 'Zurück zum Startmenü';
    back.style.cssText = 'min-height:54px;margin:8px 12px calc(8px + env(safe-area-inset-bottom,0px))';
    back.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    layout.append(frame, back);
    dialog.append(layout);
    document.body.append(dialog);
    dialog.showModal();
  }

  const memberPermissionFields = {
    reservation: 'reservierungenLesen', planner: 'terminplaner', hall: 'halle',
    games: 'spiele', tables: 'tabellen', solo: 'soloPyramide', soloFrauen: 'soloPyramide'
  };

  const invitationsPermissionKey = 'ecw:standard:turniereinladungen';

  function memberFeatureAllowed(permissions, feature) {
    if (feature === 'invitations') return !permissions?.gesperrteLinks?.includes(invitationsPermissionKey);
    if (feature === 'games' && permissions?.spiele === undefined) {
      return permissions?.reservierungenLesen !== false;
    }
    return permissions?.[memberPermissionFields[feature]] !== false;
  }

  function memberLinkKey(item) {
    const url = linkUrl(item?.url);
    return url && item.title ? JSON.stringify([String(item.title), url]) : '';
  }

  // Eigener Link, den es im Mitgliedermenü schon als eingeschalteten festen Punkt gibt (gleicher Name oder Turniereinladungen)
  function builtInDuplicate(settings, item) {
    const name = value => String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('de-DE');
    const url = linkUrl(item?.url);
    return Object.entries(groups.members.items).find(([key, title]) => visible(settings, 'members', key) &&
      (name(title) === name(item?.title) || (key === 'invitations' && url && isInvitationRoute(url))))?.[1] || '';
  }

  function memberItems(settings) {
    const entries = Object.entries(groups.members.items).map(([key, title]) =>
      (key === 'invitations'
        ? {key: invitationsPermissionKey, feature: key, title, custom: true}
        : {key: memberPermissionFields[key], feature: key, title, custom: false}));
    const customKeys = new Set();
    for (const item of readLinks(settings, 'members')) {
      const key = memberLinkKey(item);
      if (!key || customKeys.has(key) || builtInDuplicate(settings, item)) continue;
      customKeys.add(key);
      entries.push({key, title: item.title, custom: true});
    }
    return entries;
  }

  function renderLinks(host, settings, group, openPage, permissions) {
    if (!host) return;
    host.querySelectorAll('[data-smartphone-custom]').forEach(link => link.remove());
    for (const item of readLinks(settings, group)) {
      const url = linkUrl(item?.url);
      if (!url || !item.title || item.visible === false) continue;
      if (group === 'members' && (
        builtInDuplicate(settings, item) ||
        permissions?.gesperrteLinks?.includes(memberLinkKey(item)) ||
        (isInvitationRoute(url) && !memberFeatureAllowed(permissions, 'invitations')) ||
        (permissions?.reservierungenLesen === false && String(item.title).trim().toLocaleLowerCase('de-DE') === 'reservierungssystem')
      )) continue;
      const link = document.createElement('button');
      link.type = 'button';
      link.dataset.smartphoneCustom = '';
      if (group === 'admin') {
        link.className = 'tile';
        const content = document.createElement('span');
        const title = document.createElement('h2');
        title.textContent = item.title;
        content.append(title);
        if (item.requiresLogin) {
          const hint = document.createElement('p');
          hint.textContent = 'Anmeldung auf Zielseite';
          content.append(hint);
        }
        link.append(content);
      } else {
        link.textContent = item.title;
        if (item.requiresLogin) link.title = 'Anmeldung auf Zielseite';
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.setAttribute('aria-hidden','true');
        arrow.textContent = '›';
        link.append(arrow);
      }
      link.addEventListener('click', () => {
        const target = internalStartPage(url);
        if (target && openPage) openPage(item.title, target, link);
        else window.open(url, '_blank', 'noopener,noreferrer');
      });
      host.append(link);
    }
  }

  function startPageLinks(buttons, parent = '') {
    const pages = [];
    for (const button of buttons || []) {
      const title = String(button.t || '').replace(/\s+/g, ' ').trim();
      const label = parent ? parent + ' › ' + title : title;
      if (Array.isArray(button.sub) && button.sub.length) {
        pages.push(...startPageLinks(button.sub, label));
        continue;
      }
      const href = linkUrl(ecwRebaseLocalTournamentUrl(shSafeUrl(button.u)));
      if (title && href && !/#(?:ecw-ergebnisse|ecw-nuetzliches-links)$/.test(href)) pages.push({title, label, href});
    }
    return pages;
  }

  function addLinkEditor(container, item = {}, pages = []) {
    const details = document.createElement('details');
    details.dataset.linkEditor = '';
    details.open = !item.title;
    details.style.margin = '8px 0';
    const summary = document.createElement('summary');
    summary.textContent = item.title || 'Neuer Menüpunkt';
    const row = document.createElement('fieldset');
    row.style.cssText = 'display:grid;gap:6px;margin:6px 0;min-width:0';
    row.innerHTML = '<label>Name des Menüpunkts <input name="title" maxlength="100" required></label><label>Link <input name="url" type="url" placeholder="https://" maxlength="2048" required></label><label><input name="visible" type="checkbox"> Anzeigen</label><label><input name="requiresLogin" type="checkbox"> Zielseite verlangt Anmeldung</label><button type="button">Entfernen</button>';
    const field = name => row.querySelector('[name="' + name + '"]');
    field('title').value = item.title || '';
    field('url').value = item.url || '';
    field('visible').checked = item.visible !== false;
    field('requiresLogin').checked = item.requiresLogin === true;
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.append(new Option('Eigener Link', ''));
    pages.forEach((page, index) => select.append(new Option(page.label, String(index))));
    const selected = pages.findIndex(page => page.href === item.url);
    if (selected >= 0) select.value = String(selected);
    select.addEventListener('change', () => {
      if (!select.value) return;
      const page = pages[Number(select.value)];
      field('title').value = page.title;
      field('url').value = page.href;
    });
    label.append('Seite der Vereinsstartseite ', select);
    row.prepend(label);
    row.querySelector('button').addEventListener('click', () => details.remove());
    details.append(summary, row);
    container.append(details);
    return field('title');
  }

  function applyMembers(settings, openPage, permissions) {
    document.querySelectorAll('#menu [data-mobile-feature]').forEach(button => {
      const feature = button.dataset.mobileFeature;
      button.hidden = !visible(settings, 'members', feature) || !memberFeatureAllowed(permissions, feature);
    });
    renderLinks(document.querySelector('#menu nav'), settings, 'members', openPage, permissions);
  }

  function applyAdmin(settings) {
    for (const id of Object.keys(groups.admin.items)) {
      const tile = document.getElementById(id);
      if (tile) tile.hidden = !visible(settings, 'admin', id);
    }
    renderLinks(document.getElementById('tileTv')?.parentElement, settings, 'admin', openAdminPage);
    const more = document.getElementById('tileMore');
    if (more) more.hidden = ['tileNews', 'tileJm'].every(id => !visible(settings, 'admin', id));
  }

  function settingsRef(db) {
    return db.collection('appSettings').doc(documentName);
  }

  async function open() {
    if (!firebaseAuthUser || appPermissions.admin !== true || isWhiteboardUser()) {
      showToast('Dieser Bereich ist nur für Administratoren freigegeben.');
      return;
    }
    const host = document.getElementById('adminMain');
    const uid = firebaseAuthUser.uid;
    if (typeof unloadMvAdmin === 'function') unloadMvAdmin();
    window.__adminBack = null;
    host.classList.remove('mv-mode');
    host.innerHTML = '<h2>Smartphonezugänge</h2><form id="smartphone-settings-form"><p>Funktionen einblenden oder eigene Links hinzufügen. Die Option „Zielseite verlangt Anmeldung“ zeigt einen Hinweis im Menü. Das Passwort prüft die Zielseite.</p><div id="smartphone-settings-groups" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px"></div><p><button type="submit" disabled>Speichern</button></p><p id="smartphone-settings-status" role="status">Einstellungen werden geladen …</p></form>';
    const qrSection = document.createElement('section');
    const qrHeading = document.createElement('h3');
    qrHeading.textContent = 'QR-Codes zur Anmeldung';
    const qrGrid = document.createElement('div');
    qrGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px';
    // V3.1.168: alle vier Apps einheitlich – Icon, gut lesbarer Link und QR-Code
    for (const app of [
      {file:'smartphone-mitglieder.html', icon:'mitglieder', title:'Mitglieder'},
      {file:'mobile-zugang.html', icon:'verwaltung-mobil', title:'Verwaltung mobil'},
      {file:'startseite.html', icon:'startseite', title:'Startseite'},
      {file:'verwaltung.html', icon:'verwaltung', title:'Verwaltung'}
    ]) {
      const card = document.createElement('div');
      card.style.cssText = 'border:1px solid #ffffff33;border-radius:10px;padding:10px;background:#00000040';
      const label = document.createElement('h4');
      label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:0 0 8px';
      const icon = document.createElement('img');
      icon.src = 'bilder/icon-' + app.icon + '-192.png';
      icon.alt = '';
      icon.width = icon.height = 36;
      icon.style.borderRadius = '8px';
      label.append(icon, app.title);
      const url = new URL(app.file, location.href).href;
      const link = document.createElement('a');
      link.href = url; link.textContent = url; link.target = '_blank'; link.rel = 'noopener';
      link.style.cssText = 'display:block;overflow-wrap:anywhere;margin:0 0 8px;padding:6px 8px;border-radius:6px;background:#fff;color:#111;font:600 13px/1.35 ui-monospace,Consolas,monospace;text-decoration:none';
      const qrBox = document.createElement('div');
      qrBox.style.cssText = 'background:#fff;border-radius:8px;padding:6px;width:160px;margin:0 auto';
      try { const q = qrcode(0, 'M'); q.addData(url); q.make(); qrBox.innerHTML = q.createSvgTag({cellSize: 4, margin: 2, scalable: true}); qrBox.firstElementChild.style.cssText = 'display:block;width:100%;height:auto'; } catch { qrBox.textContent = 'QR-Code nicht verfügbar'; }
      card.append(label, link, qrBox);
      qrGrid.append(card);
    }
    qrSection.append(qrHeading, qrGrid);
    host.append(qrSection);
    const form = host.querySelector('form');
    const status = form.querySelector('[role="status"]');
    const save = form.querySelector('button');
    try {
      const ref = settingsRef(firestoreDb);
      const snapshot = await ref.get({source:'server'});
      if (!form.isConnected || firebaseAuthUser?.uid !== uid) return;
      const settings = snapshot.data();
      const controls = {};
      const editors = {};
      const pages = startPageLinks(typeof SH !== 'undefined' ? SH.buttons : []);
      for (const [key, group] of Object.entries(groups)) {
        const box = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = group.title;
        box.append(legend);
        const entry = document.createElement('a');
        const target = new URL(group.entry, location.href);
        if (window.ECW_APP_VERSION) target.searchParams.set('v', window.ECW_APP_VERSION);
        entry.href = target.href;
        entry.textContent = entry.href;
        entry.target = '_blank';
        entry.rel = 'noopener';
        entry.style.cssText = 'display:block;overflow-wrap:anywhere;margin:6px 0';
        box.append(entry);
        controls[key] = {};
        for (const [id, title] of Object.entries(group.items)) {
          const label = document.createElement('label');
          label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:8px 0';
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.style.width = 'auto';
          checkbox.checked = visible(settings, key, id);
          label.append(checkbox, title);
          box.append(label);
          controls[key][id] = checkbox;
        }
        const links = document.createElement('div');
        const add = document.createElement('button');
        add.type = 'button';
        add.textContent = '+ Menüpunkt hinzufügen';
        add.addEventListener('click', () => addLinkEditor(links, {}, pages).focus());
        for (const link of readLinks(settings, key)) {
          addLinkEditor(links, link, pages);
          const double = key === 'members' && builtInDuplicate(settings, link);
          if (!double) continue;
          const note = document.createElement('div');
          note.className = 'small';
          note.textContent = 'Erscheint am Handy nicht zusätzlich, weil „' + double + '“ oben schon angehakt ist.';
          links.lastElementChild.querySelector('summary').append(note);
        }
        editors[key] = links;
        box.append(links, add);
        form.querySelector('#smartphone-settings-groups').append(box);
      }
      // Laufende Wettbewerbe für "Mein Überblick" (Smartphone Mitglieder).
      const competitionItems = {
        duoCup: 'Duo Cup', frauencup: 'Frauencup', soloPyramide: 'Solo Pyramide',
        montagsSolo: 'Montags Solo Turnier', jahresmeisterschaft: 'Ziel-Jahresmeisterschaft'
      };
      const statusCollection = firestoreDb.collection('smartphoneBetrieb');
      const [competitionSnap, pyramidSnap] = await Promise.all([
        statusCollection.doc('wettbewerbe').get({source:'server'}).catch(() => null),
        statusCollection.doc('soloPyramide').get({source:'server'}).catch(() => null)
      ]);
      if (!form.isConnected || firebaseAuthUser?.uid !== uid) return;
      const competitionState = {...(competitionSnap?.data() || {}), soloPyramide: pyramidSnap?.data()?.aktiv === true};
      const competitionControls = {};
      const competitionBox = document.createElement('fieldset');
      const competitionLegend = document.createElement('legend');
      competitionLegend.textContent = 'Laufende Wettbewerbe (Mitglieder-App und Homepage)';
      const competitionHint = document.createElement('p');
      competitionHint.textContent = 'Angehakte Wettbewerbe laufen gerade. Mitglieder sehen unter „Mein Überblick“, bei welchen sie dabei sind, und unter „Tabellen“ nur die angehakten Wettbewerbe. Dieselbe Auswahl gilt für „Sport › Tabellen“ auf der Homepage. Ist keiner angehakt, entfällt „Tabellen“ am Smartphone. Die Solo Pyramide entspricht dem Schalter aktiv / nicht aktiv der Pyramide.';
      competitionBox.append(competitionLegend, competitionHint);
      for (const [id, title] of Object.entries(competitionItems)) {
        const label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:8px 0';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.style.width = 'auto';
        checkbox.checked = competitionState[id] === true;
        label.append(checkbox, title);
        competitionBox.append(label);
        competitionControls[id] = checkbox;
      }
      form.querySelector('#smartphone-settings-groups').append(competitionBox);

      status.textContent = '';
      save.disabled = false;
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (firebaseAuthUser?.uid !== uid || appPermissions.admin !== true) return;
        save.disabled = true;
        status.textContent = 'Wird gespeichert …';
        try {
          const settings = Object.fromEntries(Object.entries(controls).map(([key, items]) => [
            key, Object.fromEntries(Object.entries(items).map(([id, control]) => [id, control.checked]))
          ]));
          settings.customLinks = {};
          for (const [key, editor] of Object.entries(editors)) {
            settings.customLinks[key] = [];
            for (const row of editor.querySelectorAll('[data-link-editor]')) {
              const field = name => row.querySelector('[name="' + name + '"]');
              const title = field('title').value.trim();
              const url = linkUrl(field('url').value);
              if (!title || !url) {
                status.textContent = 'Bitte einen Namen und einen gültigen HTTPS-Link ohne Zugangsdaten eingeben.';
                (!title ? field('title') : field('url')).focus();
                return;
              }
              settings.customLinks[key].push({
                title, url, visible: field('visible').checked, requiresLogin: field('requiresLogin').checked
              });
            }
          }
          await ref.set(settings, {merge:true});
          let competitionError = '';
          try {
            const changedAt = new Date().toISOString();
            const competitions = {geaendertAm: changedAt};
            for (const id of ['duoCup', 'frauencup', 'montagsSolo', 'jahresmeisterschaft']) competitions[id] = competitionControls[id].checked;
            await statusCollection.doc('wettbewerbe').set(competitions);
            if (competitionControls.soloPyramide.checked !== competitionState.soloPyramide) {
              await statusCollection.doc('soloPyramide').set({aktiv: competitionControls.soloPyramide.checked, geaendertAm: changedAt});
              competitionState.soloPyramide = competitionControls.soloPyramide.checked;
            }
          } catch (error) {
            competitionError = ' Die laufenden Wettbewerbe wurden NICHT gespeichert (' + (error?.code || error?.message || error) +
              ') – ist die Firestore-Regel für smartphoneBetrieb/wettbewerbe eingefügt?';
          }
          for (const editor of Object.values(editors)) {
            for (const row of editor.querySelectorAll('[data-link-editor]')) {
              row.querySelector('summary').textContent = row.querySelector('[name="title"]').value.trim();
              row.open = false;
            }
          }
          status.textContent = 'Gespeichert. Die Smartphones übernehmen die Änderungen automatisch (spätestens nach einer Minute).' + competitionError;
        } catch {
          status.textContent = 'Die Einstellungen konnten nicht gespeichert werden.';
        } finally {
          save.disabled = false;
        }
      });
    } catch {
      status.textContent = 'Die Einstellungen konnten nicht geladen werden.';
    }
  }

  async function tpSmartphoneMemberUid(player, directory){
    const members=directory.data()?.members;
    const matches=Array.isArray(members)?members.filter(entry=>entry?.name===player):[];
    if(matches.length>1||matches.some(entry=>typeof entry.alias!=='string'||!/^[a-f0-9]{32}$/.test(entry.alias))){
      throw Error('Smartphonekonto konnte nicht eindeutig zugeordnet werden.');
    }
    if(player==='Stadler Martin')return 'n9MpiKXZNLap8wsbRcP4fVjrT4D2';
    if(matches.length)return 'ecw-mobile-'+matches[0].alias;
    // Use the same UID convention as account provisioning for players without an account.
    const normalized=player.trim().replace(/\s+/g,' ').toLowerCase();
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('ecw-mobile-v1:'+normalized));
    const alias=Array.from(new Uint8Array(digest).slice(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
    return 'ecw-mobile-'+alias;
  }

  async function tpEditSmartphoneAccess(button,player){
    if(!canEditTpSmartphoneAccess()||!tpPlayers().includes(player))return;
    const adminUid=firebaseAuthUser.uid;
    const currentAdmin=()=>canEditTpSmartphoneAccess()&&firebaseAuthUser.uid===adminUid&&button.isConnected;
    button.disabled=true;
    let dialog;
    try{
      const [directory,settings]=await Promise.all([
        firestoreDb.doc('smartphoneAnmeldung/mitglieder').get({source:'server'}),
        ECWSmartphoneNavigation.settingsRef(firestoreDb).get({source:'server'})
      ]);
      const memberUid=await tpSmartphoneMemberUid(player,directory);
      const access=firestoreDb.collection('smartphoneFreigaben').doc(memberUid);
      const initial=await access.get({source:'server'});
      if(!currentAdmin())return;
      const grants=initial.data()||{};
      dialog=document.createElement('dialog');
      dialog.style.cssText='width:min(92vw,32rem);max-height:85vh;overflow:auto';
      const heading=document.createElement('h3');
      heading.textContent='Smartphone-Freigaben · '+player;
      dialog.append(heading);
      const form=document.createElement('form');
      const items=ECWSmartphoneNavigation.memberItems(settings.data());
      const controls=items.map(item=>{
        const row=document.createElement('label');
        row.style.cssText='display:flex;align-items:center;gap:.65em;margin:.65em 0';
        const checkbox=document.createElement('input');
        checkbox.type='checkbox';
        checkbox.style.width='auto';
        checkbox.checked=item.custom?!grants.gesperrteLinks?.includes(item.key):ECWSmartphoneNavigation.memberFeatureAllowed(grants,item.feature);
        row.append(checkbox,document.createTextNode(item.title));
        form.append(row);
        return {item,checkbox};
      });
      const cancel=document.createElement('button');
      cancel.type='button';
      cancel.textContent='Abbrechen';
      cancel.addEventListener('click',()=>dialog.close());
      const submit=document.createElement('button');
      submit.type='submit';
      submit.textContent='Speichern';
      form.append(cancel,submit);
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      dialog.append(form, status);
      if (window.ecwActivationControls) {
        window.ecwActivationControls(dialog, player, currentAdmin, async () => {
          const call = firebase.app().functions('europe-west3').httpsCallable('ecwSmartphoneAktivierungslink');
          return (await call({name: player})).data.link;
        });
      }
      document.body.append(dialog);
      const fingerprint=snapshot=>JSON.stringify(Object.entries(snapshot.data()||{}).sort(([a],[b])=>a.localeCompare(b)));
      form.addEventListener('submit',async event=>{
        event.preventDefault();
        if(!currentAdmin())return dialog.close();
        submit.disabled=cancel.disabled=true;
        try{
          const updated={gesperrteLinks:[]};
          for(const {item,checkbox} of controls){
            if(!item.custom)updated[item.key]=checkbox.checked;
            else if(!checkbox.checked)updated.gesperrteLinks.push(item.key);
          }
          await firestoreDb.runTransaction(async transaction=>{
            const snapshot=await transaction.get(access);
            if(!currentAdmin())throw Error('Adminsitzung geändert');
            if(fingerprint(snapshot)!==fingerprint(initial))throw Error('Freigaben wurden zwischenzeitlich geändert');
            transaction.set(access,updated);
          });
          showToast('Smartphone-Freigaben gespeichert');
          dialog.close();
        }catch(error){
          status.textContent = error.code === 'permission-denied'
            ? 'Firebase verweigert das Speichern der Menüfreigaben. Bitte den Regelblock smartphoneFreigaben prüfen.'
            : 'Freigaben konnten nicht gespeichert werden: ' + error.message;
        }finally{
          submit.disabled=cancel.disabled=false;
        }
      });
      dialog.addEventListener('cancel',event=>{if(submit.disabled)event.preventDefault();});
      dialog.addEventListener('close',()=>{dialog.remove();button.disabled=false;},{once:true});
      dialog.showModal();
    }catch(error){
      dialog?.remove();
      showToast('Freigaben konnten nicht geladen werden: '+error.message,8000);
    }finally{
      if(!dialog?.open)button.disabled=false;
    }
  }

  window.tpEditSmartphoneAccess = tpEditSmartphoneAccess;
  window.ECWSmartphoneNavigation = {documentName, settingsRef, applyMembers, applyAdmin, isInvitationRoute, memberItems, memberFeatureAllowed, open};
})();
