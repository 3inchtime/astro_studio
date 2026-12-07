"use strict";
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const reduced = () =>
  preferences.motion || matchMedia("(prefers-reduced-motion: reduce)").matches;
const sampleImages = [
  ["silver", "银铬主视觉", "正面"],
  ["citron", "柠檬配色", "正面"],
  ["carbon", "石墨侧影", "侧面"],
  ["detail", "耳罩细节", "局部"],
];
const initial = () =>
  sampleImages.map(([id, name, angle]) => ({
    id,
    art: id,
    name,
    angle,
    fav: false,
  }));
let assets = initial(),
  activeView = "studio",
  chosen = new Set(),
  selection = false;
let groups = [],
  currentAsset,
  origin,
  comparing = false,
  serial = 0,
  timer,
  previewTimer,
  toastTimer;
let dragged = null,
  menuTarget,
  arranged = false;
const gallery = $("#gallery"),
  viewer = $("#viewer"),
  desk = $("#desk");
const art = (a) => "assets/" + a.art + ".webp";
const esc = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function icon(name) {
  return icons[name] || "";
}
$$("[data-icon]").forEach((el) => {
  el.outerHTML = icon(el.dataset.icon);
});
function toast(text) {
  $("#toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 2300);
}
function visible() {
  return assets.filter((a) => activeView !== "favorites" || a.fav);
}
function assetBy(id) {
  return assets.find((a) => a.id === id);
}
function cardNode(id) {
  return [...gallery.querySelectorAll(".asset")].find(
    (node) => node.dataset.id === id,
  );
}
function paintSelection() {
  gallery.classList.toggle("selection", selection);
  $("#select").setAttribute("aria-pressed", String(selection));
  $("#select span").textContent =
    selection && chosen.size ? "已选 " + chosen.size : "多选";
  for (const n of gallery.querySelectorAll(".asset")) {
    const yes = chosen.has(n.dataset.id);
    n.classList.toggle("selected", yes);
    const btn = n.querySelector(".pick");
    btn.innerHTML = yes ? icon("Check") : "";
    btn.setAttribute("aria-pressed", String(yes));
  }
}
function render() {
  clearHover();
  const rows = visible();
  $("#count").textContent = String(rows.length).padStart(2, "0");
  let markup = "",
    i = 0;
  for (const a of rows) {
    const group = groups.find(
      (g) =>
        g.includes(a.id) && rows.filter((x) => g.includes(x.id)).length > 1,
    );
    if (group) {
      const members = rows.filter((x) => group.includes(x.id));
      if (a !== members[0]) continue;
      markup +=
        '<button class="group-card" data-group="' +
        groups.indexOf(group) +
        '"><span class="stack">' +
        members
          .slice(0, 2)
          .map((x) => '<img src="' + art(x) + '" alt="">')
          .join("") +
        "</span><b>素材组 / " +
        members.length +
        " 张</b><small>点击展开</small></button>";
      continue;
    }
    const name = esc(a.name);
    markup +=
      '<article class="asset" data-id="' +
      a.id +
      '" style="--i:' +
      i++ +
      '" draggable="' +
      (!selection && activeView !== "library") +
      '">' +
      '<div class="asset-stage"><button class="asset-front ' +
      a.art +
      '" data-act="open" aria-label="预览' +
      name +
      '"><img src="' +
      art(a) +
      '" draggable="false" alt="' +
      name +
      '"></button>' +
      '<button class="asset-back" data-act="flip" aria-label="返回素材正面" inert><strong>' +
      name +
      "</strong><span>" +
      esc(a.angle) +
      "视图 / WEBP</span><small>点击翻回</small></button></div>" +
      '<div class="asset-controls"><button data-act="flip" title="翻面查看参数" aria-label="翻面查看参数">' +
      icon("Rotate3d") +
      '</button><button data-act="menu" title="素材操作" aria-label="素材操作">' +
      icon("MoreHorizontal") +
      "</button></div>" +
      '<button class="pick" data-act="pick" aria-label="选择' +
      name +
      '"></button><div class="caption"><strong tabindex="0" title="双击改名，停留预览">' +
      name +
      "</strong><small>" +
      esc(a.angle) +
      " / WEBP</small></div></article>";
  }
  gallery.innerHTML =
    markup ||
    '<p class="empty">还没有收藏。打开素材，点「收藏」后就能在这里找到它。</p>';
  paintSelection();
}
function togglePick(id) {
  chosen.has(id) ? chosen.delete(id) : chosen.add(id);
  paintSelection();
}
function switchView(view, record = true) {
  if (record && activeView !== view) {
    const url = new URL(location.href);
    url.hash = view === "studio" ? "" : view;
    history.pushState(null, "", url);
  }
  $("#preferences").hidden = view !== "settings";
  $(".assets").hidden = view === "settings";
  $(".crumb b").textContent = view === "settings" ? "设置" : "Orbit 01";
  activeView = view;
  gallery.classList.toggle("filmstrip", view === "library");
  gallery.scrollLeft = 0;
  $("#hint").innerHTML =
    icon("MousePointer2") +
    (view === "library"
      ? "左右拖动浏览素材，点击查看大图"
      : "点击素材查看大图，右键打开操作菜单");
  chosen.clear();
  selection = false;
  $("#toolbar").hidden = true;
  $("#tools").setAttribute("aria-expanded", "false");
  const titles = {
    studio: "创作工作台",
    library: "素材库",
    favorites: "已收藏",
    settings: "设置",
  };
  $("#view-title").textContent = titles[view];
  $("#assets-title").textContent =
    view === "studio"
      ? "项目素材"
      : view === "library"
        ? "全部素材"
        : "收藏素材";
  desk.hidden = view !== "studio";
  $("#arrange").hidden = view !== "studio";
  $$(".rail [data-view]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.view === view)),
  );
  positionRail();
  render();
}
function positionRail() {
  const b = $('.rail nav [aria-pressed="true"]');
  const indicator = $(".rail-indicator");
  indicator.hidden = !b;
  if (!b) return;
  indicator.style.transform =
    "translate(" + b.offsetLeft + "px," + b.offsetTop + "px)";
}
$$("[data-view]").forEach(
  (b) => (b.onclick = () => switchView(b.dataset.view)),
);
window.addEventListener("resize", () => {
  positionRail();
  hideMenu();
  clearHover();
});
function flip(a) {
  const node = cardNode(a.id),
    stage = node.querySelector(".asset-stage"),
    back = stage.classList.toggle("flipped");
  const front = stage.querySelector(".asset-front"),
    rear = stage.querySelector(".asset-back");
  front.inert = back;
  rear.inert = !back;
  node.querySelector(".asset-controls").hidden = back;
  (back ? rear : node.querySelector('[data-act="flip"][title]')).focus({
    preventScroll: true,
  });
}
function animateFrom(el, rect, reverse = false) {
  if (reduced() || !rect?.width || !rect.height) return;
  const r = el.getBoundingClientRect(),
    dx = rect.left + rect.width / 2 - r.left - r.width / 2,
    dy = rect.top + rect.height / 2 - r.top - r.height / 2;
  const tiny = {
    transform:
      "translate(" +
      dx +
      "px," +
      dy +
      "px) scale(" +
      Math.min(rect.width / r.width, rect.height / r.height) +
      ")",
    opacity: 0.4,
  };
  const frames = [tiny, { transform: "none", opacity: 1 }];
  return el.animate(reverse ? frames.reverse() : frames, {
    duration: reverse ? 160 : 260,
    easing: "cubic-bezier(.18,.75,.24,1)",
    fill: "none",
  });
}
function updateViewer() {
  $("#viewer-title").textContent = currentAsset.name;
  $("#view-img").src = art(currentAsset);
  $("#view-img").alt = currentAsset.name;
  $("#view-info").textContent = currentAsset.angle + "视图";
  if (comparing) {
    const other = assets.find((item) => item.art !== currentAsset.art);
    const image = $("#compare-layer img");
    image.src = art(other);
    image.alt = other.name;
    $("#view-info").textContent = currentAsset.name + " / " + other.name;
  }
  $("#compare").setAttribute("aria-pressed", String(comparing));
  $("#save").innerHTML =
    icon(currentAsset.fav ? "Check" : "Bookmark") +
    (currentAsset.fav ? "已收藏" : "收藏");
  for (const id of ["#compare-layer", "#split-line", "#split"])
    $(id).hidden = !comparing;
  $("#split").value = 50;
  updateSplit();
}
function updateSplit() {
  const p = $("#split").value;
  $("#split-line").style.left = p + "%";
  $("#compare-layer").style.clipPath = "inset(0 0 0 " + p + "%)";
}
$("#split").oninput = updateSplit;
function openViewer(a, button, split = false) {
  hideMenu();
  clearHover();
  currentAsset = a;
  origin = button;
  comparing = split;
  updateViewer();
  viewer.showModal();
  animateFrom(viewer, button?.getBoundingClientRect());
}
let closing = false;
async function closeViewer() {
  if (closing) return;
  closing = true;
  if (origin?.isConnected) {
    const a = animateFrom(viewer, origin.getBoundingClientRect(), true);
    if (a) await a.finished.catch(() => {});
  }
  viewer.close();
  closing = false;
  origin?.focus({ preventScroll: true });
}
viewer.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeViewer();
});
$("#compare").onclick = () => {
  comparing = !comparing;
  updateViewer();
};
$("#save").onclick = () => {
  currentAsset.fav = !currentAsset.fav;
  updateViewer();
  render();
};
$("#open-hero").onclick = (e) =>
  openViewer(assetBy($(".hero-art").dataset.id || "silver"), e.currentTarget);
