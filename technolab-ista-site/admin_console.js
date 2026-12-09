/* ============================================================================
   CONSOLE D'ADMINISTRATION — TechnoLAB-ISTA
   ----------------------------------------------------------------------------
   Une page de réglages à gauche, des formulaires à droite : rien à cliquer sur
   le site, rien à taper en code. Chaque écran correspond à ce que vous voulez
   faire :

     ▪ Vue d'ensemble      → où en est le site, que publier
     ▪ Annonces « À la une » → liste avec ▲ ▼ Modifier Supprimer
     ▪ Actualités          → liste avec ▲ ▼ Modifier Supprimer
     ▪ Services & prix     → liste avec ▲ ▼ Modifier Supprimer
     ▪ Photos              → ajout (compressé) et suppression
     ▪ Agenda              → dates, titres, lieux
     ▪ Pages du site       → tous les textes, un champ par texte, avec aperçu
     ▪ Coordonnées         → téléphone, e-mail, adresse, horaires
     ▪ Réglages            → mot de passe, export, publication

   Le contenu publié est partagé (module IstaSync) ; les textes d'origine
   restent dans le fichier comme secours.
   ========================================================================== */
(function (W, D) {
  'use strict';

  var CON = {};
  W.IstaConsole = CON;

  /* ------------------------------------------------------------- utilitaires */
  function $(s, r) { return (r || D).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); }
  function el(tag, cls, html) {
    var e = D.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function val(v, fb) {
    if (v === undefined || v === null) return fb === undefined ? '' : fb;
    if (typeof v === 'object') return (v.v !== undefined ? v.v : (v.src !== undefined ? v.src : (v.value !== undefined ? v.value : (fb || ''))));
    return v;
  }
  function toast(msg, kind) {
    var t = D.getElementById('ista-con-toast');
    if (!t) { t = el('div', '', ''); t.id = 'ista-con-toast'; D.body.appendChild(t); }
    t.className = 'show ' + (kind || 'ok');
    t.textContent = msg;
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.className = ''; }, 4200);
  }
  CON.toast = toast;

  function sync() { return W.IstaSync || null; }
  function published() { return (W.ISTA_PUBLISHED && W.ISTA_PUBLISHED.data) || {}; }
  function cloudOnline() { var s = sync(); return !!(s && s.state && s.state.online); }
  function authed() { var s = CON.veState; return !!(s && s.authed); }

  /* ======================================================== CHARGEMENT DES DONNÉES
     Le contenu publié et le contenu d'origine sont fusionnés : on part du
     fichier (secours) et on écrase avec ce qui a été publié. */
  function seed() {
    var A = W.IstaAdmin;
    if (A && typeof A.seed === 'function') { try { return A.seed(); } catch (e) {} }
    return { pages: {}, contact: {}, footer: {}, annonce: {}, popup: {}, popinfo: {}, reserved: {},
             events: [], news: [], videos: [], social: [], gallery: [] };
  }

  function currentData() {
    return CON.data;
  }

  function loadData() {
    var base = seed();
    var pub = published();
    var st = (W.IstaAdmin && W.IstaAdmin.state) || null;
    if (st && st.pages && Object.keys(st.pages).length) base = JSON.parse(JSON.stringify(st));

    /* textes/pages */
    base.pages = base.pages || {};
    Object.keys(pub.texts || {}).forEach(function (k) {
      var p = String(k).split('|');
      if (p[0] !== 't') return;
      var v = val(pub.texts[k]);
      if (p[1] === 'site') return;
      base.pages[p[1]] = base.pages[p[1]] || {};
      var idx = parseInt(p[2], 10);
      base.pages[p[1]][idx === 0 ? 'title' : idx === 1 ? 'lead' : idx === 2 ? 'text' : 'extra' + idx] = v;
    });
    /* rubriques communes : ce qui est publié prime */
    var a = (pub.annonce && Object.keys(pub.annonce).length) ? pub.annonce : {};
    base.annonce = Object.assign({}, base.annonce || {}, a, {
      badge: val(pub.texts && pub.texts['t|site|0'], (base.annonce || {}).badge),
      title: val(pub.texts && pub.texts['t|site|1'], (base.annonce || {}).title),
      text: val(pub.texts && pub.texts['t|site|2'], (base.annonce || {}).text),
      deadline: val(pub.texts && pub.texts['t|site|3'], (base.annonce || {}).deadline)
    });
    var piPub = (pub.popinfo && Object.keys(pub.popinfo).length) ? pub.popinfo : {};
    var rsPub = (pub.reserved && Object.keys(pub.reserved).length) ? pub.reserved : {};
    base.popinfo = Object.assign({}, base.popinfo || {}, piPub, {
      label: val(pub.texts && pub.texts['t|site|4'], (base.popinfo || {}).label),
      title: val(pub.texts && pub.texts['t|site|5'], (base.popinfo || {}).title),
      text: val(pub.texts && pub.texts['t|site|6'], (base.popinfo || {}).text)
    });
    base.reserved = Object.assign({}, base.reserved || {}, rsPub, {
      title: val(pub.texts && pub.texts['t|site|7'], (base.reserved || {}).title),
      text: val(pub.texts && pub.texts['t|site|8'], (base.reserved || {}).text)
    });

    /* listes */
    var coll = pub.collections || {};
    ['news', 'events', 'services', 'actus', 'photos', 'videos', 'gallery', 'rubriques'].forEach(function (k) {
      if (coll[k] && coll[k].length) base[k] = coll[k].slice();
    });
    /* les ajouts de l'ancien éditeur visuel restent visibles */
    if (coll.actus && coll.actus.length) {
      base.news = (base.news || []).concat(coll.actus.map(function (it, i) {
        return { id: it.id || uid(), badge: it.date || 'Actualité', title: it.title, desc: it.text,
                 image: it.image, price: it.price, extra: true };
      }));
    }
    if (coll.services && coll.services.length) {
      base.services = (base.services || []).concat(coll.services);
    }
    base.gallery = base.gallery && base.gallery.length ? base.gallery : (W.ISTA_GALLERY_SEED || []);
    base.contact = Object.assign({}, base.contact || {});
    base.footer = Object.assign({}, base.footer || {});
    CON.data = base;
    return base;
  }
  CON.loadData = loadData;

  /* ------------------------------------------------ publication / brouillon
     Tout passe par la même fonction : dossier « textes + collections » envoyé
     au serveur (ou stocké localement), puis appliqué immédiatement. */
  var dirty = false;
  function touch() {
    dirty = true;
    var b = D.getElementById('ista-con-publish');
    if (b) { b.disabled = false; b.classList.add('dirty'); }
    var ind = D.getElementById('ista-con-dirty');
    if (ind) ind.textContent = 'modifications non publiées';
  }
  CON.touch = touch;

  function asFlat(data) {
    /* les annonces : liste complète + l'annonce mise en avant */
    var anList = (data.annonce && data.annonce.items) || [];
    var texts = {}, images = {};
    Object.keys(data.pages || {}).forEach(function (pid) {
      var p = data.pages[pid] || {};
      if (p.title !== undefined) texts['t|' + pid + '|0'] = { v: p.title, o: '' };
      if (p.lead !== undefined) texts['t|' + pid + '|1'] = { v: p.lead, o: '' };
      if (p.text !== undefined) texts['t|' + pid + '|2'] = { v: p.text, o: '' };
      if (p.banner) images['i|' + pid + '|0'] = { src: p.banner };
    });
    var an = data.annonce || {}, pi = data.popinfo || {}, rs = data.reserved || {};
    if (an.badge !== undefined) texts['t|site|0'] = { v: an.badge, o: '' };
    if (an.title !== undefined) texts['t|site|1'] = { v: an.title, o: '' };
    if (an.text !== undefined) texts['t|site|2'] = { v: an.text, o: '' };
    if (an.deadline !== undefined) texts['t|site|3'] = { v: an.deadline, o: '' };
    if (pi.label !== undefined) texts['t|site|4'] = { v: pi.label, o: '' };
    if (pi.title !== undefined) texts['t|site|5'] = { v: pi.title, o: '' };
    if (pi.text !== undefined) texts['t|site|6'] = { v: pi.text, o: '' };
    if (rs.title !== undefined) texts['t|site|7'] = { v: rs.title, o: '' };
    if (rs.text !== undefined) texts['t|site|8'] = { v: rs.text, o: '' };

    return {
      version: 1,
      pages: data.pages || {},
      contact: data.contact || {},
      footer: data.footer || {},
      annonce: Object.assign({}, data.annonce || {}, { items: anList }),
      popup: data.popup || {},
      popinfo: data.popinfo || {},
      reserved: data.reserved || {},
      events: data.events || [],
      news: data.news || [],
      videos: data.videos || [],
      social: data.social || [],
      gallery: data.gallery || [],
      services: data.services || [],
      videos: data.videos || [],
      rubriques: data.rubriques || [],
      texts: texts,
      textsByPage: data.pages || {},
      images: images,
      collections: {
        services: data.services || [],
        photos: data.gallery || [],
        events: data.events || [],
        news: data.news || [],
        videos: data.videos || []
      }
    };
  }
  CON.asFlat = asFlat;

  function save() {
    var s = sync();
    var payload = asFlat(CON.data);
    if (!s) { applyLocal(payload); toast('Enregistré sur cet appareil.'); return Promise.resolve({ ok: true }); }
    var pass = CON.password || '';
    return s.publish(payload, pass).then(function (r) {
      if (r.ok) {
        dirty = false;
        var b = D.getElementById('ista-con-publish');
        if (b) { b.classList.remove('dirty'); }
        var ind = D.getElementById('ista-con-dirty');
        if (ind) ind.textContent = 'version ' + r.version + ' en ligne';
        W.ISTA_PUBLISHED = { version: r.version, updatedAt: new Date().toISOString(), data: payload };
        if (typeof W.istaApplyPublished === 'function') { try { W.istaApplyPublished(W.ISTA_PUBLISHED); } catch (e) {} }
        toast(r.mode === 'server'
          ? '✅ Enregistré et publié pour tout le monde ! (version ' + r.version + ')'
          : '✅ Enregistré sur cet appareil (mode aperçu).');
        return r;
      }
      toast(r.raison || 'Publication impossible.', 'err');
      return r;
    });
  }
  CON.save = save;

  function applyLocal(payload) {
    W.ISTA_PUBLISHED = { version: 1, updatedAt: new Date().toISOString(), data: payload };
    if (typeof W.istaApplyPublished === 'function') { try { W.istaApplyPublished(W.ISTA_PUBLISHED); } catch (e) {} }
  }

  /* ================================================================ STYLES */
  var CSS = [
    '#ista-con{position:fixed;inset:0;z-index:99970;display:flex;background:#f4f5f8;',
    '  font:400 14px/1.5 Poppins,system-ui,-apple-system,Segoe UI,sans-serif;color:#1c2c3b;}',
    '#ista-con *{box-sizing:border-box;}',
    '#ista-con-side{width:262px;flex:0 0 262px;background:#0f2a44;color:#fff;display:flex;flex-direction:column;',
    '  padding:18px 14px;overflow-y:auto;}',
    '#ista-con-side .brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px;letter-spacing:.01em;',
    '  padding:2px 8px 16px;}',
    '#ista-con-side .brand i{width:9px;height:9px;background:#da9d3c;border-radius:2px;display:inline-block;}',
    '#ista-con-side nav{display:flex;flex-direction:column;gap:3px;}',
    '#ista-con-side nav button{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;',
    '  background:transparent;color:rgba(255,255,255,.82);font:inherit;font-size:13.5px;padding:10px 11px;',
    '  border-radius:9px;cursor:pointer;transition:background .15s,color .15s;}',
    '#ista-con-side nav button:hover{background:rgba(255,255,255,.09);color:#fff;}',
    '#ista-con-side nav button.on{background:#da9d3c;color:#0f2a44;font-weight:700;}',
    '#ista-con-side nav button svg{width:17px;height:17px;flex:0 0 17px;}',
    '#ista-con-side .foot{margin-top:auto;padding-top:16px;display:flex;flex-direction:column;gap:8px;}',
    '#ista-con-side .foot button{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);',
    '  color:#fff;font:inherit;font-size:12.5px;padding:9px;border-radius:9px;cursor:pointer;}',
    '#ista-con-side .foot button:hover{background:rgba(255,255,255,.14);}',
    '#ista-con-main{flex:1;display:flex;flex-direction:column;min-width:0;}',
    '#ista-con-top{display:flex;align-items:center;gap:14px;padding:12px 20px;background:#fff;',
    '  border-bottom:1px solid #e2e6ec;}',
    '#ista-con-top h1{font-size:16px;margin:0;font-weight:700;}',
    '#ista-con-top .sub{font-size:12px;color:#68798b;}',
    '#ista-con-top .grow{flex:1;}',
    '#ista-con-publish{background:#1a9e5c;color:#fff;border:0;border-radius:10px;padding:12px 18px;',
    '  font:700 13px/1 Poppins,sans-serif;letter-spacing:.03em;cursor:pointer;}',
    '#ista-con-publish:hover{background:#17b268;}',
    '#ista-con-publish.dirty{box-shadow:0 0 0 3px rgba(26,158,92,.25);}',
    '#ista-con-publish:disabled{opacity:.6;cursor:default;}',
    '#ista-con-body{padding:22px;overflow-y:auto;flex:1;}',
    '#ista-con-body .wrap{max-width:900px;margin:0 auto;}',
    '.con-card{background:#fff;border:1px solid #e2e6ec;border-radius:14px;padding:18px 20px;margin-bottom:16px;',
    '  box-shadow:0 1px 2px rgba(16,35,54,.04);}',
    '.con-card h2{margin:0 0 4px;font-size:15px;}',
    '.con-card .hint{font-size:12.5px;color:#6b7c8d;margin:0 0 14px;}',
    '.con-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;}',
    '.con-grid.one{grid-template-columns:1fr;}',
    '@media (max-width:820px){.con-grid{grid-template-columns:1fr;}',
    '  #ista-con-side{width:78px;flex:0 0 78px;padding:14px 8px;}',
    '  #ista-con-side .brand span,#ista-con-side nav button span{display:none;}',
    '  #ista-con-body{padding:14px;}}',
    '.con-field{display:flex;flex-direction:column;gap:5px;}',
    '.con-field label{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#57697b;}',
    '.con-field input,.con-field textarea,.con-field select{border:1px solid #cfd7e0;border-radius:9px;',
    '  padding:10px 12px;font:inherit;font-size:13.5px;color:#1c2c3b;background:#fff;width:100%;}',
    '.con-field textarea{min-height:86px;resize:vertical;}',
    '.con-field input:focus,.con-field textarea:focus{outline:2px solid #da9d3c;outline-offset:1px;border-color:#da9d3c;}',
    '.con-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;}',
    '.con-btn{border:1px solid #cfd7e0;background:#fff;color:#1c2c3b;border-radius:9px;padding:9px 14px;',
    '  font:600 13px/1 Poppins,sans-serif;cursor:pointer;}',
    '.con-btn:hover{background:#f2f5f9;}',
    '.con-btn.primary{background:#0f2a44;border-color:#0f2a44;color:#fff;}',
    '.con-btn.primary:hover{background:#163957;}',
    '.con-btn.gold{background:#da9d3c;border-color:#da9d3c;color:#0f2a44;}',
    '.con-btn.danger{color:#a3261c;border-color:#e6c3bf;}',
    '.con-btn.sm{padding:7px 10px;font-size:12px;}',
    '.con-item{display:flex;gap:14px;align-items:flex-start;border:1px solid #e6ebf1;border-radius:12px;',
    '  padding:12px 14px;margin-bottom:10px;background:#fbfcfd;}',
    '.con-item .pic{width:76px;height:62px;flex:0 0 76px;border-radius:8px;overflow:hidden;background:#0f2a44;',
    '  display:flex;align-items:center;justify-content:center;color:#da9d3c;font-size:20px;}',
    '.con-item .pic img{width:100%;height:100%;object-fit:cover;display:block;}',
    /* galerie : vraies vignettes, assez grandes pour reconnaître la photo */
    '.con-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;}',
    '.con-thumb{background:#fff;border:1px solid #e6ebf1;border-radius:12px;overflow:hidden;',
    '  display:flex;flex-direction:column;}',
    '.con-thumb .ph{position:relative;aspect-ratio:4/3;background:#eef1f5;display:flex;align-items:center;',
    '  justify-content:center;overflow:hidden;}',
    '.con-thumb .ph img{width:100%;height:100%;object-fit:cover;display:block;}',
    '.con-thumb .ph .none{font-size:12px;color:#8b9aa8;text-align:center;padding:10px;}',
    '.con-thumb .meta{padding:10px 12px;display:flex;flex-direction:column;gap:6px;flex:1;}',
    '.con-thumb .meta b{font-size:13px;color:#0f2a44;line-height:1.35;}',
    '.con-thumb .meta small{color:#6b7c8d;font-size:11.5px;}',
    '.con-thumb .ops{display:flex;gap:6px;padding:0 12px 12px;flex-wrap:wrap;}',
    '.con-thumb .ops button{flex:1;min-width:0;}',
    '.con-thumb .ops .mv{flex:0 0 40px;}',
    '.con-item .txt{flex:1;min-width:0;}',
    '.con-item .txt b{display:block;font-size:13.5px;color:#0f2a44;}',
    '.con-item .txt small{color:#6b7c8d;font-size:11.5px;}',
    '.con-item .txt p{margin:4px 0 0;font-size:12.5px;color:#41525f;}',
    '.con-item .ord{display:flex;flex-direction:column;gap:4px;}',
    '.con-item .actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;}',
    '.con-empty{border:1px dashed #cfd7e0;border-radius:12px;padding:22px;text-align:center;color:#7b8b9a;',
    '  font-size:13px;background:#fafbfc;}',
    '.con-note{background:#fff7e6;border:1px solid #f0d9a8;border-radius:10px;padding:11px 13px;font-size:12.5px;',
    '  color:#6b5324;margin-bottom:14px;}',
    '.con-state{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:#41525f;}',
    '.con-state i{width:8px;height:8px;border-radius:50%;background:#9aa9b7;display:inline-block;}',
    '.con-state.on i{background:#1a9e5c;}',
    '.con-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:6px;}',
    '.con-kpi div{background:#f7f9fb;border:1px solid #e6ebf1;border-radius:11px;padding:12px;}',
    '.con-kpi b{display:block;font-size:22px;color:#0f2a44;}',
    '.con-kpi small{color:#6b7c8d;font-size:11.5px;}',
    '#ista-con-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);',
    '  background:#0f2a44;color:#fff;padding:13px 20px;border-radius:11px;font-size:13px;z-index:99999;',
    '  opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;max-width:90vw;text-align:center;}',
    '#ista-con-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}',
    '#ista-con-toast.err{background:#a3261c;}',
    '.con-modal{position:fixed;inset:0;background:rgba(9,24,39,.55);z-index:99980;display:flex;align-items:center;',
    '  justify-content:center;padding:18px;overflow-y:auto;}',
    '.con-modal .box{background:#fff;border-radius:16px;max-width:620px;width:100%;padding:22px;',
    '  box-shadow:0 30px 60px -20px rgba(9,24,39,.55);max-height:92vh;overflow-y:auto;}',
    '.con-modal h2{margin:0 0 3px;font-size:17px;}',
    '.con-modal .sub{font-size:12.5px;color:#6b7c8d;margin:0 0 16px;}',
    '.con-modal .foot{display:flex;gap:10px;justify-content:flex-end;margin-top:18px;}',
    '.con-prev{background:#0f2a44;color:#fff;border-radius:11px;padding:14px 16px;margin-top:6px;}',
    '.con-prev .k{font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:#da9d3c;font-weight:700;}',
    '.con-prev b{display:block;font-size:15px;margin-top:4px;}',
    '.con-prev p{margin:6px 0 0;font-size:12px;color:rgba(255,255,255,.82);}'
  ].join('\n');

  function ensureCSS() {
    if (D.getElementById('ista-con-css')) return;
    var st = D.createElement('style');
    st.id = 'ista-con-css';
    st.textContent = CSS;
    (D.head || D.documentElement).appendChild(st);
  }

  /* ============================================================== ÉCRANS */
  var SCREENS = [
    { id: 'home', label: 'Vue d’ensemble', icon: 'grid', render: screenHome },
    { id: 'annonces', label: 'Annonces « À la une »', icon: 'bell', render: screenAnnonces,
      list: function () { return CON.data.annonce.items; },
      itemTitle: function (it) { return it.title || '(sans titre)'; },
      listName: 'annonce',
      fields: [
        { k: 'badge', label: 'Étiquette / date (au-dessus du titre)', ph: '📢 Annonce importante • 16 Nov 2026' },
        { k: 'title', label: 'Titre de l’annonce', ph: 'Rentrée académique : inscriptions ouvertes' },
        { k: 'text', label: 'Texte', type: 'textarea', ph: 'Les inscriptions sont officiellement ouvertes…' },
        { k: 'deadline', label: 'Date limite (facultatif)', ph: 'Date limite : 30 septembre 2026' },
        { k: 'points', label: 'Points à retenir (un par ligne)', type: 'lines',
          ph: 'Date limite de dépôt : 30 septembre 2026' }
      ] },
    { id: 'news', label: 'Actualités', icon: 'news', render: screenNews,
      list: function () { return CON.data.news; }, listName: 'actualité',
      itemTitle: function (it) { return it.title || '(sans titre)'; },
      fields: [
        { k: 'badge', label: 'Étiquette / date', ph: 'Innovation • 15 Nov 2026' },
        { k: 'title', label: 'Titre', ph: 'Hackathon IA & Agriculture au TechnoLAB Lab' },
        { k: 'desc', label: 'Résumé', type: 'textarea', ph: 'Deux lignes suffisent.' },
        { k: 'image', label: 'Photo (facultatif)', type: 'image' }
      ] },
    { id: 'services', label: 'Services & prix', icon: 'box', render: screenServices,
      list: function () { return CON.data.services; }, listName: 'service',
      itemTitle: function (it) { return it.title || '(sans titre)'; },
      fields: [
        { k: 'title', label: 'Nom du service / de la formation', ph: 'Licence Réseaux & Cybersécurité' },
        { k: 'text', label: 'Description', type: 'textarea', ph: 'Trois ans, diplôme habilité CAMES.' },
        { k: 'price', label: 'Prix (facultatif)', ph: '250 000 FCFA / an' },
        { k: 'image', label: 'Photo (facultatif)', type: 'image' }
      ] },
    { id: 'photos', label: 'Photos', icon: 'image', render: screenPhotos,
      list: function () { return CON.data.gallery; }, listName: 'photo',
      itemTitle: function (it) { return it.cap || it.title || '(sans légende)'; },
      fields: [
        { k: 'img', label: 'La photo', type: 'image' },
        { k: 'cap', label: 'Légende', ph: 'Remise de diplômes 2026' },
        { k: 'cat', label: 'Catégorie (facultatif)', ph: 'Vie du campus' }
      ] },
    { id: 'agenda', label: 'Agenda', icon: 'cal', render: screenAgenda,
      list: function () { return CON.data.events; }, listName: 'date',
      itemTitle: function (it) { return it.title || '(sans titre)'; },
      fields: [
        { k: 'date', label: 'Date', ph: '14 Oct 2026' },
        { k: 'title', label: 'Intitulé', ph: 'Rentrée académique 2026-2027' },
        { k: 'meta', label: 'Lieu / heure', ph: 'Cérémonie • 09:00 • Campus ACI 2000' },
        { k: 'desc', label: 'Détail (facultatif)', type: 'textarea' }
      ] },
    { id: 'rubriques', label: 'Rubriques', icon: 'layout', render: screenRubriques,
      list: function () { return CON.data.rubriques; }, listName: 'rubrique',
      itemTitle: function (it) { return it.title || it.anchor || '(sans titre)'; },
      fields: [
        { k: 'title', label: 'Titre de la rubrique', ph: 'Nos partenaires' },
        { k: 'text', label: 'Texte (facultatif)', type: 'textarea', ph: 'Quelques mots présentant la rubrique.' },
        { k: 'image', label: 'Photo (facultatif)', type: 'image' },
        { k: 'pages', label: 'Afficher sur quelles pages', type: 'pages' }
      ] },
    { id: 'videos', label: 'Vidéos', icon: 'play', render: screenVideos,
      list: function () { return CON.data.videos; }, listName: 'vidéo',
      itemTitle: function (it) { return it.title || '(sans titre)'; },
      fields: [
        { k: 'link', label: 'Lien de la vidéo (YouTube)', ph: 'https://www.youtube.com/watch?v=…' },
        { k: 'title', label: 'Titre affiché', ph: 'Remise de diplômes 2026' },
        { k: 'badge', label: 'Étiquette (facultatif)', ph: 'Cérémonie • Juin 2026' }
      ] },
    { id: 'pages', label: 'Textes des pages', icon: 'doc', render: screenPages },
    { id: 'contact', label: 'Coordonnées', icon: 'phone', render: screenContact },
    { id: 'settings', label: 'Réglages & mot de passe', icon: 'cog', render: screenSettings }
  ];

  var ICONS = {
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M10.5 20a1.8 1.8 0 0 0 3 0"/>',
    news: '<path d="M4 5h12v14H6a2 2 0 0 1-2-2z"/><path d="M16 9h4v8a2 2 0 0 1-2 2h-2"/><path d="M7 9h6M7 13h6"/>',
    box: '<path d="M12 3 3 7.5v9L12 21l9-4.5v-9L12 3z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m21 15-5-5L5 20"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 12h6M9 16h6"/>',
    phone: '<path d="M5 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L15 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 6 3-6 3z"/>',
    layout: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L6 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5c.1-.3.1-.7.1-1z"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  /* ------------------------------------------------------------ vue d'ensemble */
  function screenHome() {
    var d = CON.data;
    var online = cloudOnline();
    var nb = function (k) { return (d[k] || []).length; };
    return '<div class="wrap">' +
      '<div class="con-card">' +
      '<h2>Bienvenue dans votre console</h2>' +
      '<p class="hint">Choisissez une rubrique à gauche, remplissez les champs, puis cliquez sur ' +
      '« Enregistrer et publier partout ». C’est tout.</p>' +
      '<div class="con-kpi">' +
      '<div><b>' + nb('news') + '</b><small>actualités</small></div>' +
      '<div><b>' + nb('services') + '</b><small>services</small></div>' +
      '<div><b>' + nb('events') + '</b><small>dates à l’agenda</small></div>' +
      '<div><b>' + nb('gallery') + '</b><small>photos</small></div>' +
      '<div><b>' + nb('videos') + '</b><small>vidéos</small></div>' +
      '<div><b>' + nb('rubriques') + '</b><small>rubriques</small></div>' +
      '</div></div>' +

      '<div class="con-card"><h2>État du site</h2>' +
      '<p class="hint">' + (online
        ? 'La publication est partagée : tout le monde verra vos modifications (tous les navigateurs et tous les téléphones).'
        : '<b>Mode aperçu.</b> Vous travaillez sur ce fichier sans serveur : vos modifications restent sur cet appareil. ' +
          'Pour publier pour tout le monde, ouvrez le site depuis sa version en ligne (netlify.app), ou lancez ' +
          '<b>serveur-local.js</b>.') + '</p>' +
      '<div class="con-state ' + (online ? 'on' : '') + '"><i></i>' +
      (online ? 'Publication partagée disponible' : 'Publication locale (aperçu)') + '</div>' +
      '</div>' +

      '<div class="con-card"><h2>Que voulez-vous faire ?</h2>' +
      '<div class="con-grid">' +
      '<button class="con-btn" data-go="annonces">Publier une annonce « À la une »</button>' +
      '<button class="con-btn" data-go="news">Ajouter une actualité</button>' +
      '<button class="con-btn" data-go="services">Ajouter un service / une formation</button>' +
      '<button class="con-btn" data-go="photos">Ajouter une photo</button>' +
      '<button class="con-btn" data-go="videos">Ajouter une vidéo</button>' +
      '<button class="con-btn" data-go="rubriques">Créer une rubrique</button>' +
      '<button class="con-btn" data-go="agenda">Ajouter une date à l’agenda</button>' +
      '<button class="con-btn" data-go="pages">Modifier les textes des pages</button>' +
      '</div></div>' +
      '</div>';
  }

  /* ------------------------------------------------------------- liste générique
     Le même écran sert aux annonces, actualités, services, agenda : une liste
     avec ▲ ▼ Modifier Supprimer et un bouton d'ajout. Rien de plus simple. */
  function screenById(id) {
    return SCREENS.filter(function (s) { return s.id === id; })[0];
  }

  function listScreen(screen, opts) {
    var list = screen.list();
    var items = list.length ? list.map(function (it, i) {
      return '<div class="con-item" data-i="' + i + '">' +
        '<div class="pic">' + ((it.image || it.src) ? '<img src="' + esc(it.image || it.src) + '" alt="">' : icon(screen.icon)) + '</div>' +
        '<div class="txt"><b>' + esc(opts.title(it)) + '</b>' +
        '<small>' + esc(opts.meta ? opts.meta(it) : '') + '</small>' +
        (opts.desc(it) ? '<p>' + esc(opts.desc(it)) + '</p>' : '') + '</div>' +
        '<div class="ord">' +
        '<button class="con-btn sm" data-up="' + i + '" title="Monter"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button class="con-btn sm" data-down="' + i + '" title="Descendre"' + (i === list.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '</div>' +
        '<div class="actions">' +
        '<button class="con-btn sm" data-edit="' + i + '">Modifier</button>' +
        '<button class="con-btn sm danger" data-del="' + i + '">Supprimer</button>' +
        '</div></div>';
    }).join('') : '<div class="con-empty">Aucun élément pour le moment.<br>Cliquez sur le bouton ci-dessus pour ajouter le premier.</div>';

    return '<div class="wrap">' +
      '<div class="con-card">' +
      '<h2>' + esc(opts.heading) + '</h2>' +
      '<p class="hint">' + esc(opts.help) + '</p>' +
      (opts.note ? '<div class="con-note">' + opts.note + '</div>' : '') +
      '<div class="con-row" style="margin-bottom:16px">' +
      '<button class="con-btn primary" id="con-add">+ ' + esc(opts.addLabel) + '</button>' +
      '</div>' + items + '</div></div>';
  }

  function moveItem(arr, from, to) {
    if (to < 0 || to >= arr.length) return;
    var it = arr.splice(from, 1)[0];
    arr.splice(to, 0, it);
    touch();
  }

  /* ---------------------------------------------------------------- ANNONCES */
  function annoncesList() {
    var a = CON.data.annonce || {};
    if (!Array.isArray(a.items) || !a.items.length) {
      /* on part de l'annonce enregistrée (publiée ou d'origine) ; s'il y en a
         plusieurs publiées, elles sont toutes reprises */
      var lst = [];
      if (a.publishedItems && a.publishedItems.length) {
        lst = a.publishedItems.map(function (it) { return Object.assign({ id: uid() }, it); });
      } else {
        lst = [{
          id: 'a1', badge: val(a.badge, '📢 Annonce importante'), title: val(a.title, ''),
          text: val(a.text, ''), deadline: val(a.deadline, ''),
          points: (a.points || []).slice()
        }];
      }
      a.items = lst;
    }
    CON.data.annonce = a;
    return a.items;
  }

  function screenAnnonces() {
    annoncesList();
    return listScreen(screenById('annonces'), {
      heading: 'Annonces « À la une »',
      help: 'La première de la liste est celle qui s’affiche en grand sur la page d’accueil.',
      note: 'L’étiquette sert de date ou de repère, par exemple « 📢 Annonce importante • 16 Nov 2026 ».',
      addLabel: 'Ajouter une annonce',
      title: function (it) { return it.title || '(sans titre)'; },
      meta: function (it) { return it.badge || ''; },
      desc: function (it) { return (it.text || '').slice(0, 140); }
    });
  }

  /* --------------------------------------------------------------- ACTUALITÉS */
  function screenNews() {
    CON.data.news = CON.data.news || [];
    return listScreen(screenById('news'), {
      heading: 'Actualités',
      help: 'Ces nouvelles apparaissent sur l’accueil (colonne « News ») et sur la page Actualités.',
      addLabel: 'Ajouter une actualité',
      title: function (it) { return it.title || '(sans titre)'; },
      meta: function (it) { return it.badge || ''; },
      desc: function (it) { return it.desc || ''; }
    });
  }

  /* ---------------------------------------------------------------- SERVICES */
  function screenServices() {
    CON.data.services = CON.data.services || [];
    return listScreen(screenById('services'), {
      heading: 'Services & prix',
      help: 'Formations, produits ou prestations présentées avec un prix.',
      addLabel: 'Ajouter un service',
      title: function (it) { return it.title || '(sans titre)'; },
      meta: function (it) { return it.price || ''; },
      desc: function (it) { return it.text || ''; }
    });
  }

  /* ------------------------------------------------------------------ AGENDA */
  function screenAgenda() {
    CON.data.events = CON.data.events || [];
    return listScreen(screenById('agenda'), {
      heading: 'Agenda',
      help: 'Les dates affichées dans « Événements à venir » sur l’accueil.',
      addLabel: 'Ajouter une date',
      title: function (it) { return it.title || '(sans titre)'; },
      meta: function (it) { return [it.date, it.meta].filter(Boolean).join(' • '); },
      desc: function (it) { return it.desc || ''; }
    });
  }

  /* ------------------------------------------------------------------ PHOTOS */
  function galleryList() {
    CON.data.gallery = CON.data.gallery || [];
    return CON.data.gallery;
  }

  function screenPhotos() {
    var list = galleryList();
    var thumbs = list.length ? list.map(function (g, i) {
      var src = g.img || g.image || g.src || '';
      return '<div class="con-thumb" data-i="' + i + '">' +
        '<div class="ph">' + (src
          ? '<img src="' + esc(src) + '" alt="' + esc(g.cap || '') + '">'
          : '<span class="none">Aucune image<br>(cliquez sur Modifier)</span>') + '</div>' +
        '<div class="meta"><b>' + esc(g.cap || '(sans légende)') + '</b>' +
        '<small>' + esc(g.cat || '') + '</small></div>' +
        '<div class="ops">' +
        '<button class="con-btn sm mv" data-up="' + i + '"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button class="con-btn sm mv" data-down="' + i + '"' + (i === list.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button class="con-btn sm" data-edit="' + i + '">Modifier</button>' +
        '<button class="con-btn sm danger" data-del="' + i + '">Suppr.</button>' +
        '</div></div>';
    }).join('') : '<div class="con-empty">Aucune photo pour le moment.<br>Cliquez sur « Ajouter une photo » : vous pourrez choisir une image de votre ordinateur ou de votre téléphone.</div>';

    return '<div class="wrap"><div class="con-card">' +
      '<h2>Photos</h2>' +
      '<p class="hint">Ces photos apparaissent dans la galerie du site. Elles sont automatiquement réduites ' +
      '(max 1600 px) : le site reste rapide, même avec de nombreuses images.</p>' +
      '<div class="con-row" style="margin-bottom:16px">' +
      '<button class="con-btn primary" id="con-add">+ Ajouter une photo</button>' +
      '<span class="con-state"><i></i>' + list.length + ' photo' + (list.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="con-thumbs">' + thumbs + '</div></div></div>';
  }

  /* --------------------------------------------------------------- RUBRIQUES
     Une rubrique = un bloc de contenu (titre, texte, photo) affiché sous
     l'accueil, sur la ou les pages choisies. On peut en ajouter, en renommer,
     en supprimer et changer l'ordre. */
  function rubriquesList() {
    CON.data.rubriques = CON.data.rubriques || [];
    return CON.data.rubriques;
  }

  function screenRubriques() {
    var list = rubriquesList();
    var cards = list.length ? list.map(function (r, i) {
      var src = r.image || '';
      return '<div class="con-thumb" data-i="' + i + '">' +
        '<div class="ph">' + (src
          ? '<img src="' + esc(src) + '" alt="' + esc(r.title || '') + '">'
          : '<span class="none">Sans photo<br>(facultatif)</span>') + '</div>' +
        '<div class="meta"><b>' + esc(r.title || '(sans titre)') + '</b>' +
        '<small>' + 'sur : ' + (r.pages && r.pages.length
          ? r.pages.map(function (p) { return (PAGE_LABELS.filter(function (x) { return x[0] === p; })[0] || [, p])[1]; }).join(', ')
          : 'toutes les pages') + '</small></div>' +
        '<div class="ops">' +
        '<button class="con-btn sm mv" data-up="' + i + '"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button class="con-btn sm mv" data-down="' + i + '"' + (i === list.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button class="con-btn sm" data-edit="' + i + '">Modifier</button>' +
        '<button class="con-btn sm danger" data-del="' + i + '">Suppr.</button>' +
        '</div></div>';
    }).join('') : '<div class="con-empty">Aucune rubrique ajoutée.<br>' +
      'Une rubrique est une section que vous créez vous-même : titre, texte et photo, ' +
      'affichés sur la page de votre choix.</div>';

    return '<div class="wrap"><div class="con-card">' +
      '<h2>Rubriques</h2>' +
      '<p class="hint">Ajoutez vos propres sections (par exemple « Nos partenaires », « Nos réalisations »…) : ' +
      'elles apparaissent sur l’accueil, sous les annonces.</p>' +
      '<div class="con-row" style="margin-bottom:16px">' +
      '<button class="con-btn primary" id="con-add">+ Ajouter une rubrique</button>' +
      '<span class="con-state"><i></i>' + list.length + ' rubrique' + (list.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="con-thumbs">' + cards + '</div></div></div>';
  }

  /* ------------------------------------------------------------------ VIDÉOS */
  /* accepte tous les formats de lien YouTube : watch?v=, youtu.be/, /embed/,
     /shorts/. On ne garde que l'identifiant, comme le fait le site. */
  function videoId(link) {
    var v = String(link || '').trim();
    if (!v) return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    var m = v.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/v\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }
  CON.videoId = videoId;

  function screenVideos() {
    var list = CON.data.videos || [];
    var cards = list.length ? list.map(function (v, i) {
      var id = videoId(v.link || v.videoId);
      var thumb = id ? 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg' : '';
      return '<div class="con-thumb" data-i="' + i + '">' +
        '<div class="ph">' + (thumb
          ? '<img src="' + esc(thumb) + '" alt="' + esc(v.title || '') + '" loading="lazy">'
          : '<span class="none">Lien à vérifier<br>(cliquez sur Modifier)</span>') + '</div>' +
        '<div class="meta"><b>' + esc(v.title || '(sans titre)') + '</b>' +
        '<small>' + esc(v.badge || '') + (id ? ' · ' + id : '') + '</small></div>' +
        '<div class="ops">' +
        '<button class="con-btn sm mv" data-up="' + i + '"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button class="con-btn sm mv" data-down="' + i + '"' + (i === list.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button class="con-btn sm" data-edit="' + i + '">Modifier</button>' +
        '<button class="con-btn sm danger" data-del="' + i + '">Suppr.</button>' +
        '</div></div>';
    }).join('') : '<div class="con-empty">Aucune vidéo pour le moment.<br>' +
      'Cliquez sur « Ajouter une vidéo » puis collez le lien YouTube : la vignette apparaîtra automatiquement.</div>';

    return '<div class="wrap"><div class="con-card">' +
      '<h2>Vidéos</h2>' +
      '<p class="hint">Collez simplement le lien de la vidéo YouTube (ou son identifiant). ' +
      'Elle s’affichera sur le site avec un lecteur adapté au téléphone.</p>' +
      '<div class="con-row" style="margin-bottom:16px">' +
      '<button class="con-btn primary" id="con-add">+ Ajouter une vidéo</button>' +
      '<span class="con-state"><i></i>' + list.length + ' vidéo' + (list.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="con-thumbs">' + cards + '</div></div></div>';
  }

  /* ------------------------------------------------------- TEXTES DES PAGES */
  var PAGE_LABELS = [
    ['accueil', 'Accueil'], ['presentation', 'Présentation'], ['a-propos', 'À propos'],
    ['campus', 'Campus'], ['licences', 'Licences'], ['masters', 'Masters'],
    ['actualites', 'Actualités'], ['international', 'International'], ['alumni', 'Alumni'],
    ['galerie', 'Galerie'], ['contact', 'Contact']
  ];

  var pageSel = 'accueil';
  var TAG_LABEL = { h1: 'Titre principal', h2: 'Titre de section', h3: 'Sous-titre', h4: 'Sous-titre',
    p: 'Paragraphe', li: 'Élément de liste', a: 'Lien', button: 'Bouton', strong: 'Mise en avant',
    small: 'Note', span: 'Étiquette' };

  function screenPages() {
    var d = CON.data;
    d.pages = d.pages || {};
    /* les textes modifiables de la page choisie, avec leur aperçu */
    var zones = [];
    try {
      var root = D.getElementById('page-' + pageSel);
      if (root) {
        var tags = root.querySelectorAll('h1,h2,h3,h4,p,li,a,button,strong,small,span');
        zones = Array.prototype.filter.call(tags, function (e) {
          return e.children.length === 0 && (e.textContent || '').trim().length > 1 &&
            !(e.closest && e.closest('#ista-con'));
        }).slice(0, 80);
      }
    } catch (e) {}

    var rows = zones.map(function (e, i) {
      var cur = (e.textContent || '').trim().slice(0, 90);
      var tag = e.tagName.toLowerCase();
      var cls = tag === 'h1' || tag === 'h2' || tag === 'h3' ? 'con-field' : 'con-field';
      return '<div class="' + cls + '" data-zone="' + i + '">' +
        '<label>' + esc(TAG_LABEL[tag] || 'Texte') + ' — ' + esc(cur.slice(0, 60)) + (cur.length > 60 ? '…' : '') + '</label>' +
        (cur.length > 60
          ? '<textarea data-orig="' + esc(cur) + '">' + esc(cur) + '</textarea>'
          : '<input type="text" data-orig="' + esc(cur) + '" value="' + esc(cur) + '">') +
        '</div>';
    }).join('');

    var options = PAGE_LABELS.map(function (p) {
      return '<option value="' + p[0] + '"' + (p[0] === pageSel ? ' selected' : '') + '>' + esc(p[1]) + '</option>';
    }).join('');

    return '<div class="wrap"><div class="con-card">' +
      '<h2>Textes des pages</h2>' +
      '<p class="hint">Ci-dessous, tous les textes de la page choisie. Modifiez simplement les champs : ' +
      'la page se met à jour, rien à sélectionner sur le site.</p>' +
      '<div class="con-field" style="max-width:320px;margin-bottom:18px">' +
      '<label>Page à modifier</label><select id="con-page">' + options + '</select></div>' +
      (rows || '<div class="con-empty">Cette page ne contient pas de texte modifiable.</div>') +
      '</div></div>';
  }

  /* ------------------------------------------------------------- COORDONNÉES */
  function screenContact() {
    var c = CON.data.contact || {}, f = CON.data.footer || {};
    return '<div class="wrap">' +
      '<div class="con-card"><h2>Coordonnées de l’Institut</h2>' +
      '<p class="hint">Ces informations apparaissent sur la page Contact et dans le pied de page.</p>' +
      '<div class="con-grid">' +
      '<div class="con-field"><label>Téléphones</label><input data-contact="phones" value="' + esc(c.phones || '') + '"></div>' +
      '<div class="con-field"><label>WhatsApp</label><input data-contact="whatsapp" value="' + esc(c.whatsapp || '') + '"></div>' +
      '<div class="con-field"><label>E-mail</label><input data-contact="email" value="' + esc(c.email || '') + '"></div>' +
      '<div class="con-field"><label>Horaires</label><input data-contact="hours" value="' + esc(c.hours || '') + '"></div>' +
      '<div class="con-field" style="grid-column:1/-1"><label>Adresse</label><input data-contact="address" value="' + esc(c.address || '') + '"></div>' +
      '<div class="con-field" style="grid-column:1/-1"><label>Antennes régionales</label><input data-contact="antennes" value="' + esc(c.antennes || '') + '"></div>' +
      '</div></div>' +
      '<div class="con-card"><h2>Pied de page</h2>' +
      '<div class="con-grid">' +
      '<div class="con-field"><label>Téléphones</label><input data-footer="phones" value="' + esc(f.phones || '') + '"></div>' +
      '<div class="con-field"><label>WhatsApp</label><input data-footer="whatsapp" value="' + esc(f.whatsapp || '') + '"></div>' +
      '<div class="con-field"><label>E-mail</label><input data-footer="email" value="' + esc(f.email || '') + '"></div>' +
      '<div class="con-field"><label>Horaires</label><input data-footer="hours" value="' + esc(f.hours || '') + '"></div>' +
      '<div class="con-field" style="grid-column:1/-1"><label>Adresse</label><input data-footer="address" value="' + esc(f.address || '') + '"></div>' +
      '</div></div></div>';
  }

  /* ---------------------------------------------------------------- RÉGLAGES */
  function screenSettings() {
    var online = cloudOnline();
    return '<div class="wrap">' +
      '<div class="con-card"><h2>Mot de passe de la console</h2>' +
      '<p class="hint">Il est demandé une seule fois, puis mémorisé sur cet appareil. Il protège la publication.</p>' +
      '<div class="con-row"><button class="con-btn primary" id="con-pass">' +
      (authed() ? 'Changer le mot de passe' : 'Définir / saisir le mot de passe') + '</button>' +
      '<span class="con-state ' + (authed() ? 'on' : '') + '"><i></i>' +
      (authed() ? 'Connecté — vous pouvez publier' : 'Non connecté — publication demandera le mot de passe') + '</span></div>' +
      '</div>' +
      '<div class="con-card"><h2>Publication</h2>' +
      '<p class="hint">' + (online
        ? 'Serveur du site détecté : la publication est visible par tous.'
        : 'Aucun serveur détecté : les modifications restent sur cet appareil (mode aperçu).') + '</p>' +
      '<div class="con-row"><button class="con-btn" id="con-reload">Recharger le contenu en ligne</button>' +
      '<button class="con-btn" id="con-export">Enregistrer la mise à jour (fichier)</button></div>' +
      '</div>' +
      '<div class="con-card"><h2>Édition sur la page</h2>' +
      '<p class="hint">Si vous préférez cliquer directement sur les textes du site plutôt que de passer par les formulaires :</p>' +
      '<div class="con-row"><button class="con-btn gold" id="con-visual">Ouvrir l’édition sur la page</button></div>' +
      '</div></div>';
  }

  /* ============================================================== FENÊTRES */
  function modal(html, onOpen) {
    var m = el('div', 'con-modal', '<div class="box">' + html + '</div>');
    D.body.appendChild(m);
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    if (onOpen) onOpen(m);
    return m;
  }

  function fieldHtml(f, value) {
    var v = value === undefined || value === null ? '' : value;
    if (f.type === 'textarea') {
      return '<div class="con-field" style="grid-column:1/-1"><label>' + esc(f.label) + '</label>' +
        '<textarea data-f="' + f.k + '" placeholder="' + esc(f.ph || '') + '">' + esc(v) + '</textarea></div>';
    }
    if (f.type === 'lines') {
      var lines = Array.isArray(v) ? v.map(function (p) {
        return (typeof p === 'string') ? p : ((p.label || '') + (p.value ? ' ' + p.value : ''));
      }).join('\n') : String(v || '');
      return '<div class="con-field" style="grid-column:1/-1"><label>' + esc(f.label) + '</label>' +
        '<textarea data-f="' + f.k + '" data-lines="1" placeholder="' + esc(f.ph || '') + '">' + esc(lines) + '</textarea></div>';
    }
    if (f.type === 'pages') {
      var sel = Array.isArray(v) ? v : (v ? String(v).split(',') : []);
      var boxes = PAGE_LABELS.map(function (p) {
        var on = sel.length === 0 || sel.indexOf(p[0]) >= 0;
        return '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:500;' +
          'text-transform:none;letter-spacing:0;color:#1c2c3b;margin:0 14px 8px 0">' +
          '<input type="checkbox" data-page="' + p[0] + '"' + (on ? ' checked' : '') + ' style="width:auto"> ' +
          esc(p[1]) + '</label>';
      }).join('');
      return '<div class="con-field" style="grid-column:1/-1"><label>' + esc(f.label) + '</label>' +
        '<div style="border:1px solid #cfd7e0;border-radius:9px;padding:10px 12px 4px">' + boxes + '</div></div>';
    }
    if (f.k === 'link') {
      var idPrev = videoId(v);
      return '<div class="con-field" style="grid-column:1/-1"><label>' + esc(f.label) + '</label>' +
        '<input type="text" data-f="link" data-video="1" value="' + esc(v) + '" placeholder="' + esc(f.ph || '') + '">' +
        '<div class="con-row" id="con-video-prev" style="margin-top:8px;align-items:center">' +
        (idPrev
          ? '<div class="con-item" style="margin:0;padding:6px"><div class="pic" style="width:120px;height:68px">' +
            '<img src="https://i.ytimg.com/vi/' + esc(idPrev) + '/mqdefault.jpg" alt=""></div></div>' +
            '<span class="con-state on"><i></i>Vidéo reconnue</span>'
          : '<span class="con-state"><i></i>Aperçu dès que le lien est complet</span>') +
        '</div></div>';
    }
    if (f.type === 'image') {
      return '<div class="con-field" style="grid-column:1/-1"><label>' + esc(f.label) + '</label>' +
        '<div class="con-row" style="align-items:flex-start">' +
        '<div class="con-item" style="margin:0;padding:8px"><div class="pic" style="width:96px;height:72px">' +
        (v ? '<img id="con-img-prev" src="' + esc(v) + '" alt="">' : '<span id="con-img-prev" style="font-size:11px">aucune</span>') +
        '</div></div>' +
        '<div class="con-row"><button class="con-btn" id="con-img-pick">Choisir une photo…</button>' +
        '<button class="con-btn danger" id="con-img-del">Retirer</button></div>' +
        '</div><input type="hidden" data-f="' + f.k + '" value="' + esc(v) + '"></div>';
    }
    return '<div class="con-field"><label>' + esc(f.label) + '</label>' +
      '<input type="text" data-f="' + f.k + '" value="' + esc(v) + '" placeholder="' + esc(f.ph || '') + '"></div>';
  }

  function openForm(screen, index) {
    if (!screen.fields) { toast('Onglet non modifiable ici.', 'err'); return null; }
    var list = screen.list();
    var isNew = index === -1;
    var item = isNew ? { id: uid() } : JSON.parse(JSON.stringify(list[index] || {}));
    var body = (screen.fields || []).map(function (f) { return fieldHtml(f, item[f.k]); }).join('');
    var m = modal(
      '<h2>' + esc(isNew ? 'Nouvel élément' : 'Modifier') + '</h2>' +
      '<p class="sub">Remplissez simplement les champs, puis « Enregistrer ».</p>' +
      '<div class="con-grid">' + body + '</div>' +
      '<div class="foot"><button class="con-btn" data-cancel>Annuler</button>' +
      '<button class="con-btn primary" data-ok>Enregistrer</button></div>',
      function (m) {
        /* choix d'une photo */
        var pick = $('#con-img-pick', m);
        if (pick) pick.addEventListener('click', function () {
          var inp = D.createElement('input');
          inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('data-con-file', '1');
          inp.addEventListener('change', function () {
            var file = inp.files && inp.files[0];
            if (!file) return;
            var s = sync();
            var prev = $('#con-img-prev', m);
            if (s && s.compress) {
              s.compress(file).then(function (blob) {
                return s.uploadPhoto(blob, CON.password || '', 'photo');
              }).then(function (url) {
                $('[data-f="image"]', m).value = url;
                var holder = $('#con-img-prev', m);
                if (holder.tagName === 'IMG') holder.src = url;
                else holder.parentNode.innerHTML = '<img id="con-img-prev" src="' + url + '" alt="">';
                toast('Photo prête.');
              }).catch(function () { toast('Photo illisible.', 'err'); });
            }
          });
          D.body.appendChild(inp);
          inp.click();
          setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 90000);
        });
        var del = $('#con-img-del', m);
        if (del) del.addEventListener('click', function () {
          $('[data-f="image"]', m).value = '';
          var holder = $('#con-img-prev', m);
          if (holder) holder.parentNode.innerHTML = '<span id="con-img-prev" style="font-size:11px">aucune</span>';
        });
        var linkIn = $('[data-f="link"]', m);
        if (linkIn) linkIn.addEventListener('input', function () {
          var id = videoId(linkIn.value);
          var box = $('#con-video-prev', m);
          if (!box) return;
          box.innerHTML = id
            ? '<div class="con-item" style="margin:0;padding:6px"><div class="pic" style="width:120px;height:68px">' +
              '<img src="https://i.ytimg.com/vi/' + id + '/mqdefault.jpg" alt=""></div></div>' +
              '<span class="con-state on"><i></i>Vidéo reconnue</span>'
            : '<span class="con-state"><i></i>Aperçu dès que le lien est complet</span>';
        });
        $('[data-cancel]', m).addEventListener('click', function () { m.remove(); });
        $('[data-ok]', m).addEventListener('click', function () {
          if (screen.id === 'rubriques') {
            var all = $$('[data-page]', m).map(function (c) { return c.getAttribute('data-page'); });
            var checked = $$('[data-page]', m).filter(function (c) { return c.checked; })
              .map(function (c) { return c.getAttribute('data-page'); });
            item.pages = (checked.length === all.length) ? [] : checked;
          }
          $$('[data-f]', m).forEach(function (elIn) {
            var k = elIn.getAttribute('data-f');
            var v = elIn.value;
            if (elIn.getAttribute('data-lines')) {
              item[k] = v.split('\n').map(function (l) { return l.trim(); })
                .filter(Boolean).map(function (l) {
                  var p = l.split(':');
                  return p.length > 1 ? { label: p[0].trim() + ' :', value: p.slice(1).join(':').trim() } : l;
                });
            } else item[k] = v.trim();
          });
          if (item.link !== undefined) {
            var vid = videoId(item.link);
            if (!vid) { toast('Ce lien de vidéo n’est pas reconnu. Exemple : https://www.youtube.com/watch?v=XXXXXXXXXXX', 'err'); return; }
            item.videoId = vid;
          }
          if (!item.id) item.id = uid();
          var arr = screen.list();
          if (isNew) arr.push(item); else arr[index] = item;
          if (screen.id === 'annonces') {
            /* la première annonce alimente aussi l'encart de l'accueil */
            var a = CON.data.annonce;
            var first = arr[0] || {};
            a.badge = first.badge; a.title = first.title; a.text = first.text;
            a.deadline = first.deadline; a.points = first.points;
          }
          touch(); m.remove(); render(current);
          toast('Enregistré. N’oubliez pas de publier.');
        });
      });
    return m;
  }

  /* =============================================================== RENDU */
  var current = 'home';

  function render(id) {
    current = id;
    ensureCSS();
    var screen = SCREENS.filter(function (s) { return s.id === id; })[0] || SCREENS[0];
    var body = D.getElementById('ista-con-body');
    if (!body) return;
    body.innerHTML = screen.render();
    body.scrollTop = 0;
    $$('#ista-con-side nav button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-screen') === id);
    });
    var t = D.getElementById('ista-con-title');
    if (t) t.textContent = screen.label;
    bindScreen(screen);
  }
  CON.render = render;

  function bindScreen(screen) {
    var body = D.getElementById('ista-con-body');

    /* navigation par cartes de la vue d'ensemble */
    $$('[data-go]', body).forEach(function (b) {
      b.addEventListener('click', function () { render(b.getAttribute('data-go')); });
    });

    /* listes : ajouter, modifier, supprimer, réordonner */
    var add = $('#con-add', body);
    if (add) add.addEventListener('click', function () { openForm(screen, -1); });

    $$('[data-edit]', body).forEach(function (b) {
      b.addEventListener('click', function () { openForm(screen, parseInt(b.getAttribute('data-edit'), 10)); });
    });
    $$('[data-del]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-del'), 10);
        var arr = screen.list();
        var name = screen.title(arr[i]) || 'cet élément';
        if (!W.confirm('Supprimer « ' + name + ' » ?\n\nCette action prendra effet après publication.')) return;
        arr.splice(i, 1);
        touch(); render(current);
      });
    });
    $$('[data-up]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-up'), 10);
        moveItem(screen.list(), i, i - 1); render(current);
      });
    });
    $$('[data-down]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-down'), 10);
        moveItem(screen.list(), i, i + 1); render(current);
      });
    });

    /* page de textes */
    var sel = $('#con-page', body);
    if (sel) sel.addEventListener('change', function () { pageSel = sel.value; render('pages'); });
    $$('[data-zone]', body).forEach(function (wrap) {
      var inp = wrap.querySelector('input,textarea');
      if (!inp) return;
      inp.addEventListener('change', function () {
        var origin = inp.getAttribute('data-orig');
        var nouveau = inp.value;
        var d = CON.data;
        d.texts = d.texts || {};
        d.texts['o:' + origin] = nouveau;
        /* on note aussi la page concernée pour appliquer chez les visiteurs */
        d.textsByPage = d.textsByPage || {};
        d.textsByPage[pageSel] = d.textsByPage[pageSel] || {};
        d.textsByPage[pageSel]['o:' + origin] = nouveau;
        /* si c'est un titre de la page, on l'enregistre aussi comme titre */
        var z = wrap.querySelector('input,textarea') && wrap.previousElementSibling;
        var lab = wrap.querySelector('label');
        if (lab && /Titre principal/i.test(lab.textContent)) {
          d.pages = d.pages || {};
          d.pages[pageSel] = d.pages[pageSel] || {};
          d.pages[pageSel].title = nouveau;
        }
        touch();
        /* application immédiate sur la page (visible derrière la console) */
        var sel = '#page-' + pageSel + ' h1,#page-' + pageSel + ' h2,#page-' + pageSel + ' h3,' +
          '#page-' + pageSel + ' h4,#page-' + pageSel + ' p,#page-' + pageSel + ' li,#page-' + pageSel + ' a,' +
          '#page-' + pageSel + ' button,#page-' + pageSel + ' strong,#page-' + pageSel + ' small,#page-' + pageSel + ' span';
        var zones = D.querySelectorAll(sel);
        var done = false;
        for (var i = 0; i < zones.length; i++) {
          if ((zones[i].textContent || '').trim().slice(0, 90) === origin) {
            zones[i].textContent = nouveau; done = true; break;
          }
        }
        if (!done) {
          /* repli : la zone est retrouvée à l'identique dans toute la page */
          var big = D.querySelectorAll('h1,h2,h3,h4,p,li,a,button,strong,small,span');
          for (var j = 0; j < big.length; j++) {
            if (big[j].children.length) continue;
            if (big[j].closest && big[j].closest('#ista-con')) continue;
            if ((big[j].textContent || '').trim().slice(0, 90) === origin) { big[j].textContent = nouveau; break; }
          }
        }
        toast('Texte mis à jour. Publiez pour le rendre visible à tous.');
      });
    });

    /* coordonnées */
    $$('[data-contact]', body).forEach(function (inp) {
      inp.addEventListener('change', function () {
        CON.data.contact = CON.data.contact || {};
        CON.data.contact[inp.getAttribute('data-contact')] = inp.value;
        touch(); applyContact();
      });
    });
    $$('[data-footer]', body).forEach(function (inp) {
      inp.addEventListener('change', function () {
        CON.data.footer = CON.data.footer || {};
        CON.data.footer[inp.getAttribute('data-footer')] = inp.value;
        touch(); applyContact();
      });
    });

    /* réglages */
    var pass = $('#con-pass', body);
    if (pass) pass.addEventListener('click', openPassword);
    var rel = $('#con-reload', body);
    if (rel) rel.addEventListener('click', function () {
      var s = sync();
      if (!s) return toast('Aucun serveur détecté.', 'err');
      s.pull().then(function (pl) {
        if (pl) { W.ISTA_PUBLISHED = pl; if (W.istaApplyPublished) W.istaApplyPublished(pl); }
        loadData(); render('home');
        toast('Contenu rechargé depuis la version en ligne.');
      });
    });
    var exp = $('#con-export', body);
    if (exp) exp.addEventListener('click', function () {
      var s = sync();
      if (s && s.exportFile) s.exportFile(asFlat(CON.data));
      toast('Fichier de mise à jour enregistré dans vos téléchargements.');
    });
    var vis = $('#con-visual', body);
    if (vis) vis.addEventListener('click', function () {
      close();
      if (W.IstaVisual && W.IstaVisual.open) W.IstaVisual.open();
    });
  }

  function applyContact() {
    var c = CON.data.contact || {}, f = CON.data.footer || {};
    var set = function (id, v) {
      if (v === undefined || v === '') return;
      var e = D.getElementById(id);
      if (e && e.textContent !== v) e.textContent = v;
    };
    ['address', 'phones', 'email', 'hours', 'whatsapp', 'antennes'].forEach(function (k) {
      set('ista-cms-contact' + k.charAt(0).toUpperCase() + k.slice(1), c[k]);
      set('ista-cms-footer' + k.charAt(0).toUpperCase() + k.slice(1), f[k]);
    });
  }

  /* ------------------------------------------------------------ mot de passe */
  function openPassword() {
    var s = sync();
    var m = modal('<h2>Mot de passe</h2>' +
      '<p class="sub">Choisissez un mot de passe (4 caractères minimum) et retenez-le : ' +
      'il protège la publication du site. Aucun e-mail, aucun compte.</p>' +
      '<div class="con-field"><label>Mot de passe</label>' +
      '<input type="password" id="con-pass-1" autocomplete="new-password" placeholder="Votre mot de passe"></div>' +
      '<div class="con-field" style="margin-top:12px"><label>Répétez-le</label>' +
      '<input type="password" id="con-pass-2" autocomplete="new-password" placeholder="Le même mot de passe"></div>' +
      '<div class="foot"><button class="con-btn" data-cancel>Annuler</button>' +
      '<button class="con-btn primary" data-ok>Valider</button></div>');
    $('[data-cancel]', m).addEventListener('click', function () { m.remove(); });
    $('[data-ok]', m).addEventListener('click', function () {
      var p1 = $('#con-pass-1', m).value, p2 = $('#con-pass-2', m).value;
      if (p1.length < 4) return toast('Au moins 4 caractères.', 'err');
      if (p1 !== p2) return toast('Les deux mots de passe diffèrent.', 'err');
      if (!s) { CON.password = p1; toast('Mot de passe noté pour cet appareil.'); m.remove(); return; }
      s.checkPassword(p1).then(function (r) {
        if (!r.ok) return toast(r.raison || 'Refusé.', 'err');
        CON.password = p1;
        if (CON.veState) CON.veState.authed = true;
        m.remove(); render('settings');
        toast('Mot de passe enregistré. Vous pouvez publier.');
      }).catch(function () { toast('Connexion impossible.', 'err'); });
    });
  }

  /* ================================================================ OUVERTURE */
  function open(screenId) {
    ensureCSS();
    if (D.getElementById('ista-con')) { render(screenId || current); return; }
    loadData();
    var nav = SCREENS.map(function (s) {
      return '<button data-screen="' + s.id + '">' + icon(s.icon) + '<span>' + esc(s.label) + '</span></button>';
    }).join('');
    var box = el('div', '', '');
    box.id = 'ista-con';
    box.innerHTML =
      '<aside id="ista-con-side">' +
      '<div class="brand"><i></i><span>TechnoLAB · Console</span></div>' +
      '<nav>' + nav + '</nav>' +
      '<div class="foot">' +
      '<button id="con-close">✕ Quitter la console</button>' +
      '<button id="con-site">Voir le site public</button>' +
      '</div></aside>' +
      '<div id="ista-con-main">' +
      '<header id="ista-con-top">' +
      '<div><h1 id="ista-con-title">Vue d’ensemble</h1>' +
      '<div class="sub" id="ista-con-dirty">' + (dirty ? 'modifications non publiées' : 'version ' + ((W.ISTA_PUBLISHED || {}).version || 0)) + '</div></div>' +
      '<div class="grow"></div>' +
      '<button id="ista-con-publish">ENREGISTRER ET PUBLIER PARTOUT</button>' +
      '</header>' +
      '<div id="ista-con-body"></div>' +
      '</div>';
    D.body.appendChild(box);
    D.documentElement.classList.add('ista-con-open');

    $$('#ista-con-side nav button').forEach(function (b) {
      b.addEventListener('click', function () { render(b.getAttribute('data-screen')); });
    });
    D.getElementById('con-close').addEventListener('click', close);
    D.getElementById('con-site').addEventListener('click', function () {
      close();
      try { location.hash = ''; } catch (e) {}
      if (W.istaApplyRoute) W.istaApplyRoute();
    });
    D.getElementById('ista-con-publish').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      btn.textContent = 'PUBLICATION…';
      var finish = function () { btn.disabled = false; btn.textContent = 'ENREGISTRER ET PUBLIER PARTOUT'; };
      if (!authed() && !CON.password) {
        finish();
        openPassword();
        return;
      }
      save().then(finish).catch(finish);
    });

    render(screenId || 'home');
    /* restauration du mot de passe déjà saisi sur cet appareil */
    try { CON.password = W.localStorage.getItem('ista-site-pass') || CON.password || ''; } catch (e) {}
  }
  CON.open = open;

  function close() {
    var b = D.getElementById('ista-con');
    if (b) b.remove();
    D.documentElement.classList.remove('ista-con-open');
  }
  CON.close = close;
  CON.isOpen = function () { return !!D.getElementById('ista-con'); };

  W.istaOpenConsole = open;
  W.istaCloseConsole = close;
})(window, document);
