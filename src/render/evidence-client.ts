// Runs inside CLIENT_SCRIPT. Attachments are rendered only for a selected run.
export const EVIDENCE_CLIENT = `
  const evidenceRows = [];
  function stopEvidence() {
    for (const video of document.querySelectorAll("#panel-evidence video")) video.pause();
  }
  function evidenceFeedback() {
    const result=[];
    for (const {node, saved, run, criterion} of evidenceRows) {
      if (!saved || !(saved.note || saved.mark === "needs-fix")) continue;
      const paths=Array.from(node.querySelectorAll("[data-jump-path]"), link=>link.textContent).join(", ");
      const prefix="- [" + criterion + " / " + run.scenario.id + " / " + run.id + "] " + paths + " ";
      if (saved.mark === "needs-fix") result.push(prefix+"修正依頼 · "+run.scenario.title);
      if (saved.note) result.push(prefix+"追加検証 · "+saved.note);
    }
    return result;
  }

  function evidenceButton(label,action,css="btn btn-sm") {
    const button=el("button",css,label);
    button.type="button";
    button.addEventListener("click",action);
    return button;
  }
  function csvPreview(host,analysis,selection) {
    const rows=analysis.cells;
    const table=el("table","ac-data");
    const wrap=el("div","ac-scroll");
    wrap.appendChild(table);
    const row=(cells,tag)=>{
      const tr=el("tr");
      for (const cell of cells) tr.appendChild(el(tag,"",cell));
      return tr;
    };
    if (analysis.columns) {
      const head=el("thead");
      head.appendChild(row(analysis.columns,"th"));
      table.appendChild(head);
    }
    const body=el("tbody");
    table.appendChild(body);
    const pager=el("div","ac-toolbar ac-ends");
    const count=el("span");
    count.setAttribute("aria-live","polite");
    const prev=evidenceButton("← 前へ",()=>page(selection.page-1));
    const next=evidenceButton("次へ →",()=>page(selection.page+1));
    pager.append(prev,count,next);
    function page(position) {
      const n=Math.max(0,Math.min(Number.isInteger(position)?position:0,Math.ceil(rows.length/5)-1));
      selection.page=n;
      const start=n*5;
      body.replaceChildren(...rows.slice(start,start+5).map(r=>row(r,"td")));
      count.textContent=(rows.length?start+1:0)+"–"+Math.min(start+5,rows.length)+" / "+analysis.rows.toLocaleString("ja-JP")+" 件";
      prev.disabled=n===0;
      next.disabled=start+5>=rows.length;
      saveState(state);
    }
    host.append(wrap,pager);
    page(selection.page);
  }

  function showProof(entry) {
    const {node,run,key}=entry;
    const host=node.querySelector(".ac-proof");
    if (!host || host.children.length) return;
    const selection=state.evidence[key] ||= {};
    const nav=el("nav");
    nav.setAttribute("aria-label","証拠の種類");
    const content=el("article");
    host.append(nav,content);
    const kinds={csv:"CSV",json:"JSON",image:"画面",video:"操作動画",log:"ログ",tap:"テスト",script:"スクリプト"};
    const phases={"before-action":"操作前","after-action":"操作後","during":"操作中","before-change":"変更前","after-change":"変更後"};
    const options=[];
    for(const a of run.artifacts) {
      const req=run.scenario.required.find(r=>r.id===a.id);
      if (req.criteria && !req.criteria.includes(entry.criterion)) continue;
      const repeated=run.scenario.required.filter(r=>r.kind===req.kind).length>1;
      const title=kinds[req.kind]+(repeated?" · "+req.label:"");
      options.push({id:a.id,title,render:()=>{
        const info=el("div","ac-toolbar ac-ends");
        const phase=req.phase?" · "+phases[req.phase]:"";
        const revision=req.revision?" · "+req.revision:"";
        const issue=bundle.verification.attachmentIssues.find(i=>i.runId===run.id&&i.artifact===a.id);
        const analysis=a.analysis;
        const total=analysis.rows===undefined?"":" · "+analysis.rows.toLocaleString("ja-JP")+"件";
        info.appendChild(el("span","",req.label+phase+revision+(req.header?" · ヘッダー除外":"")+total));
        content.appendChild(info);
        if (issue) {
          content.appendChild(el("p","ev-warn",issue.status==="missing"?"添付ファイルがありません。":"添付のハッシュが一致しません。"));
          return;
        }
        const mime={png:"image/png",jpg:"image/jpeg",webp:"image/webp",webm:"video/webm",mp4:"video/mp4",csv:"text/plain",json:"text/plain",txt:"text/plain"}[a.extension];
        if (!mime || !/^[0-9a-f-]+$/.test(run.id) || !/^[0-9a-f]{64}$/.test(a.sha256)) return;
        const url=a.data===undefined?"intent-diff-assets/"+run.id+"/"+a.sha256+"."+a.extension:"data:"+mime+";base64,"+a.data;
        const original=el("a","ac-link","原文を保存");
        original.href=url;
        original.download=a.id+"."+a.extension;
        original.textContent=req.kind==="video"||req.kind==="image"?"保存":"原文を保存";
        info.appendChild(original);
        if (a.data===undefined) content.appendChild(el("div","doc-hint","外部添付 · CLI処理時に照合済み。閲覧時の内容は未照合です。"));
        if (analysis.tests) {
          const t=analysis.tests;
          content.appendChild(el("p","","テスト "+t.tests+" 件 · 成功 "+t.pass+" · 失敗 "+t.fail+" · スキップ "+t.skipped+" · 中断 "+t.cancelled+" · TODO "+t.todo));
        }
        if (analysis.cells) csvPreview(content,analysis,selection);
        if (analysis.text!==undefined) content.appendChild(el("pre","",analysis.text));
        if (analysis.truncated) content.appendChild(el("div","doc-hint","一部のみ表示 · 原文で全体を確認できます。"));
        if (req.kind==="image"||req.kind==="video") {
          const media=el(req.kind==="image"?"img":"video");
          media.addEventListener("error",()=>{
            content.appendChild(el("div","ev-warn","読み込めません。添付の有無と再生形式を確認してください。"));
          });
          if (req.kind==="video") {
            media.controls=true;
            media.preload="metadata";
            media.setAttribute("playsinline","");
            media.setAttribute("aria-label",req.label);
            content.appendChild(media);
          } else {
            media.alt=req.label;
            const btn=evidenceButton("",()=>{
              const zoom=document.getElementById("ev-zoom");
              const img=zoom.querySelector("img");
              img.alt=req.label;
              img.src=url;
              zoom.showModal();
            },"ac-shot");
            btn.setAttribute("aria-label",req.label+" を拡大");
            btn.appendChild(media);
            content.appendChild(btn);
          }
          media.src=url;
        }
      }});
    }
    const cmd=run.execution;
    if (cmd.kind==="command"&&(cmd.stdout||cmd.stderr)) options.push({id:"$command",title:"実行ログ",render:()=>{
      for(const channel of ["stdout","stderr"]) if(cmd[channel]) content.append(el("strong","",channel),el("pre","",cmd[channel]));
    }});
    function activate(option) {
      stopEvidence();
      if (selection.artifact!==option.id) selection.page=0;
      selection.artifact=option.id;
      for (const item of options) item.button.setAttribute("aria-pressed",String(item===option));
      content.replaceChildren();
      option.render();
      saveState(state);
    }
    for (const item of options) {
      item.button=evidenceButton(item.title,()=>activate(item),"btn btn-sm btn-subtle");
      nav.appendChild(item.button);
    }
    const relevant = run.artifacts.find(a=>a.analysis.results?.some(r=>run.scenario.checks[r.index]?.criterion===entry.criterion));
    const visual = run.scenario.required.find(r=>r.kind==="image"&&r.phase==="during");
    const preferred = relevant?.id ?? visual?.id;
    if (options.length) activate(options.find(o=>o.id===selection.artifact)||options.find(o=>o.id===preferred)||options[0]);
    else host.hidden=true;
  }
  function setupEvidence() {
    const byId=new Map(bundle.verification.runs.map(r=>[r.id,r]));
    const cases=Array.from(document.querySelectorAll(".ac-case"));
    const nav=document.getElementById("ev-nav");
    const zoom=document.getElementById("ev-zoom");
    zoom.querySelector("button").addEventListener("click",()=>zoom.close());
    function setupRow(node,criterion) {
      const run=byId.get(node.getAttribute("data-run"));
      const key=criterion+"/"+run.runHash;
      // A change in attachment availability also invalidates a previous decision.
      const issues=bundle.verification.attachmentIssues.filter(i=>i.runId===run.id);
      const storageKey="intent-diff:decision:"+key+":"+JSON.stringify(issues);
      const saved={mark:null,note:""};
      try {
        const stored=JSON.parse(localStorage.getItem(storageKey)||"null");
        if(stored?.mark==="needs-fix" || (stored?.mark==="agreed" && !issues.length)) saved.mark=stored.mark;
        if(typeof stored?.note==="string") saved.note=stored.note;
      } catch {
        // Unavailable or malformed storage starts unconfirmed.
      }
      const entry={run,criterion,node,key,saved,storageKey};
      evidenceRows.push(entry);
      if (!state.evidence[key]||typeof state.evidence[key]!=="object") state.evidence[key]={};
      const marks=node.querySelectorAll("[data-ev-mark]");
      const area=node.querySelector(".ac-request");
      const note=area.querySelector("textarea");
      const request=node.querySelector("[data-ev-request]");
      const cancel=area.querySelector("[data-ev-cancel]");
      const feedback=area.querySelector('[role="status"]');
      function persist() {
        try {
          localStorage.setItem(storageKey, JSON.stringify(saved));
        } catch {
          node.querySelector(".ev-storage-warning").hidden=false;
        }
        updateFeedbackButtonCount();
      }
      function toggle(open) {
        area.hidden=!open;
        request.setAttribute("aria-expanded",String(open));
        note.value=saved.note;
        cancel.textContent=saved.note?"依頼を削除":"キャンセル";
        feedback.textContent=saved.note?"追加済み":"";
      }
      function sync() {
        const label=node.querySelector(".ev-human");
        label.textContent=saved.mark==="agreed"?"確認済み":saved.mark==="needs-fix"?"要修正":"未確認";
        label.classList.toggle("tag-ok",saved.mark==="agreed");
        label.classList.toggle("tag-danger",saved.mark==="needs-fix");
        for(const b of marks) b.setAttribute("aria-pressed",String(b.getAttribute("data-ev-mark")===saved.mark));
      }
      for(const b of marks) b.addEventListener("click",()=>{
        const value=b.getAttribute("data-ev-mark");
        saved.mark=value===saved.mark?null:value;
        sync();progress();persist();
      });
      request.addEventListener("click",()=>{toggle(true);note.focus();});
      area.querySelector("[data-ev-save]").addEventListener("click",()=>{
        if(!note.value.trim()){feedback.textContent="依頼内容を入力してください";note.focus();return;}
        saved.note=note.value.trim();
        toggle(true);persist();
      });
      cancel.addEventListener("click",()=>{
        saved.note="";toggle(false);persist();
      });
      toggle(Boolean(saved.note));
      sync();
      return entry;
    }
    function progress() {
      for(const item of cases) {
        const rows=evidenceRows.filter(e=>e.criterion===item.getAttribute("data-ev-key")&&e.node.getAttribute("data-latest")==="true");
        const n=rows.filter(e=>e.saved.mark==="agreed").length;
        item.querySelector(".ev-progress").textContent="最新の実行 "+n+" / "+rows.length+" 確認済み";
      }
    }
    const show=new Map();
    for(const item of cases) {
      const criterion=item.getAttribute("data-ev-key");
      const entries=Array.from(item.querySelectorAll(".ev-run"),node=>setupRow(node,criterion));
      const select=item.querySelector("select");
      const selected=entries.find(e=>!e.node.hasAttribute("hidden"))||entries[entries.length-1];
      const selection=state.evidence["selected/"+criterion];
      select.value=selection&&selection.latest===selected.run.runHash&&entries.some(e=>e.run.id===selection.id)?selection.id:selected.run.id;
      function showRun(preferred){
        if(typeof preferred==="string" && entries.some(e=>e.run.id===preferred))select.value=preferred;
        stopEvidence();
        for(const entry of entries){
          entry.node.hidden=entry.run.id!==select.value;
          if(!entry.node.hidden) showProof(entry);
        }
        state.evidence["selected/"+criterion]={latest:selected.run.runHash,id:select.value};
        saveState(state);
      }
      show.set(criterion,showRun);
      select.addEventListener("change",showRun);
      const intent=item.querySelector("[data-ev-intent]");
      intent.addEventListener("click",()=>{
        const id=intent.getAttribute("data-ev-intent");
        const btn=Array.from(document.querySelectorAll(".decision-btn")).find(b=>b.getAttribute("data-intent-id")===id);
        if (!btn) return;
        const details=btn.closest("details");
        setActiveTab("brief");
        details.open=true;
        details.scrollIntoView({block:"center"});
        details.querySelector("summary").focus({preventScroll:true});
      });
    }
    for (const node of document.querySelectorAll("#panel-evidence details.doc-section .ev-run")) {
      const entry=setupRow(node,node.getAttribute("data-retired"));
      node.closest("details.doc-section").addEventListener("toggle",()=>{stopEvidence();showProof(entry);});
    }
    function choose(id,focus,preferred) {
      for(const item of cases) item.hidden=item.getAttribute("data-ev-key")!==id;
      for(const b of nav.querySelectorAll("[data-ev-open]")) b.setAttribute("aria-current",String(b.getAttribute("data-ev-open")===id));
      state.evidence.selected=id;
      show.get(id)(preferred);
      if(focus){
        setActiveTab("evidence");
        const heading=cases.find(c=>!c.hidden).querySelector(".ev-heading");
        if(window.scrollTo)window.scrollTo({top:0,behavior:"instant"});
        heading.focus({preventScroll:true});
      }
    }
    for (const button of document.querySelectorAll("[data-ev-open]")) button.addEventListener("click",()=>choose(button.getAttribute("data-ev-open"),true,button.getAttribute("data-ev-alert")));
    choose(show.has(state.evidence.selected)?state.evidence.selected:show.keys().next().value,false);
    progress();
  }
`;
