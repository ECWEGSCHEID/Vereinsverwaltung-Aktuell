window.ecwActivationControls = function (container, name, allowed, generate, dialog = container) {
  const heading = document.createElement('h3');
  heading.textContent = 'Smartphone-Zugang · ' + name;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Aktivierungs- oder Rücksetzlink erstellen';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const result = document.createElement('div');
  container.append(heading, button, status, result);

  const kontoFunktion = () => firebase.app().functions('europe-west3').httpsCallable('ecwSmartphoneKonto');
  async function kontoAnlegenAnbieten() {
    const info = (await kontoFunktion()({aktion: 'pruefen', name})).data;
    if (info.vorhanden || !dialog.open || !allowed()) return;
    const box = document.createElement('div');
    box.style.cssText = 'margin-top:10px;padding:10px;border:1px solid #999;border-radius:8px';
    const text = document.createElement('p');
    text.textContent = 'Für „' + name + '“ gibt es noch kein Smartphone-Konto. Es kann jetzt angelegt werden.';
    box.append(text);
    let auswahl = null;
    if (info.verwaist && info.verwaist.length) {
      const label = document.createElement('label');
      label.textContent = 'Wurde das Konto unter einer anderen Schreibweise angelegt? Dann diesen Eintrag ersetzen (altes Konto wird gesperrt):';
      auswahl = document.createElement('select');
      auswahl.style.cssText = 'display:block;width:100%;margin:6px 0';
      auswahl.append(new Option('– nein, neues Konto anlegen –', ''));
      info.verwaist.forEach(n => auswahl.append(new Option(n, n)));
      label.append(auswahl);
      box.append(label);
    }
    const anlegen = document.createElement('button');
    anlegen.type = 'button';
    anlegen.textContent = 'Smartphone-Konto anlegen';
    anlegen.onclick = async () => {
      if (!allowed()) return;
      const ersetzt = auswahl ? auswahl.value : '';
      if (ersetzt && !confirm('„' + ersetzt + '“ durch „' + name + '“ ersetzen?\nDas alte Konto wird gesperrt.')) return;
      anlegen.disabled = true;
      status.textContent = 'Konto wird angelegt …';
      try {
        await kontoFunktion()({aktion: 'anlegen', name, ersetzt});
        box.remove();
        status.textContent = 'Konto angelegt. Link wird erstellt …';
        button.click();
      } catch (e) {
        status.textContent = 'Konto konnte nicht angelegt werden: ' + e.message;
        anlegen.disabled = false;
      }
    };
    box.append(anlegen);
    result.append(box);
  }

  button.onclick = async () => {
    if (!allowed()) return;
    button.disabled = true;
    result.replaceChildren();
    status.textContent = 'Link wird erstellt …';
    try {
      const link = await generate();
      if (!dialog.open || !allowed()) return;
      const url = new URL(link);
      const code = new URLSearchParams(url.hash.slice(1)).get('aktivierung');
      if (url.origin !== 'https://ecwegscheid.github.io' ||
          url.pathname !== '/Vereinsverwaltung-Aktuell/smartphone-mitglieder.html' ||
          !code) throw Error('Ungültiger Link.');
      const qr = qrcode(0, 'M');
      qr.addData(url.href);
      qr.make();
      const picture = document.createElement('img');
      picture.src = qr.createDataURL(5, 20);
      picture.alt = 'Persönlicher QR-Code für ' + name;
      picture.style.cssText = 'display:block;max-width:100%;height:auto;margin:12px auto';
      const field = document.createElement('input');
      field.value = url.href;
      field.readOnly = true;
      field.setAttribute('aria-label', 'Persönlicher Link für ' + name);
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Link kopieren';
      copy.onclick = async () => {
        if (!allowed()) return;
        try {
          await navigator.clipboard.writeText(field.value);
          status.textContent = 'Link kopiert.';
        } catch {
          field.focus();
          field.select();
          status.textContent = 'Link markiert. Mit Strg+C kopieren.';
        }
      };
      const codeLabel = document.createElement('label');
      codeLabel.textContent = 'Aktivierungscode';
      const codeField = document.createElement('input');
      codeField.value = code;
      codeField.readOnly = true;
      codeLabel.append(codeField);
      result.append(picture, codeLabel, field, copy);
      if (typeof navigator.share === 'function') {
        const share = document.createElement('button');
        share.type = 'button';
        share.textContent = 'Link teilen';
        share.onclick = async () => {
          if (!dialog.open || !allowed()) return;
          try {
            await navigator.share({title: 'EC Wegscheid', text: 'Dein persönlicher Link für den Smartphonezugang', url: url.href});
          } catch (error) {
            if (error.name !== 'AbortError') status.textContent = 'Teilen fehlgeschlagen. Du kannst den Link kopieren.';
          }
        };
        result.append(share);
      }
      status.textContent = 'QR-Code scannen oder den Link privat verschicken.';
    } catch (error) {
      if (dialog.open && allowed()) {
        status.textContent = 'Link konnte nicht erstellt werden. ' + error.message;
        // V3.1.254: Fehlt das Smartphone-Konto, kann es hier angelegt werden.
        if (/kein eindeutiges Smartphonekonto|not-found/i.test(error.message + ' ' + (error.code || ''))) {
          kontoAnlegenAnbieten().catch(() => {});
        }
      }
    } finally {
      button.disabled = false;
    }
  };
};

