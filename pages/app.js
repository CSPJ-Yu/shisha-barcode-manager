// OakBar フレーバー在庫 画面側 (Cloudflare Workers の /api と通信)
(function(){
  const $ = id => document.getElementById(id);
  const items = new Map();
  let hitId = null, nicF = "1", busy = false, sheet = null, loaded = false;

  function toast(t){ const e=$("toast"); e.textContent=t; e.hidden=false; clearTimeout(toast._t); toast._t=setTimeout(()=>e.hidden=true,2200); }
  function setStatus(t,bad){ const s=$("status"); s.textContent=t; s.classList.toggle("bad",!!bad); }
  function scanMsg(t,bad){ const s=$("scanMsg"); s.textContent=t||""; s.classList.toggle("bad",!!bad); }
  function el(tag,cls,text){ const e=document.createElement(tag); if(cls)e.className=cls; if(text!=null)e.textContent=text; return e; }
  function bySheet(a,b){ return ((a.order??9999)-(b.order??9999)) || String(a.brand||"").localeCompare(String(b.brand||""),"ja") || String(a.name||"").localeCompare(String(b.name||""),"ja"); }
  function typeOf(it){ return it.category==="supply" ? "sup" : it.kind==="dark" ? "dark" : it.kind==="non" ? "0" : "1"; }
  function typeLabel(it){ return ({sup:"備品", dark:"ダークリーフ", "0":"ノンニコ", "1":""})[typeOf(it)]; }
  const LOW_MAX = 4;
  const level = it => { const n=Number(it.stock)||0; return n<=0?"zero":n<=LOW_MAX?"low":"ok"; };
  const normJan = s => String(s||"").replace(/[^0-9]/g,"");
  function fmtTime(ms){ const d=new Date(ms); const p=n=>String(n).padStart(2,"0"); return (d.getMonth()+1)+"/"+d.getDate()+" "+p(d.getHours())+":"+p(d.getMinutes()); }
  const allItems = () => [...items.values()].sort(bySheet);

  /* ---------- API ---------- */
  async function api(path, body){
    const res = await fetch("/api/"+path, body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {cache:"no-store"});
    const out = await res.json().catch(()=>null);
    if(!out || !out.ok) throw new Error(out && out.error || "通信に失敗しました");
    return out.data;
  }
  function putItem(it){ items.set(it.id, it); renderList(); }
  async function loadAll(){
    try{
      const [list, logs] = await Promise.all([api("items"), api("logs?limit=50")]);
      items.clear(); list.forEach(it=>items.set(it.id,it));
      loaded = true; setStatus("同期済み " + fmtTime(Date.now()).split(" ")[1]);
      renderList(); renderLogs(logs);
    }catch(e){
      setStatus(loaded ? "最新の状態を取得できません。通信を確認してください" : "在庫データを読み込めませんでした", true);
      if(!loaded){ const tb=$("list"); tb.textContent=""; emptyRow(tb,"在庫データを読み込めませんでした。通信を確認して再読み込みしてください。"); }
    }
  }
  async function loadLogs(){ try{ renderLogs(await api("logs?limit=50")); }catch(e){} }

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tabs button").forEach(b=>b.addEventListener("click",()=>{
    document.querySelectorAll(".tabs button").forEach(x=>x.setAttribute("aria-selected", String(x===b)));
    ["list","log","order","import"].forEach(k=>$("p-"+k).hidden = (k!==b.dataset.tab));
  }));
  document.querySelectorAll(".nicf").forEach(b=>b.addEventListener("click",()=>{ nicF=b.dataset.nic; document.querySelectorAll(".nicf").forEach(x=>x.setAttribute("aria-pressed", String(x===b))); renderList(); }));
  $("q").addEventListener("input", renderList);

  /* ---------- rows ---------- */
  function rowFor(it){
    const tr = el("tr"); if(it.id===hitId) tr.className="hit";
    const td1 = el("td"); const nm = el("button","nm"); nm.type="button";
    const sub = [typeLabel(it), it.brand||"", it.jan?"":"バーコード未登録"].filter(Boolean).join(" · ");
    if(sub) nm.append(el("span","b",sub));
    nm.append(el("span","n",it.name||"(名前なし)"));
    nm.addEventListener("click",()=>openEdit(it.id));
    td1.append(nm);
    const lv = level(it);
    const td2 = el("td","num"+(lv==="ok"?"":" "+lv), String(Number(it.stock)||0));
    const td3 = el("td","act");
    const bo = el("button","btn","使用"); bo.type="button"; bo.addEventListener("click",()=>openQty(it.id,"out"));
    const bi = el("button","btn","入荷"); bi.type="button"; bi.addEventListener("click",()=>openQty(it.id,"in"));
    td3.append(bo,bi);
    tr.append(td1,td2,td3); return tr;
  }
  function emptyRow(tb, text, cols){ const tr=el("tr"); const td=el("td","empty",text); td.colSpan=cols||3; tr.append(td); tb.append(tr); }
  function renderList(){
    const all = allItems();
    const q = $("q").value.trim().toLowerCase();
    const z = all.filter(x=>level(x)==="zero").length, l = all.filter(x=>level(x)==="low").length;
    $("summary").textContent = all.length+" 品目 / 在庫切れ "+z+" / 残りわずか "+l;
    const rows = all.filter(it => (nicF==="all" || typeOf(it)===nicF) && (!q || (String(it.brand||"")+" "+String(it.name||"")+" "+String(it.jan||"")).toLowerCase().includes(q)));
    const tb = $("list"); tb.textContent="";
    if(!all.length) emptyRow(tb, loaded ? "まだ商品がありません。" : "読み込んでいます。");
    else if(!rows.length) emptyRow(tb,"該当する商品はありません。");
    else rows.forEach(it=>tb.append(rowFor(it)));
    const need = all.filter(x=>level(x)!=="ok").sort((a,b)=>(level(a)==="zero"?0:1)-(level(b)==="zero"?0:1) || bySheet(a,b));
    $("orderSummary").textContent = "発注が必要 "+need.length+" 品目(在庫切れ "+z+" / 残りわずか "+l+")";
    const ob = $("orderList"); ob.textContent="";
    if(!need.length) emptyRow(ob,"発注が必要なものはありません。"); else need.forEach(it=>ob.append(rowFor(it)));
    const hb = $("hitBody"); hb.textContent="";
    const hit = hitId && items.get(hitId);
    $("hitTbl").hidden = !hit;
    if(hit) hb.append(rowFor(hit));
  }

  /* ---------- sheets ---------- */
  function showSheet(id){ $("scrim").hidden=false; $(id).hidden=false; }
  function closeSheets(){ $("scrim").hidden=true; $("qtySheet").hidden=true; $("editSheet").hidden=true; sheet=null; }
  $("scrim").addEventListener("click", closeSheets);
  $("qCancel").addEventListener("click", closeSheets);
  $("eCancel").addEventListener("click", closeSheets);
  document.addEventListener("keydown", e=>{ if(e.key==="Escape") closeSheets(); });

  function openQty(id, kind){
    const it = items.get(id); if(!it) return;
    sheet = {id, kind};
    $("qTitle").textContent = (kind==="out"?"使用":"入荷") + ":" + (it.name||"");
    $("qSub").textContent = [it.brand||"", "今の在庫 "+(Number(it.stock)||0)+" 個"].filter(Boolean).join(" · ") + " / 個数を入力してください";
    $("qOk").textContent = kind==="out" ? "使用を確定" : "入荷を確定";
    const inp = $("qInput"); inp.value = "1";
    showSheet("qtySheet"); inp.focus(); inp.select();
  }
  $("qtySheet").addEventListener("submit", async e=>{
    e.preventDefault(); if(!sheet || busy) return;
    const it = items.get(sheet.id); if(!it) return closeSheets();
    const n = parseInt($("qInput").value,10);
    if(!(n>0)){ toast("1以上の個数を入力してください"); return; }
    if(sheet.kind==="out" && n>(Number(it.stock)||0)){ toast("在庫が足りません(今 "+(Number(it.stock)||0)+" 個)"); return; }
    const {id, kind} = sheet; closeSheets(); busy = true;
    try{
      const upd = await api("items/"+encodeURIComponent(id)+"/move", {kind, qty:n});
      putItem(upd); loadLogs();
      toast((upd.name||"")+" "+n+"個 "+(kind==="out"?"使用":"入荷")+" → 残り "+upd.stock);
    }catch(err){ toast(err.message); loadAll(); }
    finally{ busy=false; }
  });

  function openEdit(id){
    const it = items.get(id); if(!it) return;
    sheet = {id, kind:"adjust"};
    $("eTitle").textContent = it.name||"";
    $("eSub").textContent = [typeLabel(it), it.brand||"", it.jan?"JAN "+it.jan:"バーコード未登録"].filter(Boolean).join(" · ");
    $("eStock").value = Number(it.stock)||0; $("eType").value = typeOf(it);
    showSheet("editSheet");
  }
  $("editSheet").addEventListener("submit", async e=>{
    e.preventDefault(); if(!sheet || busy) return;
    const it = items.get(sheet.id); if(!it) return closeSheets();
    const s = Math.max(0, parseInt($("eStock").value,10)||0);
    const body = {};
    if(s !== (Number(it.stock)||0)) body.stock = s;
    if($("eType").value !== typeOf(it)) body.type = $("eType").value;
    const id = sheet.id; closeSheets();
    if(!Object.keys(body).length) return;
    busy = true;
    try{ putItem(await api("items/"+encodeURIComponent(id)+"/edit", body)); loadLogs(); toast("修正しました"); }
    catch(err){ toast(err.message); }
    finally{ busy=false; }
  });

  /* ---------- scan lookup / link / register ---------- */
  const findByJan = jan => allItems().find(d=>normJan(d.jan)===jan);
  function lookup(raw){
    const jan = normJan(raw);
    if(!jan){ scanMsg("JANコードは数字で入力してください", true); return; }
    const hit = findByJan(jan);
    if(hit){ scanMsg("読み取り: "+jan); hitId = hit.id; $("register").hidden=true; renderList(); return; }
    hitId = null; renderList();
    scanMsg("JAN "+jan+" は未登録です。");
    $("rJan").textContent = "JAN "+jan; $("register").dataset.jan = jan;
    $("rBrand").value=""; $("rName").value=""; $("rStock").value="0"; $("lkQ").value="";
    renderLink(); $("register").hidden=false;
  }
  function renderLink(){
    const q = $("lkQ").value.trim().toLowerCase();
    const tb = $("lkList"); tb.textContent="";
    const cand = allItems().filter(d=>!d.jan && (!q || (String(d.brand||"")+" "+String(d.name||"")).toLowerCase().includes(q)));
    if(!cand.length){ emptyRow(tb, q?"見つかりません。":"バーコード未登録の商品はありません。",2); return; }
    cand.slice(0,8).forEach(d=>{
      const tr=el("tr"); const td=el("td"); const nm=el("button","nm"); nm.type="button";
      nm.append(el("span","b",[typeLabel(d), d.brand||""].filter(Boolean).join(" · ")), el("span","n",d.name||""));
      td.append(nm);
      const td2=el("td","act"); const b=el("button","btn","これにする"); b.type="button";
      const link = async ()=>{
        const jan=$("register").dataset.jan; if(!jan || busy) return;
        busy = true;
        try{ putItem(await api("items/"+encodeURIComponent(d.id)+"/edit", {jan})); $("register").hidden=true; hitId=d.id; scanMsg("JAN "+jan+" を紐付けました"); renderList(); }
        catch(e){ toast(e.message); }
        finally{ busy=false; }
      };
      b.addEventListener("click",link); nm.addEventListener("click",link);
      td2.append(b); tr.append(td,td2); tb.append(tr);
    });
    if(cand.length>8) emptyRow(tb,"ほか "+(cand.length-8)+" 件。名前で絞り込んでください。",2);
  }
  $("lkQ").addEventListener("input", renderLink);
  $("janForm").addEventListener("submit", e=>{ e.preventDefault(); lookup($("janInput").value); $("janInput").value=""; });
  $("rClose").addEventListener("click",()=>{ $("register").hidden=true; });
  async function register(jan, brand, name, stock, type){
    const it = await api("items", {jan, brand, name, stock, type});
    putItem(it); return it;
  }
  $("regForm").addEventListener("submit", async e=>{
    e.preventDefault(); if(busy) return; busy = true;
    try{
      const it = await register($("register").dataset.jan, $("rBrand").value.trim(), $("rName").value.trim(), parseInt($("rStock").value,10)||0, $("rType").value);
      $("register").hidden=true; hitId=it.id; toast("登録しました"); renderList();
    }catch(err){ toast(err.message); }
    finally{ busy=false; }
  });

  /* ---------- barcode from photo ---------- */
  function decodeCanvas(canvas){
    if(!window.ZXing) throw new Error("nolib");
    const hints=new Map(), F=ZXing.BarcodeFormat;
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS,[F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E,F.CODE_128,F.ITF]);
    hints.set(ZXing.DecodeHintType.TRY_HARDER,true);
    const reader=new ZXing.MultiFormatReader(); reader.setHints(hints);
    const src=new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    try{ return reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src)),hints).getText(); }catch(e){}
    try{ return reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src.rotateCounterClockwise())),hints).getText(); }catch(e){}
    return null;
  }
  function drawScaled(img,max){ const w=img.naturalWidth||img.width, h=img.naturalHeight||img.height; const s=Math.min(1,max/Math.max(w,h)); const c=document.createElement("canvas"); c.width=Math.round(w*s); c.height=Math.round(h*s); c.getContext("2d").drawImage(img,0,0,c.width,c.height); return c; }
  async function decodeFile(file){
    const url=URL.createObjectURL(file);
    try{
      const img=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
      if("BarcodeDetector" in window){ try{ const r=await new BarcodeDetector().detect(img); if(r&&r[0]) return r[0].rawValue; }catch(e){} }
      for(const max of [1400,900,2000]){ const t=decodeCanvas(drawScaled(img,max)); if(t) return t; }
      return null;
    }finally{ URL.revokeObjectURL(url); }
  }
  $("cam").addEventListener("change", async e=>{
    const f=e.target.files&&e.target.files[0]; e.target.value=""; if(!f) return;
    scanMsg("読み取り中…");
    try{ const t=await decodeFile(f); if(t) lookup(t); else scanMsg("読み取れませんでした。バーコードを大きく写してもう一度撮影してください。",true); }
    catch(err){ scanMsg(err&&err.message==="nolib"?"読み取り機能を読み込めませんでした。JANを入力して検索してください。":"画像を読み込めませんでした。",true); }
  });

  /* ---------- 新規登録 tab ---------- */
  function iMsg(t,bad){ $("iMsg").textContent=t||""; $("iMsg").classList.toggle("bad",!!bad); }
  function startReg(raw){
    const jan = normJan(raw);
    if(!jan){ iMsg("JANコードは数字で入力してください", true); return; }
    const hit = findByJan(jan);
    if(hit){ $("iForm").hidden = true; iMsg("JAN "+jan+" は登録済みです("+[hit.brand||"", hit.name||""].filter(Boolean).join(" ")+" / 在庫 "+(Number(hit.stock)||0)+")。"); return; }
    iMsg("読み取り: "+jan);
    $("iJan").textContent = jan; $("iForm").dataset.jan = jan;
    $("iBrand").value=""; $("iName").value=""; $("iStock").value="0";
    $("iForm").hidden = false; $("iBrand").focus();
  }
  $("camReg").addEventListener("change", async e=>{
    const f=e.target.files&&e.target.files[0]; e.target.value=""; if(!f) return;
    iMsg("読み取り中…");
    try{ const t=await decodeFile(f); if(t) startReg(t); else iMsg("読み取れませんでした。大きく写してもう一度撮影するか、JANを入力してください。",true); }
    catch(err){ iMsg("読み取れませんでした。JANを入力してください。",true); }
  });
  $("janRegForm").addEventListener("submit", e=>{ e.preventDefault(); startReg($("janReg").value); $("janReg").value=""; });
  $("iCancel").addEventListener("click",()=>{ $("iForm").hidden=true; iMsg(""); });
  $("iForm").addEventListener("submit", async e=>{
    e.preventDefault(); if(busy) return; busy = true;
    try{
      const it = await register($("iForm").dataset.jan, $("iBrand").value.trim(), $("iName").value.trim(), parseInt($("iStock").value,10)||0, $("iType").value);
      $("iForm").hidden=true; iMsg(it.name+" を登録しました。続けて次のバーコードを撮影できます。"); toast("登録しました");
    }catch(err){ toast(err.message); }
    finally{ busy=false; }
  });

  /* ---------- logs ---------- */
  function renderLogs(logs){
    const tb=$("logs"); tb.textContent="";
    if(!logs.length){ emptyRow(tb,"まだ履歴はありません。"); return; }
    logs.forEach(x=>{
      const delta=Number(x.delta)||0;
      const kind = x.kind==="in"?"入荷":x.kind==="out"?"使用":"修正";
      const tr=el("tr");
      tr.append(el("td","d",(delta>0?"+":"")+delta), el("td",null,(x.brand?x.brand+" ":"")+(x.name||"")+" "+kind+" → "+(Number(x.stockAfter)||0)+"個"), el("td","tm",fmtTime(Number(x.at)||0)));
      tb.append(tr);
    });
  }

  /* ---------- start: load now, refresh every 20s and when the app comes back ---------- */
  loadAll();
  setInterval(()=>{ if(document.visibilityState==="visible" && !busy && !sheet) loadAll(); }, 20000);
  document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible") loadAll(); });
})();
