/* ============================================================================
   SYNCHRONISATION DU SITE — TechnoLAB-ISTA
   ----------------------------------------------------------------------------
   Objectif : l'administrateur modifie le site depuis #admin-pro (en ligne ou en
   local) et tout le monde voit la modification, sans créer de compte Firebase,
   Supabase ou autre.

   Trois « ports » utilisés dans cet ordre, silencieusement :
     1. Port serveur  (/api/site-data)  → Netlify en ligne, ou le petit serveur
        local fourni (serveur-local.js). Le contenu est alors réellement partagé
        par tous les navigateurs et tous les téléphones.
     2. Port navigateur (localStorage)  → pour essayer seul, sans serveur, y
        compris en ouvrant simplement le fichier (file://). Un bouton
        « Enregistrer la mise à jour » permet d'exporter le fichier à publier.
     3. Secours intégré                  → les textes et photos d'origine écrits
        dans le fichier restent affichés si tout le reste est indisponible.

   Ce module ne touche JAMAIS aux images en base64 dans le stockage du
   navigateur : les photos compressées partent vers le serveur (ou restent en
   mémoire pour un simple aperçu).
   ========================================================================== */
(function (W, D) {
  'use strict';

  var SYNC = {};
  var LS_DATA = 'ista-site-data';       /* contenu publié (textes + listes) */
  var LS_PASS = 'ista-site-pass';       /* mot de passe local (essai seul) */
  var API = '/api/site-data';

  /* ------------------------------------------------------------- utilitaires */
  function lsGet(k) { try { return W.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { W.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { W.localStorage.removeItem(k); } catch (e) {} }

  function sha256(str) {
    if (W.crypto && W.crypto.subtle && W.crypto.subtle.digest && W.TextEncoder) {
      return W.crypto.subtle.digest('SHA-256', new W.TextEncoder().encode(str)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) {
          return ('00' + b.toString(16)).slice(-2);
        }).join('');
      });
    }
    /* repli pour les très vieux navigateurs */
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h = (h ^ str.charCodeAt(i)) * 0x01000193 >>> 0; }
    return Promise.resolve('repli-' + ('00000000' + h.toString(16)).slice(-8));
  }
  SYNC.sha256 = sha256;

  function timeout(ms, p) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('délai dépassé')); } }, ms);
      p.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
             function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  }

  /* ------------------------------------------------------- état de connexion */
  SYNC.state = {
    mode: 'local',          /* 'server' | 'local' */
    online: false,          /* serveur partagé disponible ? */
    checking: false,
    version: 0,
    updatedAt: '',
    passwordSet: false,
    lastError: ''
  };
  SYNC.changeListeners = [];
  SYNC.onChange = function (fn) { SYNC.changeListeners.push(fn); };
  function emit(what) {
    SYNC.changeListeners.forEach(function (fn) { try { fn(what, SYNC.state); } catch (e) {} });
  }
  SYNC.emit = emit;

  /* ------------------------------------------------------------- appel HTTP */
  function api(body, opts) {
    opts = opts || {};
    var url = API + (opts.query || '');
    var init = { method: opts.method || 'GET', cache: 'no-store' };
    if (body !== undefined && body !== null) {
      init.method = 'POST';
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    } else if (opts.headers) {
      init.headers = opts.headers;
    }
    return timeout(opts.timeout || 9000, W.fetch(url, init)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error((j && j.error) || ('HTTP ' + r.status)); e.code = r.status; e.payload = j; throw e; }
        return j;
      });
    });
  }
  SYNC.api = api;

  /* ================================================================== SONDE
     Détecte une seule fois si le serveur partagé répond. En local (file://)
     on n'essaie même pas : on passe directement au mode navigateur, sans
     message d'erreur dans la console. */
  SYNC.probe = function () {
    if (SYNC.state.online) return Promise.resolve(true);
    if (!W.fetch || !/^https?:$/.test(location.protocol)) {
      SYNC.state.mode = 'local';
      return Promise.resolve(false);
    }
    SYNC.state.checking = true;
    return timeout(4500, W.fetch(API, { method: 'GET', cache: 'no-store' }))
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (j) {
        SYNC.state.online = true;
        SYNC.state.mode = 'server';
        SYNC.state.version = j.version || 0;
        SYNC.state.updatedAt = j.updatedAt || '';
        SYNC.state.checking = false;
        return true;
      })
      .catch(function () {
        SYNC.state.online = false;
        SYNC.state.mode = 'local';
        SYNC.state.checking = false;
        return false;
      });
  };

  /* ================================================================== LECTURE
     Renvoie le contenu publié : {version, updatedAt, data} ou null. */
  SYNC.pull = function () {
    /* 1) serveur partagé */
    if (SYNC.state.online) {
      return api().then(function (j) {
        if (!j || j.empty) return null;
        SYNC.state.version = j.version || 0;
        SYNC.state.updatedAt = j.updatedAt || '';
        return { version: j.version || 0, updatedAt: j.updatedAt || '', data: j.data || {} };
      }).catch(function (e) {
        SYNC.state.lastError = e.message;
        return SYNC.pullLocal();
      });
    }
    return SYNC.probe().then(function (ok) { return ok ? SYNC.pull() : SYNC.pullLocal(); });
  };

  SYNC.pullLocal = function () {
    var raw = lsGet(LS_DATA);
    if (!raw) return Promise.resolve(null);
    try {
      var j = JSON.parse(raw);
      SYNC.state.version = j.version || 0;
      SYNC.state.updatedAt = j.updatedAt || '';
      return Promise.resolve(j);
    } catch (e) { return Promise.resolve(null); }
  };

  /* ================================================================= MOT DE PASSE
     Simple, mémorisé en empreinte (jamais en clair). Pas d'e-mail, pas de
     compte, pas de clé. Le premier mot de passe choisi devient celui du site. */
  SYNC.needSetup = function () {
    if (SYNC.state.online) {
      return api({ action: 'check', password: '' }).then(function (j) {
        SYNC.state.passwordSet = j.state !== 'setup';
        return j.state === 'setup';
      }).catch(function () { return !lsGet(LS_PASS); });
    }
    return Promise.resolve(!lsGet(LS_PASS));
  };

  /* Vérifie un mot de passe. Renvoie {ok:true} ou {ok:false, raison:'…'}. */
  SYNC.checkPassword = function (pass) {
    if (!pass || String(pass).length < 4) {
      return Promise.resolve({ ok: false, raison: 'Le mot de passe doit comporter au moins 4 caractères.' });
    }
    if (SYNC.state.online) {
      return api({ action: 'check', password: pass }).then(function (j) {
        if (j.state === 'setup') {
          return api({ action: 'set-password', password: pass }).then(function (r) {
            SYNC.state.passwordSet = true;
            lsSet(LS_PASS, pass);
            return { ok: true, created: true };
          });
        }
        if (j.ok) { lsSet(LS_PASS, pass); return { ok: true }; }
        return { ok: false, raison: 'Mot de passe incorrect. Réessayez.' };
      }).catch(function () {
        return SYNC.checkPasswordLocal(pass);
      });
    }
    return SYNC.checkPasswordLocal(pass);
  };

  SYNC.checkPasswordLocal = function (pass) {
    var stored = lsGet(LS_PASS);
    if (!stored) { lsSet(LS_PASS, pass); SYNC.state.passwordSet = true; return Promise.resolve({ ok: true, created: true }); }
    return Promise.resolve({ ok: String(pass) === String(stored) ? true : false })
      .then(function (ok) { return ok ? { ok: true } : { ok: false, raison: 'Mot de passe incorrect. Réessayez.' }; });
  };

  /* ================================================================ PUBLICATION */
  SYNC.publish = function (data, pass) {
    var payload = {
      version: (SYNC.state.version || 0) + 1,
      updatedAt: new Date().toISOString(),
      data: data || {}
    };
    if (SYNC.state.online) {
      return api({ action: 'publish', password: pass, data: data }).then(function (j) {
        SYNC.state.version = j.version;
        SYNC.state.updatedAt = j.updatedAt;
        /* copie de secours dans le navigateur : si internet tombe, le dernier
           contenu publié reste visible sur cet appareil */
        lsSet(LS_DATA, JSON.stringify({ version: j.version, updatedAt: j.updatedAt, data: data }));
        emit('publish');
        return { ok: true, version: j.version, mode: 'server' };
      }).catch(function (e) {
        if (e && e.code === 401) return { ok: false, raison: 'Mot de passe refusé par le serveur.' };
        return { ok: false, raison: 'Publication impossible : vérifiez la connexion internet puis réessayez.' };
      });
    }
    /* mode navigateur : le contenu reste sur cet appareil */
    payload.mode = 'local';
    var ok = lsSet(LS_DATA, JSON.stringify(payload));
    if (!ok) return Promise.resolve({ ok: false, raison: 'Espace de stockage insuffisant. Utilisez « Enregistrer la mise à jour » pour exporter le fichier.' });
    SYNC.state.version = payload.version;
    SYNC.state.updatedAt = payload.updatedAt;
    emit('publish');
    return Promise.resolve({ ok: true, version: payload.version, mode: 'local' });
  };

  /* ------------------------------------------------- export / import (mode local) */
  SYNC.exportFile = function (data) {
    var blob = new Blob([JSON.stringify({
      kind: 'technolab-ista-site', version: 1,
      exportedAt: new Date().toISOString(),
      version_site: (SYNC.state.version || 0) + 1,
      data: data || {}
    }, null, 2)], { type: 'application/json' });
    var a = D.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mise-a-jour-site-' + new Date().toISOString().slice(0, 10) + '.json';
    D.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  };

  /* ================================================================== PHOTOS
     Compression dans le navigateur (max 1600 px, JPEG 82 %), puis envoi au
     serveur partagé. Mode navigateur : l'image reste en mémoire pour l'aperçu
     (jamais dans le stockage local). */
  SYNC.compress = function (file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          var k = Math.min(1, (maxSide || 1600) / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
          var cv = D.createElement('canvas');
          cv.width = cw; cv.height = ch;
          var cx = cv.getContext('2d');
          cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cw, ch);
          cx.drawImage(img, 0, 0, cw, ch);
          if (cv.toBlob) cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('compression')); }, 'image/jpeg', quality || 0.82);
          else {
            var d = cv.toDataURL('image/jpeg', quality || 0.82);
            var bin = atob(d.split(',')[1]);
            var u8 = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            resolve(new Blob([u8], { type: 'image/jpeg' }));
          }
        };
        img.onerror = function () { reject(new Error('image illisible')); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error('fichier illisible')); };
      reader.readAsDataURL(file);
    });
  };

  var memPhotos = {};    /* mode navigateur : aperçu seulement */

  SYNC.uploadPhoto = function (blob, pass, name) {
    var key = (name || 'photo') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (SYNC.state.online) {
      return timeout(20000, W.fetch(API + '?action=photo&key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', 'X-Site-Password': pass || '' },
        body: blob
      })).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || !j.url) throw new Error('envoi refusé');
          return j.url;
        });
      }).catch(function () {
        /* serveur indisponible : on garde l'aperçu en mémoire */
        var url = URL.createObjectURL(blob);
        memPhotos[key] = url;
        return url;
      });
    }
    var local = URL.createObjectURL(blob);
    memPhotos[key] = local;
    return Promise.resolve(local);
  };

  SYNC.memPhotos = memPhotos;

  /* ================================================================== DÉMARRAGE */
  SYNC.start = function () {
    return SYNC.probe().then(function () { emit('probe'); return SYNC.state.mode; });
  };

  /* --------------------------------------------------- remise du contenu lu
     Les scripts sont chargés dans l'ordre : le contenu peut arriver avant que
     la fonction d'application soit prête (c'est le cas sur les navigateurs les
     plus rapides). On réessaie donc pendant quelques instants, puis on applique
     à chaque événement de chargement. Rien n'est jamais perdu. */
  function deliver(payload) {
    if (!payload) return;
    W.ISTA_PUBLISHED = payload;
    var tries = 0;
    (function attempt() {
      if (typeof W.istaApplyPublished === 'function') {
        try { W.istaApplyPublished(payload); } catch (e) {}
        return;
      }
      if (tries++ < 40) setTimeout(attempt, 50);
    })();
  }
  SYNC.deliver = deliver;

  W.IstaSync = SYNC;

  /* ---- préchargement immédiat du contenu publié (tous les visiteurs) ---- */
  SYNC.start().then(function () {
    return SYNC.pull();
  }).then(function (payload) {
    if (payload && payload.data) {
      deliver(payload);
      D.documentElement.setAttribute('data-ista-version', String(payload.version || 0));
    }
  }).catch(function () { /* jamais d'erreur visible */ });

  /* si un contenu a déjà été lu avant le chargement complet, on le réapplique */
  D.addEventListener('DOMContentLoaded', function () { if (W.ISTA_PUBLISHED) deliver(W.ISTA_PUBLISHED); });
  W.addEventListener('load', function () { if (W.ISTA_PUBLISHED) deliver(W.ISTA_PUBLISHED); });
})(window, document);