$$("[data-close]").forEach(
  (b) =>
    (b.onclick = () =>
      b.dataset.close === "viewer"
        ? closeViewer()
        : $("#" + b.dataset.close).close()),
);
$$("dialog").forEach((d) =>
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      d === viewer ? closeViewer() : d.close();
  }),
);
function place(el, x, y) {
  el.style.left =
    Math.max(6, Math.min(x, innerWidth - el.offsetWidth - 8)) + "px";
  el.style.top =
    Math.max(6, Math.min(y, innerHeight - el.offsetHeight - 8)) + "px";
}
function clearHover() {
  clearTimeout(previewTimer);
  $("#hover-preview").hidden = true;
}
function hideMenu() {
  if ($("#popover").hidden) return;
  $("#popover").hidden = true;
}
function showMenu(a, x, y) {
  clearHover();
  menuTarget = a;
  const menu = $("#popover");
  menu.innerHTML = [
    ["open", "Expand", "展开预览"],
    ["rename", "Pencil", "重命名"],
    ["favorite", "Bookmark", a.fav ? "取消收藏" : "收藏素材"],
    ["left", "MoveHorizontal", "向前移动"],
  ]
    .map(
      ([k, i, t]) =>
        '<button data-menu="' + k + '">' + icon(i) + t + "</button>",
    )
    .join("");
  menu.hidden = false;
  place(menu, x, y);
  menu.querySelector("button").focus({ preventScroll: true });
}
function rename(a) {
  const label = cardNode(a.id)?.querySelector(".caption strong");
  if (!label) return;
  const input = document.createElement("input");
  input.value = a.name;
  input.maxLength = 40;
  input.setAttribute("aria-label", "素材名称");
  label.replaceWith(input);
  input.select();
  let done = false;
  function end(save) {
    if (done) return;
    done = true;
    if (save && input.value.trim()) a.name = input.value.trim();
    render();
    cardNode(a.id)
      ?.querySelector(".caption strong")
      .focus({ preventScroll: true });
  }
  input.onblur = () => end(true);
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) end(true);
    if (e.key === "Escape") end(false);
  };
}
$("#popover").onclick = (e) => {
  const k = e.target.closest("button")?.dataset.menu,
    a = menuTarget;
  if (!k || !a) return;
  hideMenu();
  if (k === "open")
    openViewer(a, cardNode(a.id)?.querySelector(".asset-front"));
  if (k === "rename") rename(a);
  if (k === "favorite") {
    a.fav = !a.fav;
    render();
    toast(a.fav ? "已收藏素材" : "已取消收藏");
  }
  if (k === "left") {
    const i = assets.indexOf(a);
    if (i > 0) {
      assets.splice(i, 1);
      assets.splice(i - 1, 0, a);
    }
    render();
  }
};
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest('#popover,[data-act="menu"]')) hideMenu();
});
// Keep a short press as a preview click and reserve horizontal drags for browsing.
let swallowGalleryClick = false;
gallery.addEventListener("pointerdown", (e) => {
  if (
    activeView !== "library" ||
    selection ||
    e.button !== 0 ||
    e.pointerType !== "mouse" ||
    !e.target.closest(".asset-front")
  )
    return;
  const x = e.clientX,
    start = gallery.scrollLeft,
    id = e.pointerId;
  let moved = false;
  swallowGalleryClick = false;
  function move(ev) {
    if (ev.pointerId !== id || (!moved && Math.abs(ev.clientX - x) < 5)) return;
    moved = true;
    gallery.setPointerCapture(id);
    gallery.scrollLeft = start + x - ev.clientX;
  }
  function end(ev) {
    if (ev.pointerId !== id) return;
    swallowGalleryClick = moved;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    setTimeout(() => {
      swallowGalleryClick = false;
    }, 0);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
});
gallery.addEventListener(
  "click",
  (e) => {
    if (swallowGalleryClick) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
gallery.oncontextmenu = (e) => {
  const node = e.target.closest(".asset");
  if (node) {
    e.preventDefault();
    showMenu(assetBy(node.dataset.id), e.clientX, e.clientY);
  }
};
gallery.onclick = (e) => {
  const g = e.target.closest("[data-group]");
  if (g) {
    const members = groups[Number(g.dataset.group)],
      r = g.getBoundingClientRect();
    groups.splice(Number(g.dataset.group), 1);
    render();
    members.forEach((id) => {
      const n = cardNode(id);
      if (n) animateFrom(n, r);
    });
    return;
  }
  const n = e.target.closest(".asset"),
    btn = e.target.closest("[data-act]");
  if (!n || !btn) return;
  const a = assetBy(n.dataset.id),
    k = btn.dataset.act;
  if (k === "menu") {
    const r = btn.getBoundingClientRect();
    showMenu(a, r.left, r.bottom);
  } else if (k === "pick" || (selection && k === "open")) togglePick(a.id);
  else if (k === "flip") flip(a);
  else openViewer(a, btn);
};
gallery.ondblclick = (e) => {
  if (e.target.matches(".caption strong"))
    rename(assetBy(e.target.closest(".asset").dataset.id));
};
gallery.onkeydown = (e) => {
  if (e.key === "F2" && e.target.closest(".asset")) {
    e.preventDefault();
    rename(assetBy(e.target.closest(".asset").dataset.id));
  }
};
gallery.onpointerover = (e) => {
  if (
    !preferences.hover ||
    e.pointerType !== "mouse" ||
    selection ||
    dragged ||
    !e.target.matches(".caption strong")
  )
    return;
  const el = e.target,
    a = assetBy(el.closest(".asset").dataset.id);
  clearHover();
  previewTimer = setTimeout(() => {
    const box = $("#hover-preview");
    box.innerHTML =
      '<img src="' + art(a) + '" alt=""><b>' + esc(a.name) + "</b>";
    box.hidden = false;
    const r = el.getBoundingClientRect();
    place(box, r.left, r.top - box.offsetHeight - 6);
  }, 400);
};
gallery.onpointerout = (e) => {
  if (e.target.matches(".caption strong")) clearHover();
  if (
    !e.relatedTarget?.closest?.(".asset-front") &&
    e.target.closest(".asset-front")
  )
    e.target.closest(".asset-front").querySelector("img").style.transform = "";
};
gallery.onpointermove = (e) => {
  const face = e.target.closest(".asset-front");
  if (!face || selection || dragged || e.pointerType !== "mouse" || reduced())
    return;
  const r = face.getBoundingClientRect();
  face.querySelector("img").style.transform =
    "perspective(420px) rotateX(" +
    (0.5 - (e.clientY - r.top) / r.height) * 6 +
    "deg) rotateY(" +
    ((e.clientX - r.left) / r.width - 0.5) * 8 +
    "deg)";
};
$("#select").onclick = () => {
  selection = !selection;
  chosen.clear();
  render();
};
gallery.addEventListener("pointerdown", (e) => {
  if (!selection || e.target !== gallery || e.button !== 0) return;
  const x = e.clientX,
    y = e.clientY,
    box = $(".marquee"),
    prev = e.shiftKey ? new Set(chosen) : new Set();
  gallery.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const left = Math.min(x, ev.clientX),
      top = Math.min(y, ev.clientY),
      right = Math.max(x, ev.clientX),
      bottom = Math.max(y, ev.clientY);
    Object.assign(box.style, {
      left: left + "px",
      top: top + "px",
      width: right - left + "px",
      height: bottom - top + "px",
    });
    box.hidden = false;
    chosen = new Set(prev);
    for (const n of gallery.querySelectorAll(".asset")) {
      const r = n.getBoundingClientRect();
      if (left < r.right && right > r.left && top < r.bottom && bottom > r.top)
        chosen.add(n.dataset.id);
    }
    paintSelection();
  };
  const end = () => {
    box.hidden = true;
    gallery.removeEventListener("pointermove", move);
    gallery.removeEventListener("lostpointercapture", end);
  };
  gallery.addEventListener("pointermove", move);
  gallery.addEventListener("lostpointercapture", end);
});
$("#group").onclick = () => {
  const ids = (selection ? [...chosen] : visible().map((a) => a.id)).filter(
    (id) => !groups.some((g) => g.includes(id)),
  );
  if (ids.length < 2) {
    toast("请选择至少两张未分组的素材");
    return;
  }
  const rects = ids
    .map((id) => cardNode(id)?.getBoundingClientRect())
    .filter(Boolean);
  groups.push(ids);
  chosen.clear();
  selection = false;
  render();
  const g = gallery.querySelector('[data-group="' + (groups.length - 1) + '"]');
  animateFrom(g, rects.at(-1));
  if (!reduced() && rects.length > 1) {
    const dest = g.getBoundingClientRect();
    ids.slice(0, 4).forEach((id, i) => {
      const r = rects[i];
      if (!r) return;
      const im = new Image();
      im.src = art(assetBy(id));
      Object.assign(im.style, {
        position: "fixed",
        left: r.left + "px",
        top: r.top + "px",
        width: r.width + "px",
        height: r.height + "px",
        objectFit: "contain",
        pointerEvents: "none",
        zIndex: "7",
      });
      document.body.append(im);
      im.animate(
        [
          { transform: "none", opacity: 0.85 },
          {
            transform:
              "translate(" +
              (dest.left - r.left) +
              "px," +
              (dest.top - r.top) +
              "px) scale(.35)",
            opacity: 0,
          },
        ],
        { duration: 340, easing: "ease-out" },
      ).finished.finally(() => im.remove());
    });
  }
  toast("已聚合 " + ids.length + " 张素材");
};
function arrange() {
  arranged = !arranged;
  document.body.classList.toggle("arranging", arranged);
  $("#arrange").setAttribute("aria-pressed", String(arranged));
  $("#arrange span").textContent = arranged ? "完成整理" : "整理工作区";
  $("#hint").innerHTML =
    icon("MousePointer2") +
    (arranged
      ? "拖动模块手柄交换位置，或点击手柄交换；拖动素材卡调整顺序"
      : "点击素材查看大图，右键打开操作菜单");
}
$("#arrange").onclick = arrange;
function swap() {
  document.body.classList.toggle("swapped");
  toast("已交换模块位置");
}
$$(".grip").forEach((b) => (b.onclick = swap));
document.addEventListener("dragstart", (e) => {
  const handle = e.target.closest(".grip"),
    node = e.target.closest(".asset");
  dragged = handle
    ? { module: handle.closest(".module").id }
    : node
      ? { id: node.dataset.id }
      : null;
  if (dragged) {
    clearHover();
    e.dataTransfer.setData("text/plain", dragged.module || dragged.id);
    e.dataTransfer.effectAllowed = "move";
  }
});
document.addEventListener("dragover", (e) => {
  if (
    (dragged?.module && e.target.closest(".module")) ||
    (dragged?.id && e.target.closest(".asset"))
  )
    e.preventDefault();
});
document.addEventListener("drop", (e) => {
  if (!dragged) return;
  e.preventDefault();
  const mod = e.target.closest(".module"),
    other = e.target.closest(".asset");
  if (dragged.module && mod && mod.id !== dragged.module) swap();
  if (dragged.id && other && other.dataset.id !== dragged.id) {
    const a = assetBy(dragged.id),
      idx = assets.indexOf(assetBy(other.dataset.id));
    assets.splice(assets.indexOf(a), 1);
    assets.splice(idx, 0, a);
    render();
  }
  dragged = null;
});
document.addEventListener("dragend", () => (dragged = null));
const divider = $("#divider");
function sizePanel(w) {
  const max = Math.min(450, Math.max(270, desk.clientWidth * 0.5));
  w = Math.max(270, Math.min(max, w));
  desk.style.setProperty("--panel", w + "px");
  divider.setAttribute("aria-valuenow", Math.round(w));
}
divider.onpointerdown = (e) => {
  divider.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const r = desk.getBoundingClientRect();
    sizePanel(
      document.body.classList.contains("swapped")
        ? ev.clientX - r.left
        : r.right - ev.clientX,
    );
  };
  divider.addEventListener("pointermove", move);
  divider.addEventListener(
    "lostpointercapture",
    () => divider.removeEventListener("pointermove", move),
    { once: true },
  );
};
divider.onkeydown = (e) => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  e.preventDefault();
  const sign = document.body.classList.contains("swapped") ? 1 : -1;
  sizePanel(
    $("#console").offsetWidth + (e.key === "ArrowRight" ? 1 : -1) * sign * 12,
  );
};
const primary = $("#generate");
primary.onpointermove = (e) => {
  if (reduced() || e.pointerType !== "mouse") return;
  const r = primary.getBoundingClientRect();
  primary.querySelector("b").style.transform =
    "translate(" +
    ((e.clientX - r.left) / r.width - 0.5) * 8 +
    "px," +
    ((e.clientY - r.top) / r.height - 0.5) * 6 +
    "px)";
};
primary.onpointerleave = () =>
  (primary.querySelector("b").style.transform = "");
