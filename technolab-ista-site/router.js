/* ============================================================================
   ROUTAGE DE L'ADMINISTRATION — TechnoLAB-ISTA
   ----------------------------------------------------------------------------
   • #admin-pro  (ou Ctrl+Maj+A) → édition visuelle du vrai site (aucun code)
   • #console                    → console avancée conservée (dépannage)
   • bouton discret en bas de page pour ouvrir le mode édition
   Sans JavaScript d'animation, sans requête réseau, compatible file:// et https.
   ========================================================================== */
(function (W, D) {
  'use strict';

  var MAP = {
    /* #admin-pro : la console à formulaires (menu à gauche) */
    'admin-pro': 'console', 'adminpro': 'console', 'studio': 'console',
    /* #editeur : édition directe sur la page (clic sur les textes) */
    'editeur': 'pro', 'edition': 'pro', 'page': 'pro',
    /* console avancée conservée */
    'console-avancee': 'legacy-pro', 'supabase': 'legacy-pro', 'avance': 'legacy-pro',
    'admin': 'legacy'
  };
  var current = 'public';

  function route() {
    var raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0].toLowerCase();
    return MAP[raw] || 'public';
  }
  W.istaReadRoute = function () { return route(); };

  /* ------------------------------------------------------------------ public */
  function showPublic() {
    D.documentElement.removeAttribute('data-ista-editing');
    if (W.IstaConsole && W.IstaConsole.close) { try { W.IstaConsole.close(); } catch (e) {} }
    if (W.IstaVisual && W.IstaVisual.state && W.IstaVisual.state.mode === 'admin' && W.IstaVisual.stop) {
      try { W.IstaVisual.stop(); } catch (e) {}
    }
    D.body.classList.remove('pro-mode', 'cms-mode');
    var pro = D.getElementById('pro-root');
    if (pro) { pro.classList.add('hidden'); pro.style.display = ''; }
    var lg = D.getElementById('admin-root');
    if (lg) { lg.classList.add('hidden'); lg.style.display = ''; }
    current = 'public';
  }

  /* ------------------------------------------------------------- console */
  function showConsole() {
    D.documentElement.setAttribute('data-ista-editing', '1');
    D.body.classList.remove('cms-mode');
    var pro = D.getElementById('pro-root');
    if (pro) { pro.classList.add('hidden'); pro.style.display = ''; }
    if (W.IstaQueue && W.IstaQueue.length) {
      try { W.IstaQueue.shift(); } catch (e) {}
    }
    if (W.IstaConsole && W.IstaConsole.open) {
      try { W.IstaConsole.open(); current = 'console'; return true; } catch (e) {}
      return false;
    }
    /* module pas encore chargé : on réessaie juste après */
    setTimeout(function () {
      if (route() === 'console' && W.IstaConsole && W.IstaConsole.open) {
        try { W.IstaConsole.open(); current = 'console'; } catch (e) {}
      }
    }, 120);
    return true;
  }

  /* ------------------------------------------------------- édition visuelle */
  function showEditor() {
    D.documentElement.setAttribute('data-ista-editing', '1');
    D.body.classList.remove('cms-mode');
    var pro = D.getElementById('pro-root');
    if (pro) { pro.classList.add('hidden'); pro.style.display = ''; pro.innerHTML = ''; }
    var lg = D.getElementById('admin-root');
    if (lg) { lg.classList.add('hidden'); lg.style.display = ''; }
    if (W.IstaVisual && W.IstaVisual.open) {
      try { W.IstaVisual.open(); current = 'pro'; return true; } catch (e) {}
    }
    return false;
  }

  /* -------------------------------------------------------- console avancée */
  function showLegacyPro() {
    if (W.IstaVisual && W.IstaVisual.stop) { try { W.IstaVisual.stop(); } catch (e) {} }
    D.body.classList.remove('cms-mode');
    var pro = D.getElementById('pro-root');
    if (pro) { pro.classList.remove('hidden'); pro.style.display = 'flex'; }
    if (W.istaLegacyProOpen) { try { W.istaLegacyProOpen(); } catch (e) {} }
    else if (W.IstaPro && W.IstaPro.open) { try { W.IstaPro.open(); } catch (e) {} }
    current = 'legacy-pro';
  }

  function apply() {
    var want = route();
    if (want === 'console') { if (!showConsole()) showPublic(); }
    else if (want === 'pro') { if (!showEditor()) showPublic(); }
    else if (want === 'legacy-pro') showLegacyPro();
    else if (want === 'legacy') {
      if (W.IstaVisual && W.IstaVisual.stop) { try { W.IstaVisual.stop(); } catch (e) {} }
      if (W.IstaPro && W.IstaPro.open) { try { W.IstaPro.open(); } catch (e) {} }
      current = 'legacy';
    } else if (current !== 'public') {
      showPublic();
    }
  }
  W.istaApplyRoute = apply;

  /* ------------------------------------- verrou : #admin-pro n'ouvre QUE l'éditeur */
  (function lock() {
    var P = W.IstaPro || (W.IstaPro = {});
    var real = null;
    try {
      Object.defineProperty(P, 'open', {
        configurable: true,
        get: function () {
          return function () {
            if (route() === 'pro' && W.IstaVisual && W.IstaVisual.open) {
              try { return W.IstaVisual.open(); } catch (e) {}
            }
            if (real) return real.apply(P, arguments);
          };
        },
        set: function (fn) { real = fn; }
      });
      W.istaLegacyProOpen = function () { if (real) return real.apply(P, arguments); };
    } catch (e) {}
    /* garde-fou : la console ne doit pas réapparaître par-dessus l'éditeur */
    var guard = setInterval(function () {
      if (route() === 'legacy-pro') return;
      if (!(W.IstaVisual && W.IstaVisual.state && W.IstaVisual.state.mode === 'admin')) return;
      var pro = D.getElementById('pro-root');
      if (pro && !pro.classList.contains('hidden')) {
        pro.classList.add('hidden'); pro.style.display = '';
      }
    }, 400);
    setTimeout(function () { clearInterval(guard); }, 20000);
  })();

  /* ----------------------------------------------------- raccourci clavier */
  D.addEventListener('keydown', function (ev) {
    if (!(ev.ctrlKey && ev.shiftKey && (ev.key === 'A' || ev.key === 'a'))) return;
    ev.preventDefault();
    if (route() === 'pro') { location.hash = ''; }
    else { location.hash = '#admin-pro'; apply(); }
  });

  /* ------------------------------- bouton discret en bas de chaque page */
  function addButton() {
    if (D.getElementById('ista-admin-btn')) return;
    var b = D.createElement('a');
    b.id = 'ista-admin-btn';
    b.href = '#admin-pro';
    b.setAttribute('aria-label', 'Modifier le site');
    b.title = 'Modifier le site (Ctrl + Maj + A)';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
      '<span>Modifier le site</span>';
    b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:9990;display:inline-flex;' +
      'align-items:center;gap:7px;background:rgba(15,42,68,.92);color:#fff;text-decoration:none;' +
      'font:600 11px/1 Poppins,system-ui,sans-serif;letter-spacing:.04em;padding:10px 13px;border-radius:999px;' +
      'box-shadow:0 10px 24px -12px rgba(6,23,37,.8);border:1px solid rgba(218,157,60,.55);opacity:.72;' +
      'transition:opacity .2s,transform .2s';
    b.onmouseenter = function () { b.style.opacity = '1'; b.style.transform = 'translateY(-1px)'; };
    b.onmouseleave = function () { b.style.opacity = '.72'; b.style.transform = ''; };
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      location.hash = '#admin-pro';
      apply();
    });
    D.body.appendChild(b);
  }

  /* -------------------------------------------------------------- démarrage */
  function boot() {
    apply();
    addButton();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(apply, 400);
  setTimeout(apply, 1500);
  W.addEventListener('hashchange', apply);
  W.addEventListener('popstate', function () { setTimeout(apply, 40); });
})(window, document);
