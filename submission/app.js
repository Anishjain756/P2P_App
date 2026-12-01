import { joinRoom } from "https://esm.run/trystero@0.26.0";

const APP_ID = "com.campusconnect.student-network";
const DB_NAME = "campusconnect_local";
const DB_VERSION = 1;
const MAX_POSTS = 500;
const $ = (id) => document.getElementById(id);
const state = { name: localStorage.getItem("cc_name") || "Student", room: null, roomName: "", peers: new Map(), posts: [], filter: "all", view: "feed", seen: new Set(), lamport: 0 };
const labels = { notes:"Study notes", books:"Book exchange", lost:"Lost & found", doubts:"Academic doubt", other:"Other" };
let db;
let toastTimer;

function notify(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function escapeHTML(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function openDB() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const store = database.createObjectStore("posts", { keyPath:"id" });
      store.createIndex("room", "room", { unique:false });
      database.createObjectStore("meta", { keyPath:"key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function savePost(post) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("posts","readwrite");
    tx.objectStore("posts").put(post);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
function loadRoomPosts(room) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("posts","readonly");
    const request = tx.objectStore("posts").index("room").getAll(room);
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
function clearLocalPosts() {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("posts","readwrite"); tx.objectStore("posts").clear();
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
function makeId() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function renderProfile() {
  $("side-name").textContent = state.name; $("side-avatar").textContent = state.name[0].toUpperCase();
  $("profile-button").textContent = state.name[0].toUpperCase();
  $("welcome-title").innerHTML = `Welcome back, ${escapeHTML(state.name)} <span>✦</span>`;
  $("display-name").value = state.name;
}
function relativeTime(ms) {
  const mins = Math.max(0, Math.floor((Date.now()-ms)/60000));
  if (mins < 1) return "Just now"; if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins/60)}h ago`; return `${Math.floor(mins/1440)}d ago`;
}
function renderFeed() {
  const list = $("feed-list");
  let posts = state.posts.filter(p => state.filter === "all" || p.category === state.filter);
  posts.sort((a,b) => $("sort-select").value === "new" ? (b.clock-a.clock || b.id.localeCompare(a.id)) : (a.clock-b.clock || a.id.localeCompare(b.id)));
  $("feed-heading").textContent = state.view === "feed" ? "Community feed" : labels[state.view] || "Community feed";
  $("feed-description").textContent = state.roomName ? `Shared with peers in ${state.roomName}` : "Your saved posts on this device.";
  if (!posts.length) {
    list.innerHTML = `<div class="empty-state"><div class="empty-illustration">✦</div><h3>${state.roomName ? "Nothing here yet" : "Your campus feed starts here"}</h3><p>${state.roomName ? "Be the first to share something useful with your room." : "Create a post or join a room to exchange posts directly with peers."}</p><button class="primary-button" id="empty-create">Create the first post</button></div>`;
    $("empty-create").addEventListener("click", openPost); return;
  }
  list.innerHTML = posts.map(p => `<article class="post-card">
    <div class="post-meta"><div class="post-avatar">${escapeHTML((p.author||"?")[0].toUpperCase())}</div><div><div class="post-author">${escapeHTML(p.author || "Student")}</div><div class="post-time">${relativeTime(p.createdAt)} · ${escapeHTML(p.room || "Local")}</div></div><span class="post-category ${escapeHTML(p.category)}">${escapeHTML(labels[p.category] || "Other")}</span></div>
    <h3>${escapeHTML(p.title)}</h3><div class="post-body">${escapeHTML(p.body)}</div>
    ${p.contact ? `<div class="post-contact">↳ ${escapeHTML(p.contact)}</div>` : ""}
    <div class="post-footer"><span class="peer-tag"><span class="live-dot"></span> ${p.origin === "peer" ? "Received from a peer" : "Saved on this device"}</span><span>${p.clock ? `Sync #${p.clock}` : ""}</span></div>
  </article>`).join("");
}
function updatePeers() {
  $("peer-count").textContent = state.peers.size;
  $("peer-list").innerHTML = state.peers.size ? [...state.peers.values()].map(p => `<div class="peer-row"><div class="post-avatar">${escapeHTML(p.name[0].toUpperCase())}</div><strong>${escapeHTML(p.name)}</strong><small>Connected</small></div>`).join("") : `<div class="peer-empty">No peers connected yet</div>`;
  $("network-status").textContent = state.room ? `${state.peers.size} peer(s) connected` : "Not connected";
}
async function addPost(post, broadcast=true) {
  if (state.seen.has(post.id)) return;
  state.seen.add(post.id); state.lamport = Math.max(state.lamport, post.clock || 0) + 1;
  await savePost(post);
  state.posts.push(post); state.posts = state.posts.slice(-MAX_POSTS);
  renderFeed();
  if (broadcast && state.room) sendPost(post);
}
let sendPostAction, receivePostAction, sendHelloAction, receiveHelloAction, sendSyncAction, receiveSyncAction;
function sendPost(post) { try { sendPostAction?.send(post); } catch(e) { console.warn("Peer send failed",e); } }
async function joinCampusRoom(roomName) {
  const clean = roomName.trim().toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").slice(0,48);
  if (clean.length < 5) { notify("Use a room code with at least 5 characters."); return; }
  if (state.room) { await state.room.leave(); state.room = null; state.peers.clear(); }
  state.roomName = clean;
  const room = joinRoom({ appId: APP_ID, password: clean }, clean);
  state.room = room;
  sendPostAction = room.makeAction("campus-post-v1");
  receivePostAction = sendPostAction;
  sendHelloAction = room.makeAction("campus-hello-v1");
  receiveHelloAction = sendHelloAction;
  sendSyncAction = room.makeAction("campus-sync-v1");
  receiveSyncAction = sendSyncAction;
  receivePostAction.onMessage = async (post) => {
    if (!validPost(post) || post.room !== state.roomName) return;
    post.origin = "peer"; await addPost(post, false);
  };
  receiveHelloAction.onMessage = (profile, context) => {
    if (!profile || typeof profile.name !== "string") return;
    const peerId = context?.peerId;
    if (!peerId) return;
    state.peers.set(peerId, { name: profile.name.slice(0,32) }); updatePeers();
    sendHelloAction.send({ name: state.name }, { target: peerId });
    sendSyncAction.send({ posts: state.posts.slice(-100) }, { target: peerId });
  };
  receiveSyncAction.onMessage = async (payload) => {
    if (!payload || !Array.isArray(payload.posts)) return;
    for (const post of payload.posts.slice(0,100)) if (validPost(post) && post.room === state.roomName) await addPost({ ...post, origin:"peer" }, false);
  };
  room.onPeerJoin = peerId => { state.peers.set(peerId,{name:"Connecting…"}); updatePeers(); sendHelloAction.send({name:state.name},{target:peerId}); };
  room.onPeerLeave = peerId => { state.peers.delete(peerId); updatePeers(); };
  await new Promise(resolve => setTimeout(resolve, 250));
  state.posts = await loadRoomPosts(clean); state.posts.forEach(p => state.seen.add(p.id)); renderFeed();
  $("room-heading").textContent = `Connected to ${clean}`;
  $("room-subtitle").textContent = "Share posts with classmates. New posts sync directly between devices.";
  $("copy-invite").disabled = false; $("room-input").value = clean;
  const url = new URL(location.href); url.searchParams.set("room",clean); history.replaceState({}, "", url);
  updatePeers(); notify(`Joined room: ${clean}`);
}
function validPost(p) {
  return p && typeof p.id==="string" && p.id.length<100 && typeof p.title==="string" && p.title.length<=90 &&
    typeof p.body==="string" && p.body.length<=1200 && Object.hasOwn(labels,p.category) &&
    typeof p.room==="string" && p.room.length<=48 && typeof p.author==="string" && p.author.length<=32 &&
    Number.isFinite(p.createdAt) && Number.isFinite(p.clock);
}
function openPost() { if (!state.room) { notify("Join a room first to publish to classmates."); return; } $("post-dialog").showModal(); }
function setupEvents() {
  $("new-post-top").addEventListener("click",openPost);
  $("join-room").addEventListener("click",() => joinCampusRoom($("room-input").value));
  $("room-input").addEventListener("keydown",e => { if(e.key==="Enter") joinCampusRoom($("room-input").value); });
  $("copy-invite").addEventListener("click",async()=>{ try { await navigator.clipboard.writeText(location.href); notify("Room invite link copied."); } catch { notify("Copy unavailable. Copy the page URL from your browser."); } });
  $("settings-open").addEventListener("click",()=>$("profile-dialog").showModal());
  $("profile-button").addEventListener("click",()=>$("profile-dialog").showModal());
  $("profile-form").addEventListener("submit",e=>{e.preventDefault();state.name=$("display-name").value.trim().slice(0,32)||"Student";localStorage.setItem("cc_name",state.name);renderProfile();$("profile-dialog").close();if(state.room)sendHelloAction.send({name:state.name});notify("Profile updated.");});
  $("post-form").addEventListener("submit",async e=>{
    e.preventDefault(); if(!state.room){notify("Join a room first.");return;}
    const post={id:makeId(),room:state.roomName,author:state.name,category:$("post-category").value,title:$("post-title").value.trim(),body:$("post-body").value.trim(),contact:$("post-contact").value.trim(),createdAt:Date.now(),clock:++state.lamport,origin:"local"};
    if(!post.title||!post.body)return;
    await addPost(post,true); $("post-form").reset(); $("post-dialog").close(); notify("Post published and saved locally.");
  });
  document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
  $("sort-select").addEventListener("change",renderFeed);
  $("category-tabs").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;state.filter=b.dataset.filter;document.querySelectorAll(".chip").forEach(x=>x.classList.toggle("selected",x===b));renderFeed();});
  document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x===b));const v=b.dataset.view;state.view=v;state.filter=({books:"books",lost:"lost",doubts:"doubts"})[v]||"all";document.querySelectorAll(".chip").forEach(x=>x.classList.toggle("selected",x.dataset.filter===state.filter));$("page-title").textContent=b.textContent.trim();renderFeed();}));
}
async function init() {
  try { db = await openDB(); await navigator.storage?.persist?.(); }
  catch(e) { console.error(e); notify("Local database unavailable. Try a modern browser with site storage enabled."); }
  renderProfile(); setupEvents(); updatePeers();
  const params = new URLSearchParams(location.search); const invite = params.get("room");
  if(invite) { $("room-input").value=invite; joinCampusRoom(invite); }
}
init();
