import {getFunctions, httpsCallable} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js';

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function createRasterBooking(app, auth, {games, whiteboard, status, showRows, bookingCall}) {
  const call = bookingCall ?? httpsCallable(getFunctions(app, 'europe-west3'), 'ecwBahnreservierung');
  let imported = [], dates = [], dateKey = '', loaded = false, sequence = 0;
  let writable = new Set(), busy = false, options, formAccount, pending, session = 0;
  // Administrator (Verwaltung): darf alle Reservierungen ändern und löschen.
  let admin = false, editing;
  const uid = () => auth.currentUser?.uid;
  const element = id => document.getElementById(id);
  const pause = () => new Promise(resolve => setTimeout(resolve, 400));

  const resourcePattern = /^(Bahn [1-4]|Vereinsheim)$/;
  const canBookDay = date => writable.has(date);

  async function callWithRetry(data, account) {
    try {
      return await call(data);
    } catch (error) {
      if (!['functions/unauthenticated', 'functions/unavailable', 'functions/deadline-exceeded'].includes(error.code)) throw error;
      await pause();
      if (uid() !== account) throw error;
      return call(data);
    }
  }

  function update(days, force = false) {
    const key = days.join(',');
    if (!loaded || !uid() || (!force && key === dateKey)) return;
    dateKey = key;
    dates = days;
    writable = new Set();
    const request = ++sequence, account = uid();
    void Promise.allSettled(days.map(date => callWithRetry({
      action: 'list', date, view: whiteboard ? 'whiteboard' : games ? 'spiele' : 'reservierungen'
    }, account))).then(results => {
      if (request !== sequence || account !== uid()) return;
      const extra = [];
      results.forEach((result, index) => {
        if (result.status !== 'fulfilled') return;
        if (result.value.data.canBook === true && !games) writable.add(days[index]);
        if (result.value.data.admin === true && !admin) { admin = true; window.ecwRasterAdminChanged?.(true); }
        for (const booking of result.value.data.bookings || []) {
          if ((!whiteboard && !/^[a-f0-9]{64}$/.test(booking.id)) || booking.date !== days[index] ||
              !resourcePattern.test(booking.resource) || !timePattern.test(booking.timeFrom) ||
              !(timePattern.test(booking.timeTo) || booking.timeTo === '24:00')) continue;
          extra.push({
            id: 1000000 + extra.length, liveId: booking.id, own: !games && booking.own === true,
            legacyKey: typeof booking.legacyKey === 'string' ? booking.legacyKey : undefined,
            date: booking.date, resource: booking.resource, timeFrom: booking.timeFrom, timeTo: booking.timeTo,
            bookedBy: typeof booking.bookedBy === 'string' ? booking.bookedBy : '',
            // Anzeige: Anlass mit Name, z. B. Geburtstagsfeier „Mustermann“; für "Ändern" bleiben beide getrennt.
            mode: (booking.mode || 'Reserviert') + (typeof booking.note === 'string' && booking.note ? ' „' + booking.note + '“' : ''),
            baseMode: booking.mode || 'Reserviert',
            note: typeof booking.note === 'string' ? booking.note : '',
            homeTeam: Array.isArray(booking.homeTeam) ? booking.homeTeam : [],
            guestTeam: Array.isArray(booking.guestTeam) ? booking.guestTeam : []
          });
        }
      });
      const denied = whiteboard && results.some(result =>
        result.status === 'rejected' && result.reason?.code === 'functions/permission-denied');
      status.textContent = denied ? 'Dieses Konto hat keine Whiteboard-Lesefreigabe.'
        : results.some(result => result.status === 'rejected')
        ? 'Aktuelle Buchungen konnten nicht vollständig geladen werden.'
        : writable.size ? 'Freies Feld antippen, um eine Bahn oder das Vereinsheim zu reservieren.'
          : games || whiteboard ? 'Reservierungen · Leseansicht' : 'Für dieses Konto ist nur Lesen freigegeben.';
      showRows([...imported, ...extra]);
    });
  }

  function canBook(date, resource, time) {
    return !games && resourcePattern.test(resource) && canBookDay(date)
      && date + ' ' + time >= clock.format(new Date());
  }

  async function openSlot(date, resource, time) {
    if (busy || !canBook(date, resource, time)) return;
    editing = undefined;
    busy = true;
    const account = uid(), openingSession = session;
    try {
      const nextOptions = options ?? (await callWithRetry({action: 'bookingOptions', view: whiteboard ? 'whiteboard' : 'reservierungen'}, account)).data;
      if (openingSession !== session || account !== uid() || !canBook(date, resource, time)) return;
      options = nextOptions;
      if (!Array.isArray(options.players) || typeof options.owner !== 'string') {
        throw new Error('Die Spielerliste fehlt.');
      }
      const booker = element('whiteboard-booker-name');
      const chooseBooker = whiteboard && options.chooseBooker === true;
      element('whiteboard-booker').classList.toggle('hidden', !chooseBooker);
      booker.required = chooseBooker;
      booker.replaceChildren();
      if (chooseBooker) {
        booker.append(new Option('Bitte Namen auswählen', ''),
          ...options.players.map(name => new Option(name, name)));
      }
      formAccount = account;
      pending = undefined;
      element('raster-booking-message').textContent = '';
      window.ecwOpenOriginalBookingForm(date, resource, time, options);
      if (element('clubhouseNote')) element('clubhouseNote').value = '';
    } catch (error) {
      if (account === uid()) status.textContent = 'Buchungsmaske konnte nicht geöffnet werden: ' + (error.message || 'Dienst nicht erreichbar.');
    } finally {
      busy = false;
    }
  }

  function selectedPlayers(side) {
    return Array.from({length: 4}, (_, index) => index + 1)
      .filter(index => element('field_' + side + 'Player' + index).style.display !== 'none')
      .map(index => element(side + 'Player' + index).value)
      .filter(Boolean);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !uid() || formAccount !== uid()) return;
    const values = {
      action: editing ? 'adminReplace' : 'book', date: element('modalBookDate').value,
      resource: element('modalSelectedResource').value,
      timeFrom: element('modalTimeFrom').value, timeTo: element('modalTimeTo').value,
      mode: element('modalTemplateSelect').value,
      homeTeam: selectedPlayers('home'), guestTeam: selectedPlayers('guest')
    };
    if (values.resource === 'Vereinsheim') {
      const note = (element('clubhouseNote')?.value || '').trim();
      if (note) values.note = note;
      // Vorstandssitzung: ausgewählte Vorstandsmitglieder als Teilnehmer
      if (values.mode === 'Vorstandssitzung') { values.homeTeam = window.ecwBoardSelection?.() || []; values.guestTeam = []; }
    }
    const message = element('raster-booking-message');
    if (whiteboard && options?.chooseBooker) {
      values.view = 'whiteboard';
      values.bookedBy = element('whiteboard-booker-name').value;
      if (!values.bookedBy) {
        message.textContent = 'Bitte unter „Gebucht von“ deinen Namen auswählen.';
        return;
      }
    }
    if (!canBook(values.date, values.resource, values.timeFrom) || values.timeFrom >= values.timeTo) {
      message.textContent = 'Bitte einen freien zukünftigen Beginn und eine spätere Endzeit wählen.';
      return;
    }
    if (editing) {
      // Ändern: neue Daten als "booking", alte Buchung über ID bzw. Kennung des Bestands.
      const {action, view, ...booking} = values;
      for (const key of Object.keys(values)) delete values[key];
      Object.assign(values, {action: 'adminReplace', view: 'whiteboard', date: editing.date, booking,
        ...(editing.id ? {id: editing.id} : {key: editing.key})});
    }
    const signature = JSON.stringify(values);
    if (pending?.signature !== signature) pending = {signature, id: crypto.randomUUID()};
    const button = element('modalSubmitBtn');
    busy = button.disabled = true;
    message.textContent = 'Reservierung wird gespeichert …';
    const account = uid();
    try {
      await call({...values, requestId: pending.id});
      if (account !== uid()) return;
      editing = undefined;
      window.closeBookingModal(true);
      update(dates, true);
    } catch (error) {
      if (account === uid()) message.textContent = error.message || 'Buchung konnte nicht gespeichert werden.';
    } finally {
      busy = button.disabled = false;
    }
  }

  async function cancelBooking(booking) {
      if (busy || games || !booking.own || !(booking.liveId || booking.legacyKey) ||
        (!admin && !writable.has(booking.date)) ||
        !confirm(admin ? 'Reservierung von ' + (booking.bookedBy || '–') + ' am ' + booking.date + ' löschen?' : 'Diese eigene Buchung stornieren?')) return;
    busy = true;
    try {
      const request = booking.liveId
        ? {action: 'cancel', date: booking.date, id: booking.liveId}
        : {action: 'cancelImported', date: booking.date, key: booking.legacyKey};
      if (whiteboard && booking.liveId) request.view = 'whiteboard';
      await call(request);
      update(dates, true);
    } catch (error) {
      status.textContent = error.message || 'Stornieren fehlgeschlagen.';
    } finally {
      busy = false;
    }
  }

  // Administrator: Buchungsmaske mit den Daten der Reservierung öffnen; Speichern ersetzt sie.
  async function editBooking(booking) {
    if (busy || !admin || !booking.own || !(booking.liveId || booking.legacyKey)) return;
    if (!canBook(booking.date, booking.resource, booking.timeFrom)) {
      status.textContent = 'Vergangene Reservierungen können nur gelöscht werden.';
      return;
    }
    await openSlot(booking.date, booking.resource, booking.timeFrom);
    if (!options) return;
    editing = {id: booking.liveId, key: booking.legacyKey, date: booking.date};
    element('modalTimeTo').value = booking.timeTo;
    element('modalTemplateSelect').value = booking.baseMode || booking.mode;
    if (element('clubhouseNote')) element('clubhouseNote').value = booking.note || '';
    window.onTemplateChange?.();
    if (booking.resource === 'Vereinsheim' && (booking.baseMode || booking.mode) === 'Vorstandssitzung') window.ecwSetBoardSelection?.(booking.homeTeam || []);
    for (const [side, team] of [['home', booking.homeTeam], ['guest', booking.guestTeam]]) {
      (team || []).forEach((name, index) => {
        const select = element(side + 'Player' + (index + 1));
        if (select) select.value = name;
      });
    }
    window.updateMemberDropdowns?.();
    const booker = element('whiteboard-booker-name');
    if (booker) booker.value = booking.bookedBy || '';
    element('modalTitleHeading').innerText = '✏️ Reservierung ändern';
    window.ecwSetEditingBooking?.(booking.id);
  }

  return {
    setImported(rows) { imported = rows; loaded = true; },
    reset() {
      sequence++; session++; loaded = false; dateKey = ''; imported = []; dates = [];
      writable.clear(); options = undefined; formAccount = undefined; pending = undefined; editing = undefined;
      if (admin) { admin = false; window.ecwRasterAdminChanged?.(false); }
      window.closeBookingModal(true);
    },
    update, canBookDay, canBook, openSlot, submit, cancelBooking, editBooking,
    isAdmin: () => admin, stopEditing() { editing = undefined; }, isBusy: () => busy,
    // Administrator: Spielerliste für „Gebucht von“ (Serienreservierung)
    async players() {
      const account = uid();
      const data = (await callWithRetry({action: 'bookingOptions', view: 'whiteboard'}, account)).data;
      return Array.isArray(data?.players) ? data.players : [];
    },
    // Administrator: Serienreservierung – jeder Termin wird einzeln über den Server gebucht und geprüft.
    async bookSeries(seriesDates, booking, progress) {
      if (!admin || busy) throw new Error('Nur der Administrator darf Serienreservierungen anlegen.');
      busy = true;
      const account = uid(), created = [], skipped = [];
      try {
        for (const date of seriesDates) {
          if (account !== uid()) break;
          if (date + ' ' + booking.timeFrom < clock.format(new Date())) { skipped.push({date, reason: 'liegt in der Vergangenheit'}); continue; }
          progress?.(created.length + skipped.length, seriesDates.length);
          try {
            await callWithRetry({...booking, action: 'book', view: 'whiteboard', date, requestId: crypto.randomUUID()}, account);
            created.push(date);
          } catch (error) {
            skipped.push({date, reason: error.message || 'nicht möglich'});
          }
        }
      } finally {
        busy = false;
      }
      update(dates, true);
      return {created, skipped};
    }
  };
}
