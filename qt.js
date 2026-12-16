/* CHEMTECH on the web: the page's side of the window toolkit.
 *
 * The Python side (shim/PySide6) records drawing as a flat list and asks for widgets as ordinary
 * elements. This file replays the drawings on canvases and passes clicks, drags and keys back.
 * Nothing in here knows any chemistry.
 */
(function () {
  "use strict";

  var QT = window.QT = { py: {}, images: {}, byId: {} };
  var FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  QT.family = FAMILY;

  /* ───────── Text ───────── */

  var pad = document.createElement("canvas").getContext("2d"), widths = new Map(), heights = {};
  QT.width = function (font, text) {
    var key = font + "\u0001" + text, w = widths.get(key);
    if (w === undefined) {
      pad.font = font;
      w = pad.measureText(text).width;
      if (widths.size > 6000) widths.clear();
      widths.set(key, w);
    }
    return w;
  };
  function tall(font) {
    var h = heights[font];
    if (!h) {
      pad.font = font;
      var m = pad.measureText("Hg"), cap = pad.measureText("H"), low = pad.measureText("x");
      h = heights[font] = { up: m.fontBoundingBoxAscent, down: m.fontBoundingBoxDescent, cap: cap.actualBoundingBoxAscent, low: low.actualBoundingBoxAscent };
    }
    return h;
  }
  QT.height = function (font, what) { return tall(font)[what]; };

  // Splits text into lines no wider than `wide`.
  function wrap(font, text, wide) {
    var out = [];
    text.split("\n").forEach(function (part) {
      var line = "";
      part.split(" ").forEach(function (word) {
        var next = line ? line + " " + word : word;
        if (line && QT.width(font, next) > wide) { out.push(line); line = word; } else line = next;
      });
      out.push(line);
    });
    return out;
  }
  function boxed(c, text, x, y, w, h, flags) {
    var font = c.font, t = tall(font), step = (t.up + t.down) * 1.02;
    var lines = flags & 0x1000 ? wrap(font, text, w + .5) : text.split("\n"), all = step * lines.length;
    var top = flags & 0x80 ? y + (h - all) / 2 : flags & 0x40 ? y + h - all : y;
    lines.forEach(function (line, i) {
      var wide = flags & 6 ? QT.width(font, line) : 0;
      c.fillText(line, flags & 4 ? x + (w - wide) / 2 : flags & 2 ? x + w - wide : x, top + i * step + t.up + (step - t.up - t.down) / 2);
    });
  }

  /* ───────── Drawing ───────── */

  function trace(c, s) {                       // a path, as letters and numbers
    for (var i = 0; i < s.length;) {
      switch (s[i++]) {
        case "M": c.moveTo(s[i++], s[i++]); break;
        case "L": c.lineTo(s[i++], s[i++]); break;
        case "Q": c.quadraticCurveTo(s[i++], s[i++], s[i++], s[i++]); break;
        case "C": c.bezierCurveTo(s[i++], s[i++], s[i++], s[i++], s[i++], s[i++]); break;
        case "A": {                            // centre, radii, start and sweep in degrees, anticlockwise like Qt
          var x = s[i++], y = s[i++], rx = s[i++], ry = s[i++], a = -s[i++] * Math.PI / 180, b = a - s[i++] * Math.PI / 180;
          c.ellipse(x, y, rx, ry, 0, a, b, b < a); break;
        }
        case "E": { var ex = s[i++], ey = s[i++], ea = s[i++], eb = s[i++]; c.moveTo(ex + ea, ey); c.ellipse(ex, ey, ea, eb, 0, 0, 6.28319); c.closePath(); break; }
        case "U": c.roundRect(s[i++], s[i++], s[i++], s[i++], s[i++]); break;
        case "P": {                            // a thick line with round ends
          var x0 = s[i++], y0 = s[i++], x1 = s[i++], y1 = s[i++], r = s[i++], t = Math.atan2(y1 - y0, x1 - x0);
          c.moveTo(x1 + r * Math.cos(t - Math.PI / 2), y1 + r * Math.sin(t - Math.PI / 2));
          c.arc(x1, y1, r, t - Math.PI / 2, t + Math.PI / 2); c.arc(x0, y0, r, t + Math.PI / 2, t + Math.PI * 1.5); c.closePath(); break;
        }
        case "Z": c.closePath(); break;
      }
    }
  }
  function ink(c, mode, rule) { if (mode & 1) c.fill(rule || "nonzero"); if (mode & 2) c.stroke(); }
  function stops(g, list) { for (var i = 0; i < list.length; i += 2) g.addColorStop(list[i], list[i + 1]); return g; }

  function replay(c, o) {
    var n = o.length, i = 0, pen = "#000", depth = 0, pens = [];
    while (i < n) {
      switch (o[i++]) {
        case "p": {
          pen = o[i++]; c.strokeStyle = pen;
          var wide = o[i++], cap = o[i++], join = o[i++], dash = o[i++], off = o[i++], flat = o[i++];
          if (flat) wide /= Math.hypot(c.getTransform().a, c.getTransform().b) / (c.ratio || 1);
          c.lineWidth = wide || 1; c.lineCap = cap; c.lineJoin = join;
          c.setLineDash(dash ? dash.map(function (d) { return d * (wide || 1); }) : []);
          c.lineDashOffset = off * (wide || 1);
          break;
        }
        case "b": c.fillStyle = o[i++]; break;
        case "l": c.fillStyle = stops(c.createLinearGradient(o[i++], o[i++], o[i++], o[i++]), o[i++]); break;
        case "r": { var gx = o[i++], gy = o[i++], gr = o[i++]; c.fillStyle = stops(c.createRadialGradient(gx, gy, 0, gx, gy, Math.max(.01, gr)), o[i++]); break; }
        case "e": c.beginPath(); c.ellipse(o[i++], o[i++], Math.abs(o[i++]), Math.abs(o[i++]), 0, 0, 6.28319); ink(c, o[i++]); break;
        case "n": c.beginPath(); c.moveTo(o[i++], o[i++]); c.lineTo(o[i++], o[i++]); c.stroke(); break;
        case "N": { var ls = o[i++]; c.beginPath(); for (var a = 0; a < ls.length; a += 4) { c.moveTo(ls[a], ls[a + 1]); c.lineTo(ls[a + 2], ls[a + 3]); } c.stroke(); break; }
        case "y": case "Y": {
          var ps = o[i++], mode = o[i++];
          c.beginPath();
          for (var b = 0; b < ps.length; b += 2) b ? c.lineTo(ps[b], ps[b + 1]) : c.moveTo(ps[0], ps[1]);
          if (mode & 4) c.closePath();
          ink(c, mode & 3);
          break;
        }
        case "o": { var ds = o[i++]; c.beginPath(); for (var d = 0; d < ds.length; d += 2) { c.moveTo(ds[d], ds[d + 1]); c.lineTo(ds[d] + .01, ds[d + 1]); } c.stroke(); break; }
        case "t": c.beginPath(); c.rect(o[i++], o[i++], o[i++], o[i++]); ink(c, o[i++]); break;
        case "u": c.beginPath(); c.roundRect(o[i++], o[i++], o[i++], o[i++], Math.max(0, o[i++])); ink(c, o[i++]); break;
        case "h": {
          var segs = o[i++], how = o[i++], rule = o[i++], inside = o[i++];
          if (inside) { c.save(); c.beginPath(); trace(c, inside); c.clip(); }
          c.beginPath(); trace(c, segs); ink(c, how, rule);
          if (inside) c.restore();
          break;
        }
        case "a": { c.beginPath(); trace(c, ["A", o[i++], o[i++], o[i++], o[i++], o[i++], o[i++]]); c.stroke(); break; }
        case "i": {
          var id = o[i++], x = o[i++], y = o[i++], w = o[i++], h = o[i++], part = o[i++], im = QT.images[id];
          if (im && (im.width || im.naturalWidth)) part ? c.drawImage(im, part[0], part[1], part[2], part[3], x, y, w, h) : c.drawImage(im, x, y, w, h);
          break;
        }
        case "F": c.font = o[i++]; break;
        case "x": { var old = c.fillStyle; c.fillStyle = pen; c.fillText(o[i++], o[i++], o[i++]); c.fillStyle = old; break; }
        case "X": { var was = c.fillStyle; c.fillStyle = pen; boxed(c, o[i++], o[i++], o[i++], o[i++], o[i++], o[i++]); c.fillStyle = was; break; }
        case "c": c.globalCompositeOperation = o[i++]; break;
        case "A": c.globalAlpha = o[i++]; break;
        case "s": c.save(); pens.push(pen); depth++; break;
        case "S": if (depth) { c.restore(); pen = pens.pop(); depth--; } break;
        case "T": c.translate(o[i++], o[i++]); break;
        case "K": c.scale(o[i++], o[i++]); break;
        case "R": c.rotate(o[i++] * Math.PI / 180); break;
        case "C": c.beginPath(); c.rect(o[i++], o[i++], o[i++], o[i++]); c.clip(); break;
        case "H": { c.beginPath(); trace(c, o[i++]); c.clip(o[i++]); var more = o[i++]; if (more) { c.beginPath(); trace(c, more); c.clip(); } break; }
        case "g": grid(c, o[i++], o[i++], o[i++], o[i++], o[i++], o[i++]); break;
        default: throw new Error("drawing step " + o[i - 1]);
      }
    }
    while (depth--) c.restore();
  }

  // The dotted workspace grid, as one repeated tile so that zooming stays quick.
  function grid(c, left, top, right, bottom, step, shade) {
    var zoom = Math.hypot(c.getTransform().a, c.getTransform().b) / (c.ratio || 1);
    while (step * zoom < 12) step *= 5;
    var rows = [[1.4, false], [3, true]];
    c.strokeStyle = shade; c.lineCap = "round"; c.setLineDash([]);
    rows.forEach(function (r) {
      c.lineWidth = r[0] / zoom;
      c.beginPath();
      for (var i = Math.floor(left / step); i <= Math.ceil(right / step); i++) {
        for (var j = Math.floor(top / step); j <= Math.ceil(bottom / step); j++) {
          if ((i % 5 === 0 && j % 5 === 0) !== r[1]) continue;
          c.moveTo(i * step, j * step); c.lineTo(i * step + .01, j * step);
        }
      }
      c.stroke();
    });
  }

  // Draws a widget. Its canvas follows the size of the element.
  QT.paint = function (id, text) {
    var el = QT.byId[id], s = el && el.surface;
    if (!s) return;
    var c = s.ctx || (s.ctx = s.getContext("2d")), r = c.ratio = s.ratio || 1;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, s.width, s.height);
    c.setTransform(r, 0, 0, r, 0, 0);
    c.save(); replay(c, JSON.parse(text)); c.restore();
  };

  /* ───────── Pictures ───────── */

  QT.image = function (id, w, h) {
    var s = document.createElement("canvas");
    s.width = Math.max(1, w); s.height = Math.max(1, h);
    QT.images[id] = s;
  };
  QT.draw = function (id, text, ratio) {
    var s = QT.images[id]; if (!s) return;
    var c = s.ctx || (s.ctx = s.getContext("2d"));
    c.ratio = ratio;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    c.save(); replay(c, JSON.parse(text)); c.restore();
  };
  QT.fill = function (id, css) {
    var s = QT.images[id], c = s.ctx || (s.ctx = s.getContext("2d"));
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, s.width, s.height);
    if (css) { c.fillStyle = css; c.fillRect(0, 0, s.width, s.height); }
  };
  QT.load = function (id, url) { var im = new Image(); im.onload = function () { QT.py.arrived(); }; im.src = url; QT.images[id] = im; };
  QT.url = function (id) { var s = QT.images[id]; return s.toDataURL ? s.toDataURL("image/png") : s.src; };
  QT.free = function (ids) { JSON.parse(ids).forEach(function (id) { delete QT.images[id]; }); };

  /* ───────── Size, sight and frames ───────── */

  var sizes = new ResizeObserver(function (list) {
    list.forEach(function (e) {
      var el = e.target, w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      if (el.surface) {
        var r = el.surface.ratio = Math.min(2, window.devicePixelRatio || 1);
        el.surface.width = Math.round(w * r); el.surface.height = Math.round(h * r);
      }
      QT.py.resized(el.wid, w, h);
    });
  });
  var sight = new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      var was = e.target.seen;
      e.target.seen = e.isIntersecting;
      if (e.isIntersecting && !was) QT.py.seen(e.target.wid);
    });
  });
  QT.watch = function (el, id, surface) {
    el.wid = id; QT.byId[id] = el;
    if (surface) {
      var s = document.createElement("canvas");
      s.className = "surface"; el.surface = s; el.prepend(s);
      sight.observe(el);
    }
    sizes.observe(el);
  };
  QT.know = function (el, id) { el.wid = id; QT.byId[id] = el; };
  QT.drop = function (id) {
    var el = QT.byId[id]; if (!el) return;
    sizes.unobserve(el); sight.unobserve(el); el.remove(); delete QT.byId[id];
  };
  QT.onscreen = function (id) { var el = QT.byId[id]; return !!(el && el.seen); };
  QT.focus = function (el) { if (el.focus) el.focus({ preventScroll: true }); };
  QT.font = function (el) { var s = getComputedStyle(el); return s.fontStyle + " " + s.fontWeight + " " + s.fontSize + " " + s.fontFamily; };
  QT.pixel = function (id, x, y) { return Array.from(QT.images[id].getContext("2d").getImageData(x, y, 1, 1).data); };

  // Lists: which row is chosen, bringing one into view, and which one is at a height.
  QT.mark = function (el, row) {
    el.querySelectorAll(".row.on").forEach(function (r) { r.classList.remove("on"); r.removeAttribute("aria-selected"); });
    var now = row < 0 ? null : el.querySelector('[data-row="' + row + '"]');
    if (now) { now.classList.add("on"); now.setAttribute("aria-selected", "true"); }
  };
  QT.reveal = function (el, row, middle) {
    var r = el.querySelector('[data-row="' + row + '"]');
    if (!r) return;
    var top = r.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop, tall = r.offsetHeight, head = el.querySelector("thead") ? 30 : 0;
    if (middle) el.scrollTop = top - (el.clientHeight - tall) / 2;
    else if (top - head < el.scrollTop) el.scrollTop = top - head;
    else if (top + tall > el.scrollTop + el.clientHeight) el.scrollTop = top + tall - el.clientHeight;
  };
  QT.rowAt = function (el, y) {
    var rows = el.querySelectorAll("[data-row]");
    for (var i = 0; i < rows.length; i++) { var b = rows[i].getBoundingClientRect(); if (y >= b.top && y < b.bottom) return +rows[i].dataset.row; }
    return -1;
  };

  // Puts a menu near a point, inside the window. `up` is how far to jump to open upwards instead.
  QT.popup = function (el, x, y, up) {
    el.at = [x, y, up]; el.style.left = el.style.top = "0px"; el.style.maxHeight = "";
    QT.fit(el);
  };
  QT.fit = function (el) {
    var x = el.at[0], y = el.at[1], up = el.at[2], w = el.offsetWidth, h = el.scrollHeight + 2, room = window.innerHeight;
    var below = room - y - 8, above = y - up - 8;
    if (h > below && up && above > below) { h = Math.min(h, above); y = y - up - h; }
    else if (h > below && !up) { h = Math.min(h, room - 16); y = Math.max(8, room - h - 8); }
    else h = Math.min(h, below);
    el.style.maxHeight = h + "px";
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + "px"; el.style.top = y + "px";
  };
  QT.shown = function (el) { return el.isConnected && el.getClientRects().length > 0; };
  QT.box = function (el) { var r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };

  var going = false;
  function beat(now) { going = QT.py.frame(now); if (going) requestAnimationFrame(beat); }
  QT.wake = function () { if (!going) { going = true; requestAnimationFrame(beat); } };

  /* ───────── The pointer ───────── */

  var held = null, waiting = null, over = null, last = { t: 0, x: 0, y: 0, id: 0 }, drag = null, pressTimer = 0, fingers = new Map(), pinch = 0;
  var CONTROLS = "button, input, select, textarea, a, label.check, .rows, .popup, .sheet-grip";

  function mods(e) { return (e.shiftKey ? 0x02000000 : 0) | (e.ctrlKey || e.metaKey ? 0x04000000 : 0) | (e.altKey ? 0x08000000 : 0); }
  function target(e) {
    var t = e.target;
    if (!t || !t.closest) return null;
    if (t.closest(CONTROLS) && !t.closest("[data-mouse='own']")) return null;
    return t.closest("[data-mouse]");
  }
  function tell(kind, el, e, more) {
    var r = el.getBoundingClientRect();
    return QT.py.mouse(kind, el.wid, e.clientX - r.left, e.clientY - r.top, e.clientX, e.clientY, e.button === 1 ? 4 : e.button === 2 ? 2 : 1, e.buttons, mods(e), more || 0);
  }

  document.addEventListener("pointerdown", function (e) {
    QT.py.outside(e.target);
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, e);
      if (fingers.size === 2) {                // two fingers zoom, so let go of whatever the first one held
        if (held && !waiting) tell("cancel", held, e);
        held = waiting = null;
        clearTimeout(pressTimer);
        pinch = spread();
        return;
      }
    }
    var el = target(e);
    if (!el || e.button === 2) return;
    var twice = e.timeStamp - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < (e.pointerType === "touch" ? 22 : 7) && last.id === el.wid;
    last = { t: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY, id: el.wid };
    held = el;
    if (e.pointerType !== "touch") { try { el.setPointerCapture(e.pointerId); } catch (err) { /* it's gone already */ } }
    if (e.pointerType === "mouse") e.preventDefault();
    if (el.tabIndex >= 0) el.focus({ preventScroll: true });
    if (e.pointerType === "touch") {           // a finger may want to scroll or pinch, so wait for what it does
      waiting = { e: e, kind: twice ? "twice" : "down" };
      clearTimeout(pressTimer);
      if (el.dataset.menu) pressTimer = setTimeout(function () { if (held === el && waiting) { waiting = held = null; tell("menu", el, e); } }, 560);
      return;
    }
    tell(twice ? "twice" : "down", el, e);
  });
  function begin() { if (waiting && held) { var w = waiting; waiting = null; tell(w.kind, held, w.e); } }
  function spread() { var f = Array.from(fingers.values()); return { d: Math.hypot(f[0].clientX - f[1].clientX, f[0].clientY - f[1].clientY), x: (f[0].clientX + f[1].clientX) / 2, y: (f[0].clientY + f[1].clientY) / 2 }; }

  document.addEventListener("pointermove", function (e) {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
    if (fingers.size === 2 && pinch) {
      var now = spread(), at = document.elementFromPoint(now.x, now.y), el = at && at.closest("[data-mouse]");
      if (el) { var r = el.getBoundingClientRect(); QT.py.pinch(el.wid, now.d / (pinch.d || 1), now.x - r.left, now.y - r.top, now.x - pinch.x, now.y - pinch.y); }
      pinch = now;
      return;
    }
    if (drag) { dragMove(e); return; }
    if (waiting) { if (Math.hypot(e.clientX - waiting.e.clientX, e.clientY - waiting.e.clientY) < 7) return; begin(); }
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) > 9) clearTimeout(pressTimer);
    var t = held || target(e);
    if (t !== over && !held) {
      if (over && over.isConnected) QT.py.mouse("leave", over.wid, 0, 0, e.clientX, e.clientY, 0, 0, 0, 0);
      over = t;
      if (t) QT.py.mouse("enter", t.wid, 0, 0, e.clientX, e.clientY, 0, 0, 0, 0);
    }
    if (t && t.isConnected) tell("move", t, e);
  });
  function up(e) {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = 0;
    clearTimeout(pressTimer);
    if (drag) { dragEnd(e, e.type === "pointerup"); held = null; return; }
    if (waiting) { if (e.type === "pointerup") begin(); else held = waiting = null; }
    if (held) { var el = held; held = null; if (el.isConnected) tell(e.type === "pointerup" ? "up" : "cancel", el, e); }
  }
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
  document.addEventListener("contextmenu", function (e) {
    var el = target(e);
    if (el && el.dataset.menu) { e.preventDefault(); if (!fingers.size) tell("menu", el, e); }
  });
  document.addEventListener("wheel", function (e) {
    var el = e.target.closest && e.target.closest("[data-wheel], [data-sideways]");
    if (!el) return;
    if (el.dataset.sideways) { if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) { el.scrollLeft += e.deltaY; e.preventDefault(); } return; }
    e.preventDefault();
    var fine = e.deltaMode === 0 && !e.ctrlKey && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40);   // a trackpad, not a wheel
    var r = el.getBoundingClientRect(), k = e.ctrlKey ? 6 : e.deltaMode ? 32 : 1;
    QT.py.wheel(el.wid, e.clientX - r.left, e.clientY - r.top, -e.deltaX * k, -e.deltaY * k, fine && el.dataset.wheel === "pan", mods(e));
  }, { passive: false });

  /* ───────── Dragging something from one widget to another ───────── */

  QT.drag = function (picture, hotX, hotY, w, h) {
    var ghost = document.createElement("img");
    ghost.className = "ghost"; ghost.src = picture; ghost.width = w; ghost.height = h;
    ghost.style.transform = "translate(-9999px,-9999px)";
    document.body.appendChild(ghost);
    drag = { ghost: ghost, x: hotX, y: hotY, at: null };
    document.body.classList.add("dragging");
    held = null;
  };
  function landing(e) { var t = document.elementFromPoint(e.clientX, e.clientY); return t && t.closest("[data-catch]"); }
  function dragSend(kind, el, e) { var r = el.getBoundingClientRect(); return QT.py.drop(kind, el.wid, e.clientX - r.left, e.clientY - r.top, e.clientX, e.clientY); }
  function dragMove(e) {
    drag.ghost.style.transform = "translate(" + (e.clientX - drag.x) + "px," + (e.clientY - drag.y) + "px)";
    var el = landing(e);
    if (el !== drag.at) {
      if (drag.at) dragSend("leave", drag.at, e);
      drag.at = el;
      if (el) dragSend("enter", el, e);
    }
    if (el) dragSend("move", el, e);
  }
  function dragEnd(e, dropped) {
    if (dropped) dragMove(e);                  // a quick flick may have skipped the place it landed on
    var d = drag; drag = null;
    d.ghost.remove(); document.body.classList.remove("dragging");
    var el = dropped ? landing(e) : null;
    if (el) dragSend("drop", el, e); else if (d.at) dragSend("leave", d.at, e);
  }
  document.addEventListener("touchmove", function (e) { if (drag || (held && getComputedStyle(held).touchAction === "none")) e.preventDefault(); }, { passive: false });

  /* ───────── Buttons, fields, lists and keys ───────── */

  var repeat = 0;
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-click]");
    if (b && !b.disabled && !b.ate) QT.py.click(b.wid, mods(e));
    if (b) b.ate = false;
    var row = e.target.closest && e.target.closest("[data-row]");
    if (row && !row.closest("[data-mouse=own]")) { var list = row.closest(".rows"); QT.py.row(list.wid, +row.dataset.row, e.detail === 2); }
  });
  document.addEventListener("pointerdown", function (e) {   // hold to keep going
    var b = e.target.closest && e.target.closest("[data-repeat]");
    if (!b || b.disabled) return;
    repeat = setTimeout(function again() { if (b.disabled || !b.isConnected) return; b.ate = true; QT.py.click(b.wid, 0); repeat = setTimeout(again, 140); }, 420);
  });
  ["pointerup", "pointercancel", "blur"].forEach(function (n) { window.addEventListener(n, function () { clearTimeout(repeat); }, true); });
  function field(e, done) { var f = e.target.closest && e.target.closest("[data-field]"); if (f) QT.py.field(f.wid, f.type === "checkbox" ? String(f.checked) : f.value, done); }
  document.addEventListener("input", function (e) { field(e, false); });
  document.addEventListener("change", function (e) { field(e, true); });
  document.addEventListener("focusout", function (e) { var f = e.target.closest && e.target.closest("[data-field]"); if (f) QT.py.left(f.wid); var k = e.target.closest && e.target.closest("[data-keys]"); if (k) QT.py.blurred(k.wid); });

  document.addEventListener("focusin", function (e) { if (e.target.dataset && e.target.dataset.arrows) QT.py.focused(e.target.wid); });
  document.addEventListener("mousedown", function (e) { if (e.target.closest && e.target.closest(".picks")) e.preventDefault(); });   // keep typing

  document.addEventListener("keydown", function (e) {
    var f = e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), textarea"), k = e.target.closest && e.target.closest("[data-keys]");
    if (f && f.dataset.arrows && /^Arrow(Up|Down)$/.test(e.key)) { QT.py.arrow(f.wid, e.key === "ArrowUp" ? -1 : 1); e.preventDefault(); return; }
    if (f) { if (e.key === "Enter" && f.dataset.field) QT.py.entered(f.wid); if (e.key !== "Escape") return; }
    var m = (e.shiftKey ? 0x02000000 : 0) | (e.ctrlKey || e.metaKey ? 0x04000000 : 0) | (e.altKey ? 0x08000000 : 0);
    var name = e.altKey && /^(Key|Digit)/.test(e.code) ? e.code.slice(-1) : e.key;   // on a Mac, Alt changes the letter
    if (QT.py.key(k ? k.wid : 0, name, m, !!f, !!(e.target.closest && e.target.closest("button")))) e.preventDefault();
  });

  // A bar between two panes that can be dragged.
  QT.splitter = function (bar) {
    bar.addEventListener("pointerdown", function (e) {
      var a = bar.previousElementSibling, b = bar.nextElementSibling, upright = getComputedStyle(bar.parentNode).flexDirection === "column";
      var size = function (el) { return upright ? el.offsetHeight : el.offsetWidth; }, at = upright ? e.clientY : e.clientX, sa = size(a), sb = size(b);
      bar.setPointerCapture(e.pointerId);
      function move(m) {
        var d = Math.max(140 - sa, Math.min(sb - 140, (upright ? m.clientY : m.clientX) - at));
        a.style.setProperty("--share", sa + d); b.style.setProperty("--share", sb - d);
      }
      function stop() { bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", stop); }
      bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", stop);
    });
  };

  /* ───────── Files ───────── */

  QT.save = function (name, bytes, type) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes.slice ? bytes.slice() : bytes], { type: type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 20000);
  };
  QT.open = function (accept, then) {
    var f = document.createElement("input");
    f.type = "file"; f.accept = accept;
    f.onchange = function () { var file = f.files[0]; if (file) file.arrayBuffer().then(function (b) { then(file.name, new Uint8Array(b)); }); };
    f.click();
  };

  // Records a replay as a video, frame by frame in real time.
  QT.record = function (id, fps) {
    var s = QT.images[id], type = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].filter(function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); })[0];
    if (!type) return null;
    var parts = [], r = new MediaRecorder(s.captureStream(fps), { mimeType: type, videoBitsPerSecond: 8e6 });
    r.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
    return { kind: /mp4/.test(type) ? "mp4" : "webm", start: function () { r.start(500); },
      stop: function (then) { r.onstop = function () { new Blob(parts, { type: type }).arrayBuffer().then(function (b) { then(new Uint8Array(b)); }); }; r.stop(); } };
  };
})();