function progress(p, text) {
  $("#percent").textContent = p + "%";
  $("#phase").textContent = text;
  $(".track i").style.transform = "scaleX(" + p / 100 + ")";
}
function generate() {
  if (timer) return;
  if (!$("#prompt").value.trim()) {
    toast("请填写提示词");
    $("#prompt").focus();
    return;
  }
  const source = assets.find(
    (a) => a.id === sampleImages[serial % sampleImages.length][0],
  );
  let p = 0;
  const prompt = $("#prompt").value.trim();
  primary.disabled = true;
  primary.querySelector("span").textContent = "正在生成";
  progress(0, "正在解析提示词");
  timer = setInterval(() => {
    p = Math.min(100, p + 5);
    progress(
      p,
      p < 25
        ? "正在解析提示词"
        : p < 80
          ? "正在生成预览"
          : p < 100
            ? "正在整理输出"
            : "预览已完成",
    );
    if (p < 100) return;
    clearInterval(timer);
    timer = null;
    primary.disabled = false;
    primary.querySelector("span").textContent = "再次生成";
    const a = {
      ...source,
      id: "preview-" + ++serial,
      name: "生成预览 " + serial,
      fav: false,
      prompt,
    };
    assets.unshift(a);
    $(".hero-art").src = art(a);
    $(".hero-art").dataset.id = a.id;
    $(".hero-art").alt = a.name;
    $(".poster-foot small").textContent = a.angle + "视图";
    render();
    toast("预览已加入项目素材");
  }, 150);
}
primary.onclick = generate;
$("#tools").onclick = () => {
  const t = $("#toolbar");
  t.hidden = !t.hidden;
  $("#tools").setAttribute("aria-expanded", String(!t.hidden));
};
function reset() {
  clearInterval(timer);
  timer = null;
  assets = initial();
  groups = [];
  serial = 0;
  primary.disabled = false;
  primary.querySelector("span").textContent = "生成预览";
  progress(0, "准备就绪");
  $("#prompt").value = $("#prompt").defaultValue;
  $(".hero-art").src = art(assets[0]);
  $(".hero-art").dataset.id = "silver";
  $(".hero-art").alt = assets[0].name;
  $(".poster-foot small").textContent = "正面视图";
  desk.style.removeProperty("--panel");
  document.body.classList.remove("swapped");
  if (arranged) arrange();
  switchView("studio");
  toast("已还原样稿");
}
$("#toolbar").onclick = (e) => {
  const action = e.target.closest("button")?.dataset.tool;
  if (action === "sort") {
    assets.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    render();
  }
  if (action === "compare")
    openViewer(assetBy("silver"), e.target.closest("button"), true);
  if (action === "reset") reset();
};
const commands = [
  [
    "生成预览",
    "Play",
    () => {
      switchView("studio");
      generate();
    },
  ],
  ["打开设置", "Settings", () => switchView("settings")],
  ["打开素材库", "Images", () => switchView("library")],
  [
    "图片对比",
    "Columns2",
    () => openViewer(assetBy("silver"), $("#open-hero"), true),
  ],
  [
    "整理工作区",
    "LayoutGrid",
    () => {
      switchView("studio");
      arrange();
    },
  ],
  ["交互指南", "CircleHelp", () => $("#guide").showModal()],
  ["还原样稿", "RotateCcw", reset],
];
function matches() {
  const term = $("#search").value.trim();
  $("#matches").innerHTML =
    commands
      .map(([name, i], idx) =>
        name.includes(term)
          ? '<button data-cmd="' + idx + '">' + icon(i) + name + "</button>"
          : "",
      )
      .join("") || '<p class="empty">没有匹配的命令</p>';
}
function palette() {
  if ($("dialog[open]")) return;
  hideMenu();
  $("#search").value = "";
  matches();
  $("#palette").showModal();
  $("#search").focus();
}
$("#commands").onclick = palette;
$("#search").oninput = matches;
$("#matches").onclick = (e) => {
  const b = e.target.closest("[data-cmd]");
  if (b) {
    $("#palette").close();
    commands[b.dataset.cmd][2]();
  }
};
$("#palette").onkeydown = (e) => {
  const bs = $$("#matches button");
  if (!bs.length) return;
  const i = bs.indexOf(document.activeElement);
  if (["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus();
  } else if (e.key === "Enter" && document.activeElement === $("#search")) {
    e.preventDefault();
    bs[0].click();
  }
};
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    palette();
  }
  if (e.key === "Escape") {
    hideMenu();
    clearHover();
  }
});
function viewFromUrl() {
  const name = location.hash.slice(1);
  return ["library", "favorites", "settings"].includes(name) ? name : "studio";
}
window.addEventListener("popstate", () => switchView(viewFromUrl(), false));
initPreferences();
switchView(viewFromUrl(), false);
