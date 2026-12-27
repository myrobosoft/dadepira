// The code that runs INSIDE an app (plain browser JavaScript, no framework, no network).
// It is kept as strings so an exported app is one self-contained HTML file; the DadePira designer shows
// the very same code in an iframe (edit mode), and 'live' apps run it there too.
// Rules for editing: no backticks and no "dollar-brace" sequences in here (these are template literals); the one deliberate
// exception is the MASK_JS insertion at the top of APP_JS.

export const APP_CSS = String.raw`
/* ---- chart animations and effects (dashboards, slides, reports) ---- */
@keyframes fx-grow-y { from { transform: scaleY(0) } to { transform: scaleY(1) } }
@keyframes fx-grow-x { from { transform: scaleX(0) } to { transform: scaleX(1) } }
@keyframes fx-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes fx-rise { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
@keyframes fx-draw { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }
@keyframes fx-pop { 0% { transform: scale(.4); opacity: 0 } 70% { transform: scale(1.12); opacity: 1 } 100% { transform: scale(1) } }
@keyframes fx-pulse { 0%,100% { filter: brightness(1) } 50% { filter: brightness(1.28) } }
.chart svg rect,.chart svg path,.chart svg polygon,.chart svg circle{transform-box:fill-box}
.anim-grow svg rect, .anim-grow svg path[fill]:not([fill=none]) { transform-origin: 50% 100%; animation: fx-grow-y .8s cubic-bezier(.2,.8,.2,1) both }
.anim-grow svg circle, .anim-grow svg polygon { transform-origin: 50% 50%; animation: fx-pop .7s ease-out both }
.anim-fade .chart-root, .anim-fade svg { animation: fx-fade 1s ease both }
.anim-rise .chart-root, .anim-rise svg { animation: fx-rise .8s cubic-bezier(.2,.8,.2,1) both }
.anim-draw svg polyline, .anim-draw svg path[fill=none] { stroke-dasharray: 1; stroke-dashoffset: 1; animation: fx-draw 1.4s ease forwards }
.anim-draw svg polyline[pathLength], .anim-draw svg path[pathLength] { }
.anim-draw svg rect, .anim-draw svg circle, .anim-draw svg path[fill]:not([fill=none]) { animation: fx-fade 1.2s ease .3s both }
.anim-pulse svg rect, .anim-pulse svg circle, .anim-pulse svg path[fill]:not([fill=none]) { animation: fx-pulse 2.4s ease-in-out infinite }
.fx-shadow svg rect, .fx-shadow svg path[fill]:not([fill=none]), .fx-shadow svg circle { filter: drop-shadow(0 3px 3px rgba(0,0,0,.28)) }
.fx-glow svg rect, .fx-glow svg path, .fx-glow svg polyline, .fx-glow svg circle { filter: drop-shadow(0 0 5px currentColor) drop-shadow(0 0 2px currentColor) }
.fx-gradient svg rect, .fx-gradient svg path[fill]:not([fill=none]) { filter: saturate(1.25); mix-blend-mode: normal }
.fx-glass svg rect, .fx-glass svg path[fill]:not([fill=none]), .fx-glass svg polygon { fill-opacity: .72; stroke: rgba(255,255,255,.7); stroke-width: 1.2; filter: drop-shadow(0 4px 6px rgba(0,0,0,.18)) }
@media (prefers-reduced-motion: reduce) { .chart *, .chart { animation: none !important } .anim-draw svg polyline { stroke-dashoffset: 0 !important } }

.print-fab{position:fixed;inset-block-end:16px;inset-inline-end:16px;z-index:50;box-shadow:var(--shadow,0 4px 14px rgba(0,0,0,.2))}
@media print{.print-fab{display:none!important}.chart,.blk{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.ap-main{padding:0!important}}

:root{--bg:#f6f7f9;--surface:#fff;--surface2:#eef0f3;--text:#171a1f;--text2:#4d5560;--text3:#7b8490;--border:#dfe3e8;--accent:#2563eb;--onaccent:#fff;--r:12px;--w:1080px;--font:system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,"Vazirmatn",sans-serif;--shadow:0 1px 2px rgba(20,24,40,.06),0 4px 14px rgba(20,24,40,.06)}
:root[data-theme=dark]{--bg:#0f1216;--surface:#171b21;--surface2:#222831;--text:#eef1f5;--text2:#b4bcc7;--text3:#8892a0;--border:#2a313b;--shadow:0 1px 2px rgba(0,0,0,.4)}
@media (prefers-color-scheme:dark){:root[data-theme=auto]{--bg:#0f1216;--surface:#171b21;--surface2:#222831;--text:#eef1f5;--text2:#b4bcc7;--text3:#8892a0;--border:#2a313b;--shadow:0 1px 2px rgba(0,0,0,.4)}}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--text);font:15px/1.6 var(--font);-webkit-text-size-adjust:100%;min-height:100vh;display:flex;flex-direction:column}
button,input,select,textarea{font:inherit;color:inherit}
.wrap{width:100%;max-width:var(--w);margin:0 auto;padding:0 18px}
.ap-header,.ap-footer{background:var(--surface);border-block:1px solid var(--border)}
.ap-header{border-top:0}.ap-footer{border-bottom:0}
.ap-header.accent,.ap-footer.accent{background:var(--accent);color:var(--onaccent);border-color:transparent}
.ap-header.dark,.ap-footer.dark{background:#161a22;color:#f1f3f7;border-color:transparent}
.ap-header.accent a,.ap-header.dark a{color:inherit}
.ap-header .wrap,.ap-footer .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;padding-block:10px}
.ap-header .blk,.ap-footer .blk{flex:0 1 auto;margin:0}
.ap-header .blk.k-heading,.ap-header .blk.k-text,.ap-footer .blk.k-text{flex:1 1 200px}
.ap-header .k-nav{margin-inline-start:auto}
.ap-main{flex:1;padding-block:18px}
.ap-main,.k-columns .col,.tpanel{display:flex;flex-direction:row;flex-wrap:wrap;gap:6px 12px;align-items:stretch;align-content:flex-start}
.ap-main>.blk,.k-columns .col>.blk,.tpanel>.blk{flex:1 1 100%}
.ap-main>.blk.w-h,.col>.blk.w-h,.tpanel>.blk.w-h{flex:0 0 calc(50% - 6px)}.ap-main>.blk.w-t,.col>.blk.w-t,.tpanel>.blk.w-t{flex:0 0 calc(33.333% - 8px)}.ap-main>.blk.w-q,.col>.blk.w-q,.tpanel>.blk.w-q{flex:0 0 calc(25% - 9px)}
.ap-main>.blk.w-tt,.col>.blk.w-tt,.tpanel>.blk.w-tt{flex:0 0 calc(66.666% - 4px)}.ap-main>.blk.w-tq,.col>.blk.w-tq,.tpanel>.blk.w-tq{flex:0 0 calc(75% - 3px)}
.ap-main>.blk.w-auto,.col>.blk.w-auto,.tpanel>.blk.w-auto{flex:0 1 auto}.ap-main>.blk.w-fill,.col>.blk.w-fill,.tpanel>.blk.w-fill{flex:1 1 190px}
.ap-main>.reg-empty,.ap-main>.note,.col>.note,.tpanel>.note{flex:1 1 100%}
@media (max-width:560px){.ap-main>.blk:not(.w-auto):not(.w-fill),.col>.blk:not(.w-auto):not(.w-fill),.tpanel>.blk:not(.w-auto):not(.w-fill){flex:1 1 100%!important}}
.blk{margin:0;min-width:0}
.pad-none{padding:0}.pad-s{padding:calc(6px*var(--dn,1)) 0}.pad-m{padding:calc(14px*var(--dn,1)) 0}.pad-l{padding:calc(28px*var(--dn,1)) 0}
h1,h2,h3,h4{font-family:var(--hfont,var(--font))}
.bg-soft{background:var(--surface2);padding-inline:14px;border-radius:var(--r)}
.bg-card{background:var(--surface);border:1px solid var(--border);padding-inline:14px;border-radius:var(--r);box-shadow:var(--shadow)}
.bg-accent{background:var(--accent);color:var(--onaccent);padding-inline:14px;border-radius:var(--r)}
.k-heading h1,.k-heading h2,.k-heading h3{margin:0;line-height:1.3}
.k-heading h1{font-size:26px}.k-heading h2{font-size:21px}.k-heading h3{font-size:17px}
.k-text p{margin:0;white-space:pre-wrap}
.k-text.s p{font-size:13px;color:var(--text3)}.k-text.l p{font-size:18px}
.bg-accent p,.bg-accent h1,.bg-accent h2,.bg-accent h3{color:inherit}
.a-start{text-align:start}.a-center{text-align:center}.a-end{text-align:end}
.k-image img,.k-image .ph{display:block;width:100%}
.k-image .ph{display:grid;place-items:center;background:var(--surface2);color:var(--text3);border:1px dashed var(--border);border-radius:var(--r);min-height:80px}
.btn{display:inline-block;padding:9px 18px;border-radius:calc(var(--r) - 2px);border:1px solid var(--accent);background:var(--accent);color:var(--onaccent);text-decoration:none;cursor:pointer;font-weight:600}
.btn.outline{background:transparent;color:var(--accent)}
.btn:disabled{opacity:.5;cursor:default}
.mout{margin-top:8px;font-size:13px;color:var(--text)}.mout:empty{display:none}.mout.err{color:#dc2626;white-space:pre-wrap}.mout.hint{color:var(--text3)}
.mout pre{margin:0;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface2);overflow:auto;direction:ltr;text-align:left;white-space:pre-wrap}
.mscroll{overflow:auto;max-height:420px;border:1px solid var(--border);border-radius:8px}.mtab{border-collapse:collapse;width:100%;font-size:13px}.mtab th,.mtab td{padding:5px 9px;border-bottom:1px solid var(--border);text-align:start;white-space:nowrap}.mtab th{background:var(--surface2);position:sticky;top:0}.mmore{color:var(--text3);margin-top:4px}
.mtoast{position:fixed;bottom:18px;inset-inline-start:50%;transform:translateX(-50%);background:var(--text);color:var(--bg);padding:8px 16px;border-radius:999px;font-size:13px;z-index:99;box-shadow:0 4px 16px rgba(0,0,0,.25)}
.k-nav ul{list-style:none;margin:0;padding:0;display:flex;gap:6px 16px;flex-wrap:wrap}
.k-nav a{color:inherit;text-decoration:none;font-weight:600;padding:4px 2px;opacity:.85}.ap-pages{background:var(--surface);border-bottom:1px solid var(--border)}.ap-pages ul{list-style:none;margin:0;padding:0;display:flex;gap:4px;flex-wrap:wrap;overflow-x:auto}.ap-pages a{display:block;padding:10px 16px;color:var(--text2);text-decoration:none;font-weight:600;border-bottom:3px solid transparent;white-space:nowrap}.ap-pages a:hover{color:var(--text)}.ap-pages a.on{color:var(--accent);border-bottom-color:var(--accent)}
.k-nav a.on{opacity:1;text-decoration:underline;text-underline-offset:5px}.k-nav a:hover{opacity:1;text-decoration:underline}
.k-divider hr{border:0;border-top:1px solid var(--border);margin:0}
.k-columns .grid{display:grid;gap:var(--gap,16px);align-items:start}
.k-columns .col{min-width:0;display:flex;flex-direction:column;gap:6px}
.k-columns .col.row{flex-direction:row;flex-wrap:wrap;gap:6px 12px}
.k-columns .col.p-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:12px;box-shadow:var(--shadow)}
.k-columns .col.p-soft{background:var(--surface2);border-radius:var(--r);padding:12px}
.k-columns .grid.va-center{align-items:center}.k-columns .grid.va-end{align-items:end}.k-columns .grid.va-stretch{align-items:stretch}
.k-columns .grid.va-stretch>.col>.blk:only-child,.k-columns .grid.va-stretch>.col{height:100%}
.k-search .box{display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--border);border-radius:calc(var(--r) + 2px);padding:0 12px}
.k-search .box:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 20%,transparent)}
.k-search input{flex:1;min-width:0;border:0;background:transparent;outline:0;padding:11px 0;font-size:16px}
.k-search .x{border:0;background:transparent;cursor:pointer;color:var(--text3);font-size:18px;display:none}
.k-search .box.has .x{display:block}
.k-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.k-filter label{font-size:13px;color:var(--text2)}
.k-filter select,.fld input,.fld select,.fld textarea{border:1px solid var(--border);background:var(--surface);border-radius:calc(var(--r) - 3px);padding:8px 10px;max-width:100%;min-width:0}
.k-stats .card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:14px 16px;box-shadow:var(--shadow)}
.k-stats .v{font-size:28px;font-weight:700;line-height:1.2;color:var(--accent)}
.k-stats .l{font-size:13px;color:var(--text3)}
.k-records .cnt{font-size:12.5px;color:var(--text3);margin-bottom:6px}
.k-records .list{display:flex;flex-direction:column;gap:6px}
.k-records .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.item{display:flex;gap:12px;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:11px 14px;text-align:start;width:100%}
.item.click{cursor:pointer}.item.click:hover{border-color:var(--accent)}
.item .t{font-weight:650;overflow-wrap:anywhere}.item .s{font-size:13px;color:var(--text2)}.item .m{font-size:12.5px;color:var(--text3);display:flex;gap:4px 12px;flex-wrap:wrap;margin-top:2px}
.item .m b{font-weight:600;color:var(--text2)}
.item img{width:42px;height:42px;border-radius:50%;object-fit:cover;flex:none}
.cards .item{flex-direction:column;align-items:flex-start}
.tbl{overflow:auto;border:1px solid var(--border);border-radius:var(--r);background:var(--surface)}
.tbl table{border-collapse:collapse;width:100%;font-size:14px}
.tbl th,.tbl td{padding:9px 12px;text-align:start;border-bottom:1px solid var(--border);white-space:nowrap}
.tbl th{background:var(--surface2);font-weight:650;position:sticky;top:0;cursor:pointer;user-select:none}
.tbl tr:last-child td{border-bottom:0}.tbl tbody tr.click{cursor:pointer}.tbl tbody tr.click:hover td{background:var(--surface2)}
.pager{display:flex;gap:10px;align-items:center;justify-content:center;margin-top:10px;font-size:13px;color:var(--text2)}
.pager button{border:1px solid var(--border);background:var(--surface);border-radius:8px;padding:5px 12px;cursor:pointer}
.pager button:disabled{opacity:.4;cursor:default}
.empty{padding:22px;text-align:center;color:var(--text3);border:1px dashed var(--border);border-radius:var(--r)}
.k-form .frm{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;box-shadow:var(--shadow)}
.k-form h3{margin:0;grid-column:1/-1;font-size:17px}
.fld{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--text2)}
.fld input[type=checkbox]{width:20px;height:20px}
.k-form .act{grid-column:1/-1;display:flex;gap:12px;align-items:center}
.dlg .in{border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:calc(var(--r) - 3px);padding:8px 10px;width:100%;min-width:0;font:inherit}.dlg input[type=checkbox].in{width:20px;height:20px}.dlg .msg{display:block;margin-top:10px}.msg{font-size:13px}.msg.ok{color:#0f9d68}.msg.err{color:#dc2626}.msg.warn{color:#b45309}
.k-form .frm .stp{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.stepno{font-size:12px;color:var(--text2);margin-inline-end:auto}
.fld small.hint{font-size:12px;color:var(--text2);opacity:.85}.fld.bad>input,.fld.bad>select,.fld.bad .dd-sel>button{border-color:#dc2626}
.k-records .cnt{display:flex;align-items:center;gap:10px}
.csv{margin-inline-start:auto;border:1px solid var(--border);background:var(--surface);border-radius:8px;padding:3px 10px;cursor:pointer;font-size:12px}
.item.on,.tbl tbody tr.on td,.kc.on{background:color-mix(in srgb,var(--accent) 12%,var(--surface))}
.item.on{border-color:var(--accent)}
.badge{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12.5px;font-weight:600}
.cards.gal .item{padding:0;overflow:hidden;gap:0}
.cards.gal .item>div:last-child{padding:10px 12px;width:100%}
.pic{height:40px;max-width:80px;border-radius:8px;object-fit:cover;vertical-align:middle}
dd .pic,.formdoc .pic{height:auto;max-height:220px;max-width:100%}
.frm .pic{height:72px;max-width:96px;margin:4px 0}
.gimg{width:100%!important;height:150px!important;border-radius:0!important;object-fit:cover}
.gimg.ph{display:grid;place-items:center;background:var(--surface2);color:var(--text3);font-size:34px;font-weight:700}
.dgm .ct{font-weight:700;margin-bottom:6px}.dgb{width:100%;overflow:hidden}.dgb svg{display:block}
.callout{border-radius:var(--r);padding:12px 14px;border:1px solid;border-inline-start-width:5px;display:flex;flex-direction:column;gap:2px}
.callout.info{background:#e8f1fd;border-color:#2a78d6;color:#10315c}.callout.success{background:#e3f6ee;border-color:#1baf7a;color:#0b4d34}.callout.warn{background:#fdf3dc;border-color:#eda100;color:#5c3d00}.callout.danger{background:#fdecec;border-color:#e34948;color:#6b1414}
:root[data-theme=dark] .callout{filter:saturate(.85) brightness(.9)}
.ibox{padding:8px}.ibox .ic{width:52px;height:52px;border-radius:50%;background:color-mix(in srgb,var(--accent) 14%,var(--surface));color:var(--accent);display:grid;place-items:center;font-size:24px;margin:0 auto 8px}
.ibox.a-start .ic{margin-inline-start:0}.ibox.a-end .ic{margin-inline-start:auto;margin-inline-end:0}
.ibox h3{margin:0 0 4px;font-size:17px}.ibox p{margin:0;color:var(--text2);font-size:14px}
.acc details{border:1px solid var(--border);border-radius:calc(var(--r) - 2px);background:var(--surface);margin-bottom:6px;padding:0 14px}
.acc summary{cursor:pointer;padding:11px 0;font-weight:600}.acc details p{margin:0 0 12px;color:var(--text2);white-space:pre-wrap}
.tabs .tbar{display:flex;gap:4px;border-bottom:1px solid var(--border);margin-bottom:10px;flex-wrap:wrap}
.tabs .tbar button{border:0;background:transparent;padding:9px 14px;cursor:pointer;border-bottom:3px solid transparent;color:var(--text2);font-weight:600}
.tabs .tbar button.on{color:var(--accent);border-bottom-color:var(--accent)}
.prog{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:12px 14px}
.prog .pt{display:flex;justify-content:space-between;gap:8px;font-size:13.5px;margin-bottom:6px}
.prog .bar{height:10px;border-radius:99px;background:var(--surface2);overflow:hidden}.prog .bar i{display:block;height:100%;background:var(--accent);border-radius:99px;transition:width .3s}
.shp svg{display:block;width:100%;height:100%}
.chart{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:12px 14px}
.chart .ct{font-weight:650;margin-bottom:8px}
.chart{position:relative}.ctip{position:absolute;z-index:20;display:none;pointer-events:none;background:var(--text);color:var(--surface);border-radius:8px;padding:6px 9px;font-size:12px;line-height:1.45;box-shadow:0 4px 14px rgba(0,0,0,.25);white-space:nowrap}.ctip b{display:block}
.lg.h{display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0 0;padding:0;list-style:none;font-size:12.5px}.lg.h li{cursor:pointer;display:flex;align-items:center;gap:6px}.lg.h li i{width:10px;height:10px;border-radius:3px;display:inline-block}.lg.h li.off{opacity:.4;text-decoration:line-through}
.hbars{display:flex;flex-direction:column;gap:6px}.hb{display:grid;grid-template-columns:minmax(70px,26%) 1fr auto;gap:8px;align-items:center;font-size:13px}
.hb .hl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text2)}.hb .ht{background:var(--surface2);border-radius:6px;height:18px;overflow:hidden}.hb .ht i{display:block;height:100%;background:var(--accent);border-radius:6px}.hb b{font-variant-numeric:tabular-nums}
.vbars{display:flex;align-items:stretch;gap:8px;padding-top:4px}.vb{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px}
.vb .vt{flex:1;width:100%;display:flex;align-items:flex-end;background:var(--surface2);border-radius:6px;overflow:hidden}.vb .vt i{display:block;width:100%;background:var(--accent);border-radius:6px 6px 0 0}
.vb .vl{width:100%;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text2)}
.pie{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.pie .lg{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:13px}.pie .lg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-inline-end:7px}
.detail{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:14px 16px}.detail h3{margin:0 0 8px}.detail dl{display:grid;grid-template-columns:minmax(90px,35%) 1fr;gap:6px 14px;margin:0}.detail dt{color:var(--text3);font-size:13px}.detail dd{margin:0;overflow-wrap:anywhere}
.kan{display:flex;gap:10px;overflow-x:auto;align-items:flex-start;padding-bottom:6px}
.lane{flex:0 0 250px;background:var(--surface2);border-radius:var(--r);padding:8px;display:flex;flex-direction:column;gap:6px}
.lane .lh{display:flex;justify-content:space-between;padding:2px 4px;font-size:13px}.lane .lh span{color:var(--text3)}
.kc{background:var(--surface);border:1px solid var(--border);border-radius:calc(var(--r) - 2px);padding:9px 11px;cursor:pointer;position:relative}
.kc .t{font-weight:600;overflow-wrap:anywhere}.kc .s{font-size:12.5px;color:var(--text2)}.kc .m{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:12px;color:var(--text3);margin-top:3px}
.kc .mv{display:flex;gap:4px;margin-top:6px}.kc .mv button{border:1px solid var(--border);background:var(--surface2);border-radius:6px;cursor:pointer;padding:0 8px;line-height:1.5}
.edit .tbar button{pointer-events:auto}
@media (max-width:640px){.lane{flex-basis:80%}.hb{grid-template-columns:70px 1fr auto}.detail dl{grid-template-columns:1fr}}
.note{font-size:12.5px;color:var(--text3);border:1px dashed var(--border);border-radius:var(--r);padding:10px}
.ov{position:fixed;inset:0;background:rgba(10,12,18,.5);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}
.dlg{background:var(--surface);color:var(--text);border-radius:calc(var(--r) + 4px);max-width:640px;width:100%;max-height:88vh;overflow:auto;padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.dlg h2{margin:0 0 10px;font-size:19px}
.dlg dl{display:grid;grid-template-columns:minmax(90px,35%) 1fr;gap:6px 14px;margin:0}
.dlg dt{color:var(--text3);font-size:13px}.dlg dd{margin:0;overflow-wrap:anywhere}
.dlg .bar{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
.dlg .bar .btn.danger{border-color:#dc2626;color:#dc2626;background:transparent}
.dlg .bar .btn.danger.sure{background:#dc2626;color:#fff}
.dlg .formdoc{line-height:1.8}
.edit .blk{outline:1px dashed transparent;outline-offset:2px;cursor:pointer;position:relative}
.edit .blk:hover{outline-color:var(--accent)}
.edit .blk.sel{outline:2px solid var(--accent)}
.edit .blk.sel::before{content:attr(data-label);position:absolute;top:-10px;inset-inline-start:6px;background:var(--accent);color:var(--onaccent);font-size:10.5px;line-height:1;padding:3px 6px;border-radius:4px;z-index:5;pointer-events:none}
.edit .blk.dragging{opacity:.4}
.edit .reg{position:relative}
.edit .reg::after{content:attr(data-label);position:absolute;top:2px;inset-inline-end:6px;font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:var(--text3);pointer-events:none;opacity:.8}
.edit .addhere{pointer-events:auto!important;display:block;width:100%;flex:1 1 100%;cursor:pointer;padding:12px;text-align:center;color:var(--text3);background:transparent;border:1px dashed var(--border);border-radius:var(--r);font-size:18px;line-height:1}
.edit .addhere.slim{padding:3px;font-size:14px;opacity:.55}.edit .addhere:hover{opacity:1;color:var(--accent);border-color:var(--accent)}
.addpick{position:absolute;z-index:60;width:min(360px,calc(100vw - 16px));max-height:70vh;overflow:auto;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22);padding:8px}
.addpick .ag{font-size:11px;color:var(--text3);margin:6px 4px 3px}.addpick .ar{display:flex;flex-wrap:wrap;gap:4px}
.addpick button{pointer-events:auto!important;border:1px solid var(--border);background:var(--surface2);color:var(--text);border-radius:8px;padding:4px 9px;cursor:pointer;font-size:13px}.addpick button:hover{border-color:var(--accent);color:var(--accent)}
.edit a,.edit button:not(.addhere){pointer-events:none}
.edit .blk.k-records .item,.edit .blk.k-records tr{pointer-events:none}
@media (max-width:640px){.k-columns .grid:not(.keep){grid-template-columns:1fr!important}.dlg dl{grid-template-columns:1fr}.k-stats .v{font-size:23px}}
.dd-sel{position:relative;display:inline-block;max-width:100%}.dd-sel>select{display:none}
.dd-sel>button{font:inherit;color:var(--text);border:1px solid var(--border);background:var(--surface);border-radius:calc(var(--r) - 3px);padding:8px 10px;padding-inline-end:28px;min-width:90px;max-width:100%;text-align:start;cursor:pointer;position:relative;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dd-sel>button::after{content:"\25BE";position:absolute;inset-inline-end:9px;top:50%;transform:translateY(-50%);color:var(--text3)}
.dd-pop{position:fixed;z-index:9999;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:calc(var(--r) - 2px);box-shadow:0 10px 30px rgba(0,0,0,.3);max-height:260px;overflow:auto;padding:4px}
.dd-pop div{padding:7px 10px;border-radius:6px;cursor:pointer;white-space:nowrap}.dd-pop div:hover,.dd-pop div.on{background:color-mix(in srgb,var(--accent) 16%,var(--surface))}
/*print*/@media print{.ap-header,.ap-footer,.k-search,.k-filter,.pager,.k-form,.btn{display:none!important}body{background:#fff}}
`;


/** The input-mask formatter (same rules as inputMask.ts formatMask), as plain ES5-style code for the app runtime. A test keeps the two in step. */
export const MASK_JS = String.raw`
function ddMask(mask,text){
 var toks=[],i,ch,P='۰۱۲۳۴۵۶۷۸۹',A='٠١٢٣٤٥٦٧٨٩';
 for(i=0;i<mask.length;i++){ch=mask.charAt(i);
  if(ch==='\\'&&i+1<mask.length){toks.push({l:1,c:mask.charAt(++i)});continue}
  toks.push({l:'09L?Aa&'.indexOf(ch)>=0?0:1,c:ch})}
 var letter=new RegExp('^\\p{L}$','u'),alnum=new RegExp('^[\\p{L}0-9]$','u');
 function fits(sl,c){if(sl==='0'||sl==='9')return /^[0-9]$/.test(c);if(sl==='L'||sl==='?')return letter.test(c);if(sl==='A'||sl==='a')return alnum.test(c);return c.length===1&&!/\s/.test(c)}
 var out='',t=0,pending='',chars=Array.from(text),k,c,j;
 for(k=0;k<chars.length;k++){c=chars[k];j=P.indexOf(c);if(j<0)j=A.indexOf(c);if(j>=0)c=String(j);
  while(t<toks.length&&toks[t].l){var lit=toks[t].c;if(c===lit){pending+=lit;t++;break}pending+=lit;t++}
  if(t>=toks.length)break;
  if(toks[t].l)continue;
  if(fits(toks[t].c,c)){out+=pending+c;pending='';t++}}
 return out}
`;

export const APP_JS = String.raw`
(function(){
${MASK_JS}
var C=JSON.parse(document.getElementById('dd-app-data').textContent);
var FA=C.lang==='fa',EDIT=!!C.edit,LIVE=!!C.live,SEL='',st={},subs={},rid=0,waits={},FL={},TAB={},PG='home';
var IMG=/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+\/=]+$/i;
var IDLIKE=/(^|[^a-z])(id|code|no)([^a-z]|$)|شناسه|کد|شماره/i;
var FMT=null;try{FMT=new Intl.NumberFormat(FA?'fa-IR':'en',{maximumFractionDigits:2})}catch(e){}
var T={all:FA?'همه':'All',of:FA?'از':'of',rec:FA?'رکورد':'records',none:FA?'موردی پیدا نشد':'Nothing found',prev:FA?'قبلی':'Previous',next:FA?'بعدی':'Next',close:FA?'بستن':'Close',del:FA?'حذف':'Delete',save:FA?'ذخیره':'Save',sure:FA?'مطمئنید؟ دوباره بزنید':'Sure? Click again',nodata:FA?'منبع داده انتخاب نشده':'No data source selected',liveonly:FA?'فرم ثبت داده فقط در اپ «زنده» کار می‌کند.':'Entry forms work in live apps only.',nohost:FA?'این اپ باید داخل داده‌پیرا اجرا شود.':'This app must run inside DadePira.',step:FA?'مرحلهٔ':'Step',warn:FA?'هشدار: ':'Warning: ',again:FA?'اگر مطمئنید، دوباره «ذخیره» را بزنید.':'If you are sure, press Save again.',req:FA?'پر کردن این فیلدها لازم است: ':'Required: ',pickfirst:FA?'ابتدا یک رکورد را در لیست مرتبط انتخاب کنید':'Select a record in the linked list first',csv:'CSV',move:FA?'انتقال':'Move',other:FA?'سایر':'Other',empty:FA?'(خالی)':'(empty)'};
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function S(id){return C.sources[id]||null}
function ss(id){return st[id]||(st[id]={q:'',qc:[],f:{},pg:1,sc:'',sd:'asc'})}
function emit(id){subs[id]=(subs[id]||[]).filter(function(x){return !x.n||x.n.isConnected});subs[id].slice().forEach(function(x){x.f()})}
function sub(id,f,n){(subs[id]=subs[id]||[]).push({f:f,n:n})}
function bind(b,f,n){sub(b.p.source,f,n);if(b.p.linkSource&&b.p.linkSource!==b.p.source)sub(b.p.linkSource,f,n)}
function isNum(v){return typeof v==='number'&&isFinite(v)}
function lmap(s,c){s._lm=s._lm||{};if(!s._lm[c]){var m={};((s.look&&s.look[c])||[]).forEach(function(p){m[p[0]]=p[1]});s._lm[c]=m}return s._lm[c]}
function fmt(v,s,i){if(v===null||v===undefined||v==='')return '';if(s&&s.look&&s.look[s.cols[i]]){var lm=lmap(s,s.cols[i]),lk=lm[String(v)];if(lk!==undefined)return lk}if(s&&s.types&&s.types[i]==='boolean')return (v===1||v===true||v==='1')?'✓':'—';if(s&&s.types&&s.types[i]==='image')return '';if(isNum(v)){if(s&&IDLIKE.test(s.cols[i]))return String(v);return FMT?FMT.format(v):String(v)}return String(v)}
function ci(s,c){return s.cols.indexOf(c)}
function linkOf(b,s){if(!b||!b.p.linkSource||!b.p.linkMaster||!b.p.linkCol)return null;var ms=S(b.p.linkSource),mq=ss(b.p.linkSource),mr=(ms&&mq.sel!=null)?ms.rows[mq.sel]:null,mi=ms?ci(ms,b.p.linkMaster):-1;return{none:!mr||mi<0,val:(mr&&mi>=0&&mr[mi]!==null&&mr[mi]!==undefined)?String(mr[mi]):'',i:s?ci(s,b.p.linkCol):-1}}
function view(id,b){var s=S(id);if(!s)return [];var q=ss(id),out=[],lk=linkOf(b,s);var ql=q.q.trim().toLowerCase();
 var qi=(q.qc&&q.qc.length?q.qc:s.cols).map(function(c){return ci(s,c)}).filter(function(i){return i>=0});
 var fk=Object.keys(q.f).filter(function(k){return q.f[k]!==''});
 for(var r=0;r<s.rows.length;r++){var row=s.rows[r],ok=true;
  if(lk){if(lk.none||lk.i<0)ok=false;else{var lv=row[lk.i];if(String(lv===null||lv===undefined?'':lv)!==lk.val)ok=false}}
  for(var k=0;k<fk.length&&ok;k++){var i=ci(s,fk[k]);if(i<0)continue;if(String(row[i]===null?'':row[i])!==q.f[fk[k]])ok=false}
  if(ok&&ql){ok=false;for(var j=0;j<qi.length;j++){var v=row[qi[j]];if(v===null||v===undefined)continue;var hay=(s.look&&s.look[s.cols[qi[j]]])?fmt(v,s,qi[j]):String(v);if(hay.toLowerCase().indexOf(ql)>=0){ok=true;break}}}
  if(ok)out.push(r)}
 return out}
function post(m){try{window.parent.postMessage(m,'*')}catch(e){}}
function host(m){if(EDIT)return Promise.resolve({ok:false});return new Promise(function(res){if(window.parent===window){res({ok:false,error:T.nohost});return}var id=++rid;waits[id]=res;m.rid=id;post(m);setTimeout(function(){if(waits[id]){delete waits[id];res({ok:false,error:'timeout'})}},8000)})}
var WD={'1/2':'h','1/3':'t','1/4':'q','2/3':'tt','3/4':'tq',auto:'auto',fill:'fill'},WDEF={filter:'auto',stats:'fill',button:'auto'};
function pick(b,node){var wk=WD[b.p.width||WDEF[b.type]||''];var d=el('div','blk k-'+b.type+(wk?' w-'+wk:'')+' pad-'+(b.p.pad||'s')+(b.p.bg&&b.p.bg!=='none'?' bg-'+b.p.bg:''));d.setAttribute('data-bid',b.id);
 var hx=/^#[0-9a-f]{6}$/i,q=b.p;
 if(hx.test(q.bgColor||'')){d.style.background=q.bgColor;d.style.paddingInline='14px';d.style.borderRadius='var(--r)';if(!hx.test(q.color||'')){var bl=(parseInt(q.bgColor.slice(1,3),16)*299+parseInt(q.bgColor.slice(3,5),16)*587+parseInt(q.bgColor.slice(5,7),16)*114)/1000;d.style.setProperty('--text',bl>150?'#171a1f':'#f4f6f9');d.style.setProperty('--text2',bl>150?'#4d5560':'#c9d0da');d.style.setProperty('--text3',bl>150?'#7b8490':'#9aa5b3');d.style.color='var(--text)'}}
 if(hx.test(q.color||'')){d.style.color=q.color;d.style.setProperty('--text',q.color);d.style.setProperty('--text2',q.color);d.style.setProperty('--text3',q.color)}
 if(hx.test(q.accentColor||'')){d.style.setProperty('--accent',q.accentColor)}
 if(+q.fscale&&+q.fscale!==100)d.style.zoom=Math.max(.7,Math.min(2,+q.fscale/100));
 if(typeof q.rad==='number')d.style.setProperty('--r',Math.max(0,Math.min(28,q.rad))+'px');
 var info=(C.labels&&C.labels[b.type])||b.type;d.setAttribute('data-label',info);
 if(b.type==='text')d.className+=' '+(b.p.size||'m');
 d.appendChild(node);
 if(EDIT){d.addEventListener('click',function(e){e.stopPropagation();e.preventDefault();SEL=b.id;mark();post({dd:'select',id:b.id})});if(b.id===SEL)d.className+=' sel';d.draggable=true;d.addEventListener('dragstart',function(e){e.stopPropagation();DRAGID=b.id;try{e.dataTransfer.setData('text/plain',b.id);e.dataTransfer.effectAllowed='move'}catch(x){}setTimeout(function(){d.classList.add('dragging')},0)})}
 return d}
function mark(){var all=document.querySelectorAll('[data-bid]');for(var i=0;i<all.length;i++){var e=all[i];if(e.getAttribute('data-bid')===SEL)e.classList.add('sel');else e.classList.remove('sel')}}
function al(n,a){if(a)n.className=(n.className?n.className+' ':'')+'a-'+a;return n}
function safeHref(h){h=String(h||'#').trim();return /^(#|https?:|mailto:|tel:)/i.test(h)?h:'#'}
var R={};
R.heading=function(b){var lv=/^h[123]$/.test(b.p.level)?b.p.level:'h2';var h=el(lv,'',b.p.text);return al(h,b.p.align)};
R.text=function(b){return al(el('p','',b.p.text),b.p.align)};
R.image=function(b){var src=String(b.p.src||'');if(IMG.test(src)){var i=el('img');i.src=src;i.alt=b.p.alt||'';i.style.height=(+b.p.height||200)+'px';i.style.objectFit=b.p.fit==='contain'?'contain':'cover';i.style.borderRadius=(+b.p.round||0)+'px';return i}
 var p=el('div','ph',FA?'تصویر':'Image');p.style.height=(+b.p.height||200)+'px';return p};
var MOUT={},MAUTO={};
function srcOf(k){if(k===null||k===undefined)return null;k=String(k);if(C.sources[k])return k;for(var id in C.sources)if(C.sources[id].name===k)return id;return null}
function needS(k){var id=srcOf(k);if(!id)throw new Error((FA?'منبع داده پیدا نشد: ':'Unknown data source: ')+k+(FA?' — نام‌های موجود: ':' — available: ')+Object.keys(C.sources).map(function(i){return C.sources[i].name}).join(', '));return id}
function rowObj(s,r){var o={};s.cols.forEach(function(c,i){o[c]=s.rows[r][i]});Object.defineProperty(o,'_row',{value:r});return o}
function ri(x){return x&&typeof x==='object'?x._row:+x}
document.addEventListener('click',function(e){if(e.shiftKey&&!EDIT)try{parent.postMessage({dd:'unlock'},'*')}catch(x){}},true);
function liveOnly(){if(!LIVE)throw new Error(FA?'این کار فقط در «اپ زنده» داخل داده‌پیرا ممکن است (حالت اپ را روی «زنده» بگذارید)':'Only available in a Live app inside DadePira (set the app mode to Live)')}
function chk(r){if(!r||!r.ok)throw new Error((r&&r.error)||(FA?'انجام نشد (این کار فقط داخل خود داده‌پیرا ممکن است)':'Failed (this only works inside DadePira)'));return r}
function mtoast(t){var d=el('div','mtoast',String(t));document.body.appendChild(d);setTimeout(function(){if(d.parentNode)d.parentNode.removeChild(d)},3200)}
function csvText(v){var rows=Array.isArray(v)?v:[v],lines=[];if(rows.length&&rows[0]&&!Array.isArray(rows[0])&&typeof rows[0]==='object'){var hd=Object.keys(rows[0]);lines.push(hd);rows.forEach(function(o){lines.push(hd.map(function(k){return o[k]}))})}else rows.forEach(function(r){lines.push(Array.isArray(r)?r:[r])});
 return lines.map(function(l){return l.map(function(x){x=x===null||x===undefined?'':String(x);return /[",\n\r]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x}).join(',')}).join('\r\n')}
/* After a write the host sends a fresh config a moment later; until then the macro must already see its own change. */
function conv(s,ci,v){if(v==='')return null;var t=null;for(var i=0;i<s.rows.length&&i<50;i++){var x=s.rows[i][ci];if(x!==null&&x!==undefined){t=typeof x;break}}if(t==='number'&&isFinite(+v))return +v;return v}
function mirror(s,op,r,col,v){try{if(op==='ins'){s.rows.push(v.map(function(x,i){return conv(s,i,x)}))}else if(op==='upd'){var ci=s.cols.indexOf(col);if(ci>=0&&s.rows[r])s.rows[r][ci]=conv(s,ci,v)}else if(op==='del'){if(r>=0&&r<s.rows.length)s.rows.splice(r,1)}}catch(e){}}
function macroApi(){var A={lang:C.lang};
 A.page=function(){return curId()};
 A.goto=function(id){pgGo(id)};
 A.sources=function(){return Object.keys(C.sources).map(function(id){var s=C.sources[id];return{id:id,name:s.name,ref:s.ref,kind:s.kind,cols:s.cols.slice(),count:s.rows.length}})};
 A.rows=function(k){var id=needS(k),s=S(id);return s.rows.map(function(x,r){return rowObj(s,r)})};
 A.view=function(k){var id=needS(k),s=S(id);return view(id,null).map(function(r){return rowObj(s,r)})};
 A.selected=function(k){var id=needS(k),s=S(id),q=ss(id);return q.sel!==null&&q.sel!==undefined&&s.rows[q.sel]?rowObj(s,q.sel):null};
 A.select=function(k,r){var id=needS(k);ss(id).sel=r===null||r===undefined?null:ri(r);emit(id)};
 A.filter=function(k,col,v){var id=needS(k),q=ss(id);q.f[col]=v===null||v===undefined?'':String(v);q.pg=1;emit(id)};
 A.search=function(k,t){var id=needS(k),q=ss(id);q.q=String(t||'');q.pg=1;emit(id)};
 A.reset=function(k){var id=needS(k);st[id]={q:'',qc:[],f:{},pg:1,sc:'',sd:'asc'};emit(id)};
 A.insert=function(k,o){liveOnly();var id=needS(k),s=S(id);o=o||{};var vals=s.cols.map(function(c){var v=o[c];return v===null||v===undefined?'':String(v)});return host({dd:'insert',source:id,values:vals}).then(chk).then(function(r){mirror(s,'ins',null,null,vals);return r})};
 A.update=function(k,row,col,v){liveOnly();var id=needS(k),s=S(id),n=ri(row);var sv=v===null||v===undefined?'':String(v);return host({dd:'update',source:id,row:n,col:col,value:sv}).then(chk).then(function(r){mirror(s,'upd',n,col,sv);return r})};
 A.remove=function(k,row){liveOnly();var id=needS(k),s=S(id),n=ri(row);return host({dd:'delete',source:id,row:n}).then(chk).then(function(r){mirror(s,'del',n);return r})};
 A.query=function(sql){liveOnly();return host({dd:'query',sql:String(sql)}).then(chk).then(function(r){return r.rows.map(function(row){var o={};r.columns.forEach(function(c,i){o[c]=row[i]});return o})})};
 A.tables=function(){liveOnly();return host({dd:'tables'}).then(chk).then(function(r){return r.rows.map(function(x){return x[0]})})};
 A.toast=mtoast;
 A.format=function(n){return FMT&&isNum(n)?FMT.format(n):String(n)};
 A.download=function(name,content){var txt=typeof content==='string'?content:csvText(content);var bl=new Blob(['﻿'+txt],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download=String(name||'data.csv');document.body.appendChild(a);a.click();setTimeout(function(){document.body.removeChild(a)},100)};
 return A}
function drawOut(box,o){box.textContent='';box.className='mout';if(!o)return;if(!o.ok){box.className='mout err';box.textContent=o.e;return}var v=o.v;if(v===undefined||v===null)return;
 if(Array.isArray(v)&&v.length&&v[0]!==null&&typeof v[0]==='object'){var objs=!Array.isArray(v[0]),head=objs?Object.keys(v[0]):null,t=el('table','mtab');
  if(objs){var tr=el('tr');head.forEach(function(h){tr.appendChild(el('th','',h))});t.appendChild(tr)}
  v.slice(0,200).forEach(function(r){var x=el('tr');(objs?head.map(function(k){return r[k]}):r).forEach(function(c){x.appendChild(el('td','',c===null||c===undefined?'':typeof c==='object'?JSON.stringify(c):String(c)))});t.appendChild(x)});
  var wr=el('div','mscroll');wr.appendChild(t);box.appendChild(wr);if(v.length>200)box.appendChild(el('div','mmore','… '+v.length));return}
 box.appendChild(typeof v==='object'?el('pre','',JSON.stringify(v,null,2)):el('div','',String(v)))}
function runMacro(b,box){var code=String(b.p.macro||'');if(!code.trim())return;box.className='mout';box.textContent='…';
 var done=function(o){MOUT[b.id]=o;var t=box.isConnected?box:document.querySelector('[data-bid="'+b.id+'"] .mout');if(t)drawOut(t,o)};
 var p;try{var fn=(new Function(String(C.lib||'')+'\nreturn ('+code+')'))();if(typeof fn!=='function')throw new Error(FA?'کد باید یک تابع باشد، مثل: async (app) => { … }':'The code must be a function, e.g. async (app) => { … }');p=Promise.resolve(fn(macroApi()))}catch(e){p=Promise.reject(e)}
 p.then(function(v){done({ok:true,v:v})},function(e){done({ok:false,e:String(e&&e.message||e)})})}
function alignOf(b){return b.p.align==='center'?'center':b.p.align==='end'?'end':'start'}
R.button=function(b){var a=el('a','btn'+(b.p.variant==='outline'?' outline':''),b.p.label);var mc=String(b.p.macro||'').trim()!=='';a.href=mc?'#':safeHref(b.p.href);var w=el('div');w.style.textAlign=alignOf(b);w.appendChild(a);
 if(mc){var box=el('div','mout');if(EDIT){box.className='mout hint';box.textContent=FA?'ماکرو دارد — در پیش‌نمایش اجرا می‌شود':'Has a macro — runs in the preview'}else{if(MOUT[b.id])drawOut(box,MOUT[b.id]);a.addEventListener('click',function(e){e.preventDefault();runMacro(b,box)})}w.appendChild(box)}
 return w};
R.macro=function(b){var w=el('div','mac'),bt=el('button','btn'+(b.p.variant==='outline'?' outline':''),b.p.label||'▶'),box=el('div','mout'),bw=el('div'),run=b.p.run||'click';bt.type='button';bw.style.textAlign=alignOf(b);bw.appendChild(bt);w.appendChild(bw);w.appendChild(box);
 if(EDIT){box.className='mout hint';box.textContent=FA?'کد ماکرو در پیش‌نمایش اجرا می‌شود':'Macro code runs in the preview'}
 else{if(MOUT[b.id])drawOut(box,MOUT[b.id]);bt.addEventListener('click',function(e){e.preventDefault();runMacro(b,box)});
  if((run==='load'||run==='both')&&!MAUTO[b.id]){MAUTO[b.id]=1;setTimeout(function(){var t=document.querySelector('[data-bid="'+b.id+'"] .mout');if(t)runMacro(b,t)},0)}}
 return w};
function pgList(){return(C&&C.pageList)||[]}
function pgHas(id){return pgList().some(function(x){return x.id===id})}
function pgFromHash(){var m=/^#p=([\w-]+)$/.exec(location.hash||'');return m&&pgHas(m[1])?m[1]:null}
function pgGo(id){if(!pgHas(id)||(id===PG&&!EDIT))return;PG=id;try{history.replaceState(null,'',id==='home'?location.pathname+location.search:'#p='+id)}catch(e){}render();window.scrollTo(0,0)}
function anyAuto(l){for(var i=0;i<(l||[]).length;i++){var b=l[i];if(b.type==='nav'&&b.p.auto)return true;for(var c=0;c<(b.cols||[]).length;c++)if(anyAuto(b.cols[c]))return true}return false}
function curId(){return EDIT?(C.curPage||'home'):PG}
function pageTabs(){var L=pgList();if(L.length<2||C.page.style.pageNav==='off'||anyAuto(C.page.header)||anyAuto(C.page.footer)||anyAuto(C.page.body)||(C.page.pages||[]).some(function(p){return anyAuto(p.body)}))return null;
 var n=el('nav','ap-pages'),w=el('div','wrap'),u=el('ul');n.setAttribute('aria-label',FA?'صفحه‌ها':'Pages');L.forEach(function(x){var li=el('li'),a=el('a','',x.name);a.href='#p='+x.id;if(x.id===curId()){a.className='on';a.setAttribute('aria-current','page')}li.appendChild(a);u.appendChild(li)});w.appendChild(u);n.appendChild(w);return n}
function curBody(){if(EDIT||PG==='home')return C.page.body||[];var l=C.page.pages||[];for(var i=0;i<l.length;i++)if(l[i].id===PG)return l[i].body||[];return C.page.body||[]}
R.nav=function(b){var u=el('ul'),items=[];
 if(b.p.auto)pgList().forEach(function(x){items.push([x.name,x.id==='home'?'#p=home':'#p='+x.id,x.id])});
 else String(b.p.items||'').split('\n').forEach(function(l){l=l.trim();if(!l)return;var p=l.split('|');items.push([p[0].trim(),p[1],''])});
 items.forEach(function(it){var li=el('li'),a=el('a','',it[0]);a.href=safeHref(it[1]);if(it[2]&&it[2]===curId()){a.className='on';a.setAttribute('aria-current','page')}li.appendChild(a);u.appendChild(li)});return u};
R.divider=function(){return el('hr')};
R.spacer=function(b){var d=el('div');d.style.height=Math.max(0,Math.min(400,+b.p.h||0))+'px';return d};
function fr(b,n){var r=String(b.p.ratio||'').split(/[:,\s]+/).map(Number).filter(function(x){return x>0&&isFinite(x)});if(r.length===n)return r.map(function(x){return Math.min(x,12)+'fr'}).join(' ');return 'repeat('+n+',minmax(0,1fr))'}
function addBtn(loc,slim){var x=el('button','addhere'+(slim?' slim':''),'+');x.type='button';x.title=FA?'افزودن بلوک':'Add a block';x.setAttribute('aria-label',x.title);x.addEventListener('click',function(e){e.stopPropagation();e.preventDefault();pickAdd(x,loc)});return x}
function pickAdd(btn,loc){var old=document.querySelector('.addpick');if(old){old.remove();return}var ov=el('div','addpick');
 function off(){ov.remove();document.removeEventListener('mousedown',out,true);document.removeEventListener('keydown',kd,true)}
 function out(e){if(!ov.contains(e.target)&&e.target!==btn)off()}function kd(e){if(e.key==='Escape')off()}
 (C.palette||[]).forEach(function(g){ov.appendChild(el('div','ag',g[0]));var row=el('div','ar');g[1].forEach(function(t){if(t[0]==='form'&&!LIVE)return;var bt=el('button','',t[2]+' '+t[1]);bt.type='button';bt.addEventListener('click',function(e){e.stopPropagation();off();post({dd:'add',type:t[0],parent:loc.parent,col:loc.col,region:loc.region})});row.appendChild(bt)});ov.appendChild(row)});
 document.body.appendChild(ov);var r=btn.getBoundingClientRect(),w=Math.min(360,window.innerWidth-16);var l=Math.max(8,Math.min(window.innerWidth-w-8,r.left+r.width/2-w/2));ov.style.left=l+'px';ov.style.top=(r.bottom+window.scrollY+4)+'px';
 document.addEventListener('mousedown',out,true);document.addEventListener('keydown',kd,true)}
R.columns=function(b){var n=Math.max(1,Math.min(4,+b.p.n||2));var g=el('div','grid'+(b.p.valign&&b.p.valign!=='start'?' va-'+String(b.p.valign).replace(/[^a-z]/g,''):'')+(b.p.mstack===false?' keep':''));g.style.gridTemplateColumns=fr(b,n);g.style.setProperty('--gap',(+b.p.gap||0)+'px');
 for(var i=0;i<n;i++){var c=el('div','col'+(b.p.flow==='row'?' row':'')+(b.p.panel==='card'||b.p.panel==='soft'?' p-'+b.p.panel:''));var list=(b.cols||[])[i]||[];list.forEach(function(x){var e=block(x);if(e)c.appendChild(e)});if(EDIT){dz(c,{parent:b.id,col:i});c.appendChild(addBtn({parent:b.id,col:i},list.length>0))}g.appendChild(c)}return g};
R.search=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var q=ss(b.p.source);q.qc=b.p.cols||[];
 var box=el('div','box'),i=el('input');i.type='search';i.placeholder=b.p.placeholder||'';i.value=q.q;i.setAttribute('aria-label',i.placeholder);
 var x=el('button','x','×');x.type='button';x.setAttribute('aria-label',T.close);if(q.q)box.className+=' has';
 i.addEventListener('input',function(){q.q=i.value;q.pg=1;box.classList.toggle('has',!!i.value);emit(b.p.source)});
 x.addEventListener('click',function(){i.value='';q.q='';q.pg=1;box.classList.remove('has');emit(b.p.source);i.focus()});
 box.appendChild(i);box.appendChild(x);return box};
R.filter=function(b){var s=S(b.p.source),i=s?ci(s,b.p.col):-1;if(i<0)return el('div','note',s?(FA?'ستون فیلتر را انتخاب کنید':'Pick a column to filter'):T.nodata);
 var q=ss(b.p.source),seen={},vals=[];s.rows.forEach(function(r){var v=r[i];if(v===null||v===undefined||v==='')return;v=String(v);if(!seen[v]){seen[v]=1;vals.push(v)}});
 vals.sort(function(a,c){return labelOf(s,i,a).localeCompare(labelOf(s,i,c),FA?'fa':'en',{numeric:true})});
 var w=el('div','k-filter-in',''),l=el('label','',b.p.label||b.p.col),sel=el('select');w.className='';w.style.display='flex';w.style.gap='8px';w.style.alignItems='center';w.style.flexWrap='wrap';
 var o=el('option','',T.all);o.value='';sel.appendChild(o);
 vals.slice(0,500).forEach(function(v){var o=el('option','',labelOf(s,i,v));o.value=v;sel.appendChild(o)});
 if(q.f[b.p.col]===undefined&&vals.length&&!EDIT){if(b.p.start==='last')q.f[b.p.col]=vals[Math.min(vals.length,500)-1];else if(b.p.start==='value'&&vals.indexOf(String(b.p.startValue))>=0)q.f[b.p.col]=String(b.p.startValue)}
 sel.value=q.f[b.p.col]||'';sub(b.p.source,function(){},w);sel.addEventListener('change',function(){q.f[b.p.col]=sel.value;q.pg=1;emit(b.p.source)});
 w.appendChild(l);w.appendChild(sel);return w};
function agg(vals,op){var nums=[];vals.forEach(function(v){if(isNum(v))nums.push(v)});if(!nums.length)return null;
 if(op==='sum')return nums.reduce(function(a,c){return a+c},0);if(op==='avg')return nums.reduce(function(a,c){return a+c},0)/nums.length;if(op==='min')return Math.min.apply(null,nums);if(op==='max')return Math.max.apply(null,nums);return null}
function calc(b){var s=S(b.p.source);if(!s)return null;var rows=view(b.p.source,b),op=b.p.op||'count',i=ci(s,b.p.col);
 if(op==='count')return rows.length;if(i<0)return null;
 if(op==='distinct'){var m={};rows.forEach(function(r){m[String(s.rows[r][i])]=1});return Object.keys(m).length}
 return agg(rows.map(function(r){return s.rows[r][i]}),op)}
function shownum(b,v){if(v===null||v===undefined)return '—';return (b.p.prefix||'')+(FMT?FMT.format(v):String(v))+(b.p.suffix?' '+b.p.suffix:'')}
R.stats=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var d=el('div','card'),v=el('div','v'),l=el('div','l',b.p.label||'');d.appendChild(v);d.appendChild(l);
 function draw(){v.textContent=shownum(b,calc(b))}
 draw();bind(b,draw,d);return d};
R.progress=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var d=el('div','prog'),top=el('div','pt'),lab=el('span','',b.p.label||''),val=el('b'),bar=el('div','bar'),fill=el('i');bar.appendChild(fill);top.appendChild(lab);top.appendChild(val);d.appendChild(top);d.appendChild(bar);
 function draw(){var v=calc(b),t=+b.p.target||0,pc=(v===null||!t)?0:Math.max(0,Math.min(100,v/t*100));fill.style.width=pc+'%';val.textContent=shownum(b,v)+(t?' / '+(FMT?FMT.format(t):t)+'  ('+(FMT?FMT.format(Math.round(pc)):Math.round(pc))+'%)':'')}
 draw();bind(b,draw,d);return d};
R.shape=function(b){var w=el('div','shp');var sv=(C.svgs&&C.svgs[b.id])||'';var W=Math.max(20,Math.min(1400,+b.p.width||320)),H=Math.max(8,Math.min(1000,+b.p.height||180));w.style.maxWidth=W+'px';w.style.aspectRatio=W+' / '+H;w.style.width='100%';var a=b.p.align;w.style.marginInline=a==='start'?'0 auto 0 0':a==='end'?'0 0 0 auto':'auto';if(b.p.shadow)w.style.filter='drop-shadow(0 6px 8px rgba(0,0,0,.25))';w.innerHTML=sv;return w};
R.diagram=function(b){var w=el('div','dgm');if(b.p.title)w.appendChild(el('div','ct',b.p.title));var sv=(C.svgs&&C.svgs[b.id])||'';if(!sv){w.appendChild(el('div','note',FA?'متن فلوچارت را وارد کنید':'Write the flowchart text'));return w}var box=el('div','dgb');box.style.height=Math.max(120,Math.min(900,+b.p.height||380))+'px';box.innerHTML=sv;w.appendChild(box);return w};
R.callout=function(b){var d=el('div','callout '+(b.p.tone||'info'));if(b.p.title)d.appendChild(el('b','',b.p.title));d.appendChild(el('div','',b.p.text));return d};
R.iconbox=function(b){var d=el('div','ibox');al(d,b.p.align);d.appendChild(el('div','ic',b.p.icon||'★'));d.appendChild(el('h3','',b.p.title));d.appendChild(el('p','',b.p.text));return d};
R.accordion=function(b){var w=el('div','acc');String(b.p.items||'').split('\n').forEach(function(l){l=l.trim();if(!l)return;var k=l.indexOf('|'),q=k<0?l:l.slice(0,k),a=k<0?'':l.slice(k+1),d=el('details'),sm=el('summary','',q.trim());d.appendChild(sm);d.appendChild(el('p','',a.trim()));w.appendChild(d)});return w};
R.tabs=function(b){var w=el('div','tabs'),bar=el('div','tbar'),panel=el('div','tpanel'),titles=String(b.p.titles||'').split('\n').map(function(x){return x.trim()}).filter(Boolean);
 function draw(){bar.textContent='';panel.textContent='';var cur=Math.min(TAB[b.id]||0,Math.max(0,titles.length-1));
  titles.forEach(function(t,i){var bt=el('button',i===cur?'on':'',t);bt.type='button';bt.addEventListener('click',function(e){e.stopPropagation();TAB[b.id]=i;draw()});bar.appendChild(bt)});
  ((b.cols||[])[cur]||[]).forEach(function(x){var e=block(x);if(e)panel.appendChild(e)});if(EDIT){dz(panel,{parent:b.id,col:cur});panel.appendChild(addBtn({parent:b.id,col:cur},((b.cols||[])[cur]||[]).length>0))}}
 draw();w.appendChild(bar);w.appendChild(panel);return w};
function labelOf(s,i,v){if(v===null||v===undefined||v==='')return T.empty;if(s.types&&s.types[i]==='boolean')return (v===1||v==='1'||v===true)?'✓':'—';return fmt(v,s,i)}
function groups(b,s,rows,xi,yi,op){var m={},order=[];rows.forEach(function(r){var raw=s.rows[r][xi],key=String(raw===null||raw===undefined?'':raw);if(!m[key]){m[key]={k:key,l:labelOf(s,xi,raw),v:[]};order.push(key)}m[key].v.push(yi>=0?s.rows[r][yi]:1)});
 var out=order.map(function(k){var g=m[k],v=op==='count'||yi<0?g.v.length:(op==='distinct'?Object.keys(g.v.reduce(function(a,c){a[String(c)]=1;return a},{})).length:agg(g.v,op));return{l:g.l,v:v===null?0:v,k:k}});
 if(b.p.sort==='label')out.sort(function(a,c){return a.l.localeCompare(c.l,FA?'fa':'en',{numeric:true})});else if(b.p.sort!=='none')out.sort(function(a,c){return c.v-a.v});
 var top=Math.max(2,Math.min(30,+b.p.top||10));if(out.length>top){var rest=out.slice(top-1),sum=rest.reduce(function(a,c){return a+c.v},0);out=out.slice(0,top-1);out.push({l:T.other,v:sum,k:'__other'})}return out}
var PAL0=['#2a78d6','#eb6834','#1baf7a','#eda100','#e87ba4','#008300','#6250d6','#e34948','#9aa0ad'];
function pcol(i){if(i<PAL0.length)return PAL0[i];var k=i-PAL0.length,h=(k*137.508+23)%360,t=k%3;return 'hsl('+h.toFixed(1)+' '+[68,74,60][t]+'% '+[52,40,64][t]+'%)'}
function fxCls(b){var a=b.p.anim,f=b.p.fx;return (a&&a!=='none'?' anim-'+a:'')+(f&&f!=='flat'?' fx-'+f:'')}
function svg(t,a){var e=document.createElementNS('http://www.w3.org/2000/svg',t);for(var k in a)e.setAttribute(k,a[k]);return e}
function chartOld(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var xi=ci(s,b.p.xCol);if(xi<0)return el('div','note',FA?'ستون محور را انتخاب کنید':'Pick the column to group by');
 var w=el('div','chart'+fxCls(b));if(b.p.title)w.appendChild(el('div','ct',b.p.title));var body=el('div');w.appendChild(body);
 function draw(){body.textContent='';var yi=ci(s,b.p.yCol),op=yi<0?'count':(b.p.op||'sum'),g=groups(b,s,view(b.p.source,b),xi,yi,op),H=Math.max(120,Math.min(600,+b.p.height||260)),kind=b.p.kind||'bar';
  if(!g.length){body.appendChild(el('div','empty',linkOf(b,s)&&linkOf(b,s).none?T.pickfirst:T.none));return}
  var max=Math.max.apply(null,g.map(function(x){return x.v}).concat([0])),min=Math.min.apply(null,g.map(function(x){return x.v}).concat([0]));
  if(kind==='hbar'){var h=el('div','hbars');g.forEach(function(x){var r=el('div','hb'),lb=el('span','hl',x.l),tr=el('div','ht'),f=el('i'),vl=el('b','',FMT?FMT.format(x.v):String(x.v));f.style.width=(max>0?Math.max(0,x.v/max*100):0)+'%';f.title=x.l+': '+x.v;tr.appendChild(f);r.appendChild(lb);r.appendChild(tr);r.appendChild(vl);h.appendChild(r)});body.appendChild(h)}
  else if(kind==='bar'){var v=el('div','vbars');v.style.height=H+'px';g.forEach(function(x){var c=el('div','vb'),vl=el('b','',FMT?FMT.format(x.v):String(x.v)),tr=el('div','vt'),f=el('i'),lb=el('span','vl',x.l);f.style.height=(max>0?Math.max(0,x.v/max*100):0)+'%';f.title=x.l+': '+x.v;tr.appendChild(f);c.appendChild(vl);c.appendChild(tr);c.appendChild(lb);v.appendChild(c)});body.appendChild(v)}
  else if(kind==='line'){var W=600,P=28,sv=svg('svg',{viewBox:'0 0 '+W+' '+H,width:'100%',role:'img'});sv.style.display='block';var span=(max-min)||1,n=g.length,pts=g.map(function(x,i){return[P+(n<2?(W-2*P)/2:i*(W-2*P)/(n-1)),H-P-(x.v-min)/span*(H-2*P)]});
   for(var t=0;t<=3;t++){var yy=P+t*(H-2*P)/3;sv.appendChild(svg('line',{x1:P,x2:W-P,y1:yy,y2:yy,stroke:'currentColor','stroke-opacity':'.12'}))}
   sv.appendChild(svg('polyline',{points:pts.map(function(p){return p[0]+','+p[1]}).join(' '),fill:'none',stroke:'var(--accent)','stroke-width':'2.5','stroke-linejoin':'round'}));
   pts.forEach(function(p,i){var c=svg('circle',{cx:p[0],cy:p[1],r:4,fill:'var(--accent)',stroke:'var(--surface)','stroke-width':2}),tt=svg('title',{});tt.textContent=g[i].l+': '+g[i].v;c.appendChild(tt);sv.appendChild(c);if(n<=14){var tx=svg('text',{x:p[0],y:H-8,'text-anchor':'middle','font-size':10,fill:'currentColor','fill-opacity':'.7'});tx.textContent=g[i].l.length>10?g[i].l.slice(0,9)+'…':g[i].l;sv.appendChild(tx)}});body.appendChild(sv)}
  else if(kind==='radar'){var Sz=Math.min(H+40,340),cx=Sz/2,cy=Sz/2,Rr=Sz/2-46,n3=g.length,sv3=svg('svg',{viewBox:'0 0 '+Sz+' '+Sz,width:'100%',role:'img'});sv3.style.maxHeight=Sz+'px';sv3.style.display='block';
   if(n3<3){body.appendChild(el('div','note',FA?'برای نمودار راداری دست‌کم سه دسته لازم است':'A radar chart needs at least three categories'))}
   else{var rmax=Math.max.apply(null,g.map(function(x){return Math.max(0,x.v)}).concat([1e-9]));function rp(i,f){var a=-Math.PI/2+i*2*Math.PI/n3;return[cx+Math.cos(a)*Rr*f,cy+Math.sin(a)*Rr*f]}
    [.25,.5,.75,1].forEach(function(f){sv3.appendChild(svg('polygon',{points:g.map(function(x,i){return rp(i,f).join(',')}).join(' '),fill:'none',stroke:'currentColor','stroke-opacity':'.15'}))});
    g.forEach(function(x,i){var p1=rp(i,1),p2=rp(i,1.14);sv3.appendChild(svg('line',{x1:cx,y1:cy,x2:p1[0],y2:p1[1],stroke:'currentColor','stroke-opacity':'.12'}));var tx=svg('text',{x:p2[0],y:p2[1]+4,'text-anchor':Math.abs(p2[0]-cx)<6?'middle':(p2[0]>cx?'start':'end'),'font-size':10,fill:'currentColor','fill-opacity':'.75'});tx.textContent=x.l.length>12?x.l.slice(0,11)+'…':x.l;sv3.appendChild(tx)});
    sv3.appendChild(svg('polygon',{points:g.map(function(x,i){return rp(i,Math.max(0,x.v)/rmax).join(',')}).join(' '),fill:'var(--accent)','fill-opacity':'.2',stroke:'var(--accent)','stroke-width':2.5,'stroke-linejoin':'round'}));
    g.forEach(function(x,i){var q=rp(i,Math.max(0,x.v)/rmax),c3=svg('circle',{cx:q[0],cy:q[1],r:4,fill:'var(--accent)',stroke:'var(--surface)','stroke-width':2}),t3=svg('title',{});t3.textContent=x.l+': '+x.v;c3.appendChild(t3);sv3.appendChild(c3)});body.appendChild(sv3)}}
  else if(kind==='waterfall'){var W4=600,P4=30,bars=[],run=0;g.forEach(function(x){bars.push({l:x.l,a:run,b:run+x.v,d:x.v});run+=x.v});bars.push({l:FA?'جمع':'Total',a:0,b:run,d:run,t:1});
   var lo=Math.min.apply(null,[0].concat(bars.map(function(x){return Math.min(x.a,x.b)}))),hi=Math.max.apply(null,[0].concat(bars.map(function(x){return Math.max(x.a,x.b)}))),sp=(hi-lo)||1,sv4=svg('svg',{viewBox:'0 0 '+W4+' '+H,width:'100%',role:'img'});sv4.style.display='block';
   function yy4(v){return P4+(H-2*P4)*(1-(v-lo)/sp)}var bw4=(W4-2*P4)/bars.length;sv4.appendChild(svg('line',{x1:P4,x2:W4-P4,y1:yy4(0),y2:yy4(0),stroke:'currentColor','stroke-opacity':'.3'}));
   bars.forEach(function(x,i){var top=yy4(Math.max(x.a,x.b)),hh=Math.max(2,Math.abs(yy4(x.a)-yy4(x.b))),r4=svg('rect',{x:P4+i*bw4+bw4*.18,y:top,width:bw4*.64,height:hh,rx:3,fill:x.t?'var(--text3)':(x.d>=0?'var(--accent)':'#dc2626')}),t4=svg('title',{});t4.textContent=x.l+': '+(x.t?'':(x.d>0?'+':''))+x.d;r4.appendChild(t4);sv4.appendChild(r4);
    if(bars.length<=14){var lb4=svg('text',{x:P4+i*bw4+bw4/2,y:H-8,'text-anchor':'middle','font-size':10,fill:'currentColor','fill-opacity':'.7'});lb4.textContent=x.l.length>9?x.l.slice(0,8)+'…':x.l;sv4.appendChild(lb4);var vt=svg('text',{x:P4+i*bw4+bw4/2,y:top-4,'text-anchor':'middle','font-size':10,fill:'currentColor'});vt.textContent=(x.t?'':(x.d>0?'+':''))+(FMT?FMT.format(x.d):x.d);sv4.appendChild(vt)}});body.appendChild(sv4)}
  else{var tot=g.reduce(function(a,c){return a+Math.max(0,c.v)},0)||1,S0=Math.min(H,220),R0=S0/2-6,sv2=svg('svg',{viewBox:'0 0 '+S0+' '+S0,width:S0,height:S0,role:'img'}),ang=-Math.PI/2;
   g.forEach(function(x,i){var f=Math.max(0,x.v)/tot;if(f<=0)return;var a2=ang+f*Math.PI*2,lg=f>.5?1:0,x1=S0/2+R0*Math.cos(ang),y1=S0/2+R0*Math.sin(ang),x2=S0/2+R0*Math.cos(a2),y2=S0/2+R0*Math.sin(a2),d=f>=.9999?'M'+(S0/2)+' '+(S0/2-R0)+' A'+R0+' '+R0+' 0 1 1 '+(S0/2-.01)+' '+(S0/2-R0)+' Z':'M'+S0/2+' '+S0/2+' L'+x1+' '+y1+' A'+R0+' '+R0+' 0 '+lg+' 1 '+x2+' '+y2+' Z';
    var pa=svg('path',{d:d,fill:pcol(i),stroke:'var(--surface)','stroke-width':2});tip(w,pa,function(){return x.l+': '+nf(x.v)+' ('+Math.round(f*100)+'%)'});clk(b,s,xi,pa,x.k);sv2.appendChild(pa);ang=a2});
   if(kind==='donut')sv2.appendChild(svg('circle',{cx:S0/2,cy:S0/2,r:R0*.58,fill:'var(--surface)'}));
   var wr=el('div','pie');wr.appendChild(sv2);var lg2=el('ul','lg');g.forEach(function(x,i){var li=el('li'),sw=el('i');sw.style.background=pcol(i);li.appendChild(sw);li.appendChild(document.createTextNode(x.l+'  '));li.appendChild(el('b','',Math.round(Math.max(0,x.v)/tot*100)+'%'));lg2.appendChild(li)});wr.appendChild(lg2);body.appendChild(wr)}}
 draw();bind(b,draw,w);return w}

function nf(v){return v===null||v===undefined||!isFinite(v)?'':(FMT?FMT.format(v):String(v))}
function cf(v,m){var a=Math.abs(v);if(m==='full'||a<1000)return nf(v);if(a>=1e9)return nf(v/1e9)+'B';if(a>=1e6)return nf(v/1e6)+'M';return nf(v/1e3)+'K'}
function nice(lo,hi,n){if(hi===lo){hi=lo+1}var sp=hi-lo,st=Math.pow(10,Math.floor(Math.log(sp/n)/Math.LN10)),m=sp/n/st,u=m<1.5?1:m<3?2:m<7?5:10;st*=u;var a=Math.floor(lo/st)*st,z=Math.ceil(hi/st)*st,t=[];for(var v=a;v<=z+st/2;v+=st)t.push(Math.round(v/st)*st);return{lo:a,hi:z,t:t}}
function tip(w,node,fn){node.addEventListener('mousemove',function(e){var t=w.__tip;if(!t){t=el('div','ctip');w.appendChild(t);w.__tip=t}t.textContent='';String(fn()).split('\n').forEach(function(l,i){t.appendChild(el(i?'div':'b','',l))});var r=w.getBoundingClientRect();t.style.display='block';var x=e.clientX-r.left+12,y=e.clientY-r.top+12;t.style.left=Math.max(0,Math.min(x,r.width-t.offsetWidth-4))+'px';t.style.top=Math.max(0,y)+'px'});node.addEventListener('mouseleave',function(){if(w.__tip)w.__tip.style.display='none'})}
function clk(b,s,xi,node,key){if(b.p.click!=='filter'||EDIT||key==='__other')return;node.style.cursor='pointer';node.addEventListener('click',function(){var q=ss(b.p.source),c=s.cols[xi];if(q.f[c]===key)delete q.f[c];else q.f[c]=key;q.pg=1;emit(b.p.source)})}
function gseries(b,s,xi){var q=ss(b.p.source),c=s.cols[xi],keep=q.f[c],own=b.p.click==='filter'&&!EDIT;if(own)delete q.f[c];var rows=view(b.p.source,b);if(own&&keep!==undefined)q.f[c]=keep;
 var ycols=[b.p.yCol].concat(b.p.yCols||[]).filter(function(x,i,a){return x&&ci(s,x)>=0&&a.indexOf(x)===i}),sc=ci(s,b.p.seriesCol||''),op=b.p.op||'sum',names=[],spec=[];
 if(sc>=0&&ycols.length<=1){var seen={},tot={};rows.forEach(function(r){var k=String(s.rows[r][sc]===null?'':s.rows[r][sc]);if(!seen[k]){seen[k]=1;names.push(k)}});names=names.slice(0,8);names.forEach(function(k){spec.push({n:labelOf(s,sc,k),f:function(r){return String(s.rows[r][sc]===null?'':s.rows[r][sc])===k},y:ci(s,ycols[0]||'')})})}
 else if(ycols.length){ycols.forEach(function(y){spec.push({n:y,f:function(){return true},y:ci(s,y)})})}
 else spec.push({n:FA?'تعداد':'Count',f:function(){return true},y:-1});
 var cats={},order=[];rows.forEach(function(r){var raw=s.rows[r][xi],k=String(raw===null||raw===undefined?'':raw);if(!cats[k]){cats[k]={k:k,l:labelOf(s,xi,raw),rows:[]};order.push(k)}cats[k].rows.push(r)});
 order.forEach(function(k){var c=cats[k];c.v=spec.map(function(sp){var rr=c.rows.filter(sp.f);if(!rr.length)return 0;if(sp.y<0||op==='count')return rr.length;var vals=rr.map(function(r){return s.rows[r][sp.y]});if(op==='distinct')return Object.keys(vals.reduce(function(a,x){a[String(x)]=1;return a},{})).length;var a=agg(vals,op);return a===null?0:a});c.t=c.v.reduce(function(a,x){return a+Math.max(0,x)},0)});
 var out=order.map(function(k){return cats[k]});
 if(b.p.sort==='label')out.sort(function(a,c){return a.l.localeCompare(c.l,FA?'fa':'en',{numeric:true})});else if(b.p.sort!=='none')out.sort(function(a,c){return c.t-a.t});
 var top=Math.max(2,Math.min(30,+b.p.top||10));if(out.length>top){var rest=out.slice(top-1),sum=spec.map(function(_,j){return rest.reduce(function(a,c){return a+c.v[j]},0)});out=out.slice(0,top-1);out.push({k:'__other',l:T.other,v:sum,t:sum.reduce(function(a,x){return a+Math.max(0,x)},0)})}
 return{cats:out,series:spec.map(function(x){return x.n}),sel:own?keep:undefined}}
function chartXY(b,s,xi,kind){var w=el('div','chart'+fxCls(b));if(b.p.title)w.appendChild(el('div','ct',b.p.title));var body=el('div');w.appendChild(body);var hid={};
 function draw(){body.textContent='';var d=gseries(b,s,xi);if(!d.cats.length){body.appendChild(el('div','empty',linkOf(b,s)&&linkOf(b,s).none?T.pickfirst:T.none));return}
  var ns=d.series.length,H=Math.max(120,Math.min(600,+b.p.height||260)),hz=kind==='hbar',st=b.p.stack==='stack'||b.p.stack==='percent',pc=b.p.stack==='percent',area=kind==='area',ln=kind==='line'||area,vis=[];d.series.forEach(function(_,j){if(!hid[j])vis.push(j)});
  var multi=b.p.colors==='multi'&&ns===1,col=function(j,i){return ns===1&&!multi?'var(--accent)':pcol(multi?i:j)};
  var vals=d.cats.map(function(c){var tot=c.v.reduce(function(a,x,j){return a+(hid[j]?0:Math.max(0,x))},0)||1;return c.v.map(function(x,j){return hid[j]?0:(pc?x/tot*100:x)})});
  var lo=0,hi=0;vals.forEach(function(r){if(st){var pos=0,neg=0;r.forEach(function(x){if(x>=0)pos+=x;else neg+=x});hi=Math.max(hi,pos);lo=Math.min(lo,neg)}else r.forEach(function(x){hi=Math.max(hi,x);lo=Math.min(lo,x)})});
  if(pc){lo=0;hi=100}var g=+b.p.goal;if(isFinite(g)&&g){hi=Math.max(hi,g);lo=Math.min(lo,g)}var sc=nice(lo,hi,hz?4:5),fm=b.p.fmt||'auto';
  var W=640,mxl=0;if(hz)d.cats.forEach(function(c){mxl=Math.max(mxl,Math.min(16,c.l.length))});var L=hz?Math.max(60,Math.min(130,mxl*6.4+10)):Math.max(36,sc.t.reduce(function(a,t){return Math.max(a,(cf(t,fm).length)*6.2+10)},0)),R=14,Tp=14,B=hz?24:30;if(hz)H=Math.max(H,d.cats.length*(ns>1&&!st?ns*14+10:26)+Tp+B);
  var pw=W-L-R,ph=H-Tp-B,n=d.cats.length,sv=svg('svg',{viewBox:'0 0 '+W+' '+H,width:'100%',role:'img'});sv.style.display='block';sv.style.overflow='visible';
  function vx(v){return L+(v-sc.lo)/(sc.hi-sc.lo)*pw}function vy(v){return Tp+ph-(v-sc.lo)/(sc.hi-sc.lo)*ph}
  function gl(x1,y1,x2,y2,z){sv.appendChild(svg('line',{x1:x1,y1:y1,x2:x2,y2:y2,stroke:'currentColor','stroke-opacity':z?'.35':'.1'}))}
  function tx(x,y,t,an,sz){var e=svg('text',{x:x,y:y,'text-anchor':an,'font-size':sz||10,fill:'currentColor','fill-opacity':'.7'});e.textContent=t;sv.appendChild(e);return e}
  sc.t.forEach(function(t){if(hz){var x=vx(t);gl(x,Tp,x,Tp+ph,t===0);tx(x,H-8,cf(t,fm)+(pc?'%':''),'middle')}else{var y=vy(t);gl(L,y,L+pw,y,t===0);tx(L-6,y+3.5,cf(t,fm)+(pc?'%':''),'end')}});
  var skip=hz?1:Math.max(1,Math.ceil(n*46/pw)),bw=(hz?ph:pw)/n;
  function pos(i){return (hz?Tp:L)+i*bw}
  function lab(i,c){if(i%skip)return;var t=c.l.length>(hz?18:11)?c.l.slice(0,(hz?17:10))+'…':c.l;if(hz)tx(L-6,pos(i)+bw/2+3.5,t,'end');else tx(pos(i)+bw/2,H-10,t,'middle')}
  function cur(c){return d.sel!==undefined&&c.k!==d.sel}
  function info(c,i){return c.l+'\n'+d.series.map(function(nm,j){return (ns>1?nm+': ':'')+nf(c.v[j])+(pc?' ('+Math.round(vals[i][j])+'%)':'')}).join('\n')}
  if(!ln){d.cats.forEach(function(c,i){lab(i,c);var gw=bw*.72,off=(bw-gw)/2,base=0,nb=st?1:vis.length||1,k=0;var grp=svg('g',{});grp.style.opacity=cur(c)?'.35':'1';
   d.series.forEach(function(nm,j){if(hid[j])return;var v=vals[i][j],a,z;if(st){a=v>=0?base:base;z=a+v;base=z}else{a=0;z=v}var bi=st?0:k++,sw=gw/nb,o=off+bi*sw,r;
    if(hz){var x0=vx(Math.min(a,z)),x1=vx(Math.max(a,z));r=svg('rect',{x:x0,y:pos(i)+o,width:Math.max(1,x1-x0),height:Math.max(1,sw-(nb>1?2:0)),rx:2,fill:col(j,i)})}
    else{var y0=vy(Math.max(a,z)),y1=vy(Math.min(a,z));r=svg('rect',{x:pos(i)+o,y:y0,width:Math.max(1,sw-(nb>1?2:0)),height:Math.max(1,y1-y0),rx:2,fill:col(j,i)})}
    tip(w,r,function(){return info(c,i)});clk(b,s,xi,r,c.k);grp.appendChild(r);
    if(b.p.labels&&st&&n*vis.length<=40&&v!==0){var seg0=Math.abs(v)/(sc.hi-sc.lo)*(hz?pw:ph);if(seg0>(hz?26:15)){var ls=hz?tx((vx(a)+vx(z))/2,pos(i)+o+sw/2+3.5,cf(v,fm),'middle'):tx(pos(i)+o+sw/2,(vy(a)+vy(z))/2+3.5,cf(v,fm),'middle');ls.setAttribute('fill','#fff');ls.setAttribute('fill-opacity','1');grp.appendChild(ls)}}else if(b.p.labels&&n*nb<=24&&v!==0){var lt=hz?tx(vx(z)+(v>=0?4:-4),pos(i)+o+sw/2+3.5,cf(v,fm),v>=0?'start':'end'):tx(pos(i)+o+sw/2,v>=0?vy(z)-4:vy(z)+12,cf(v,fm),'middle');lt.setAttribute('fill-opacity','.9');grp.appendChild(lt)}});sv.appendChild(grp)})}
  else{d.cats.forEach(function(c,i){lab(i,c)});var acc=d.cats.map(function(){return 0});
   d.series.forEach(function(nm,j){if(hid[j])return;var pts=d.cats.map(function(c,i){var v=vals[i][j],b0=st?acc[i]:0;if(st)acc[i]+=v;return{x:L+(n<2?pw/2:i*pw/(n-1)),y:vy(st?acc[i]:v),y0:vy(b0),v:v}});
    var dd='';if(b.p.smooth&&pts.length>2){dd='M'+pts[0].x+' '+pts[0].y;for(var k=0;k<pts.length-1;k++){var p0=pts[Math.max(0,k-1)],p1=pts[k],p2=pts[k+1],p3=pts[Math.min(pts.length-1,k+2)];dd+=' C'+(p1.x+(p2.x-p0.x)/6)+' '+(p1.y+(p2.y-p0.y)/6)+' '+(p2.x-(p3.x-p1.x)/6)+' '+(p2.y-(p3.y-p1.y)/6)+' '+p2.x+' '+p2.y}}else dd='M'+pts.map(function(p){return p.x+' '+p.y}).join(' L');
    var c0=col(j,0);if(area){var back=st?pts.slice().reverse().map(function(p){return 'L'+p.x+' '+p.y0}).join(' '):'L'+pts[pts.length-1].x+' '+vy(0)+' L'+pts[0].x+' '+vy(0);sv.appendChild(svg('path',{d:dd+' '+back+' Z',fill:c0,'fill-opacity':st?'.55':'.18',stroke:'none'}))}
    sv.appendChild(svg('path',{d:dd,fill:'none',stroke:c0,'stroke-width':2.5,'stroke-linejoin':'round','stroke-linecap':'round'}));
    pts.forEach(function(p,i){var c=d.cats[i],dot=svg('circle',{cx:p.x,cy:p.y,r:n>40?0:4,fill:c0,stroke:'var(--surface)','stroke-width':2}),hit=svg('circle',{cx:p.x,cy:p.y,r:11,fill:'transparent'});tip(w,hit,function(){return info(c,i)});clk(b,s,xi,hit,c.k);sv.appendChild(dot);sv.appendChild(hit);if(b.p.labels&&n<=24){var t=tx(p.x,p.y-8,cf(p.v,fm),'middle');t.setAttribute('fill-opacity','.9')}})})}
  if(isFinite(g)&&g){var gp=hz?vx(g):vy(g);sv.appendChild(svg('line',hz?{x1:gp,x2:gp,y1:Tp,y2:Tp+ph,stroke:'#dc2626','stroke-dasharray':'5 4','stroke-width':1.5}:{x1:L,x2:L+pw,y1:gp,y2:gp,stroke:'#dc2626','stroke-dasharray':'5 4','stroke-width':1.5}));var gt=hz?tx(gp+3,Tp+10,cf(g,fm),'start'):tx(L+pw,gp-4,cf(g,fm),'end');gt.setAttribute('fill','#dc2626');gt.setAttribute('fill-opacity','1')}
  body.appendChild(sv);
  if(ns>1&&b.p.legend!==false){var lg=el('ul','lg h');d.series.forEach(function(nm,j){var li=el('li',hid[j]?'off':''),sw=el('i');sw.style.background=col(j,0);li.appendChild(sw);li.appendChild(document.createTextNode(nm));li.title=FA?'نمایش/پنهان':'Show / hide';li.addEventListener('click',function(){if(!hid[j]&&vis.length<2)return;hid[j]=!hid[j];draw()});lg.appendChild(li)});body.appendChild(lg)}}
 draw();bind(b,draw,w);return w}
R.chart=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var xi=ci(s,b.p.xCol);if(xi<0)return el('div','note',FA?'ستون محور را انتخاب کنید':'Pick the column to group by');
 var k=b.p.kind||'bar';if(k==='hbar'||k==='bar'||k==='line'||k==='area')return chartXY(b,s,xi,k);return chartOld(b)};
function shrink(fl,cb){var u=URL.createObjectURL(fl),im=new Image();im.onload=function(){try{var k=Math.min(1,320/Math.max(im.naturalWidth,im.naturalHeight,1)),w=Math.max(1,Math.round(im.naturalWidth*k)),h=Math.max(1,Math.round(im.naturalHeight*k)),cv=document.createElement('canvas');cv.width=w;cv.height=h;var cx=cv.getContext('2d'),al=/png|gif|webp/i.test(fl.type);if(!al){cx.fillStyle='#fff';cx.fillRect(0,0,w,h)}cx.drawImage(im,0,0,w,h);URL.revokeObjectURL(u);cb(cv.toDataURL(al?'image/png':'image/jpeg',0.82))}catch(e){cb('')}};im.onerror=function(){cb('')};im.src=u}
function vnode(s,i,v){if(s.types&&s.types[i]==='image'){var sv=String(v||'');if(IMG.test(sv)){var g=el('img','pic');g.src=sv;g.alt='';return g}return document.createTextNode('')}return document.createTextNode(fmt(v,s,i))}
R.detail=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var w=el('div','detail');
 function draw(){w.textContent='';var q=ss(b.p.source),r=q.sel;if(r===null||r===undefined||!s.rows[r]){w.appendChild(el('div','empty',b.p.emptyText||''));return}
  if(b.p.title)w.appendChild(el('h3','',b.p.title));var dl=el('dl');((b.p.cols&&b.p.cols.length)?b.p.cols:s.cols).forEach(function(c){var i=ci(s,c);if(i<0)return;dl.appendChild(el('dt','',c));var dd=el('dd');dd.appendChild(vnode(s,i,s.rows[r][i]));dl.appendChild(dd)});w.appendChild(dl)}
 draw();sub(b.p.source,draw,w);return w};
R.kanban=function(b){var s=S(b.p.source),gi=s?ci(s,b.p.groupCol):-1;if(!s)return el('div','note',T.nodata);if(gi<0)return el('div','note',FA?'ستون گروه‌بندی را انتخاب کنید':'Pick the column that makes the lanes');
 var w=el('div','kan');
 function draw(){w.textContent='';var rows=view(b.p.source,b),lanes=[],idx={},ti=ci(s,b.p.titleCol),su=ci(s,b.p.subtitleCol);if(ti<0)ti=gi===0?(s.cols.length>1?1:0):0;
  rows.forEach(function(r){var raw=s.rows[r][gi],k=String(raw===null||raw===undefined?'':raw);if(idx[k]===undefined){if(lanes.length>=12)k='__other';if(idx[k]===undefined){idx[k]=lanes.length;lanes.push({k:k==='__other'?'':k,l:k==='__other'?T.other:labelOf(s,gi,raw),rows:[]})}}lanes[idx[k]].rows.push(r)});
  if(!lanes.length){var lk=linkOf(b,s);w.appendChild(el('div','empty',lk&&lk.none?T.pickfirst:T.none));return}
  lanes.forEach(function(ln,li){var col=el('div','lane'),hd=el('div','lh');hd.appendChild(el('b','',ln.l));hd.appendChild(el('span','',fmt(ln.rows.length)));col.appendChild(hd);
   ln.rows.slice(0,100).forEach(function(r){var cd=el('div','kc'+(ss(b.p.source).sel===r?' on':''));cd.appendChild(el('div','t',fmt(s.rows[r][ti],s,ti)));if(su>=0)cd.appendChild(el('div','s',fmt(s.rows[r][su],s,su)));
    var mc=(b.p.cols||[]).filter(function(c){var i=ci(s,c);return i>=0&&i!==ti&&i!==su&&i!==gi});if(mc.length){var m=el('div','m');mc.forEach(function(c){var i=ci(s,c);m.appendChild(el('span','',c+': '+fmt(s.rows[r][i],s,i)))});cd.appendChild(m)}
    if(LIVE&&b.p.movable){var mv=el('div','mv');[[-1,FA?'›':'‹'],[1,FA?'‹':'›']].forEach(function(d){var tgt=lanes[li+d[0]];if(!tgt)return;var bt=el('button','',d[1]);bt.type='button';bt.title=T.move+': '+tgt.l;bt.addEventListener('click',function(e){e.stopPropagation();host({dd:'update',source:b.p.source,row:r,col:b.p.groupCol,value:tgt.k})});mv.appendChild(bt)});cd.appendChild(mv)}
    cd.addEventListener('click',function(){ss(b.p.source).sel=r;emit(b.p.source);if(b.p.detail!=='none')detail(b,s,r)});col.appendChild(cd)});
   if(ln.rows.length>100)col.appendChild(el('div','note','+'+(ln.rows.length-100)));w.appendChild(col)})}
 draw();bind(b,draw,w);return w};
function modal(title,body,bar){var ov=el('div','ov'),d=el('div','dlg');d.setAttribute('role','dialog');if(title)d.appendChild(el('h2','',title));d.appendChild(body);var br=el('div','bar');if(bar)bar(br);var cl=el('button','btn outline',T.close);cl.type='button';br.appendChild(cl);d.appendChild(br);ov.appendChild(d);
 function off(){document.removeEventListener('keydown',kd);if(ov.parentNode)ov.parentNode.removeChild(ov)}
 function kd(e){if(e.key==='Escape')off()}
 cl.addEventListener('click',off);ov.addEventListener('click',function(e){if(e.target===ov)off()});document.addEventListener('keydown',kd);document.body.appendChild(ov);cl.focus();return off}
/* One input of the edit dialog; images are left to the table itself. */
function editor(s,i,v,col){var ty=(s.types&&s.types[i])||'text';if(ty==='image')return null;var was=v===null||v===undefined?'':String(v),inp,get=function(){return inp.value};
 if(s.look&&s.look[col]){inp=el('select');var o0=el('option','','—');o0.value='';inp.appendChild(o0);s.look[col].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];inp.appendChild(o)});inp.value=was}
 else if(ty==='boolean'){inp=el('input');inp.type='checkbox';var on=v===true||v===1||was==='1'||was==='true',first=on;inp.checked=on;get=function(){return inp.checked===first?was:(inp.checked?'1':'0')}}
 else{inp=el('input');inp.type='text';if(ty==='integer'||ty==='real'){inp.inputMode='decimal';inp.dir='ltr'}inp.value=was}
 inp.className='in';inp.setAttribute('aria-label',col);return{col:col,inp:inp,was:was,get:get}}
function detail(b,s,r){if(EDIT)return;var body,title=null;
 var editable=(LIVE&&b.p.editCols)||[],fields=[],msg=el('div','msg'),save=null;
 var ti=ci(s,b.p.titleCol);if(ti<0)ti=0;title=fmt(s.rows[r][ti],s,ti);
 if(b.p.detail==='form'&&C.det&&C.det[b.id]&&C.det[b.id][r]!==undefined){body=el('div','formdoc');body.innerHTML=C.det[b.id][r];title=null}
 else{body=el('dl');var cols=(b.p.detailCols&&b.p.detailCols.length)?b.p.detailCols:s.cols;cols.forEach(function(c){var i=ci(s,c);if(i<0)return;body.appendChild(el('dt','',c));var dd2=el('dd');var x=editable.indexOf(c)>=0?editor(s,i,s.rows[r][i],c):null;if(x){fields.push(x);dd2.appendChild(x.inp)}else dd2.appendChild(vnode(s,i,s.rows[r][i]));body.appendChild(dd2)})}
 var holder=body;if(editable.length){holder=el('div');holder.appendChild(body);holder.appendChild(msg)}
 var off=modal(title,holder,function(br){if(fields.length){save=el('button','btn',T.save);save.type='button';var force=false;
   fields.forEach(function(f){f.inp.addEventListener('input',function(){force=false;msg.textContent=''});f.inp.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();save.click()}})});
   save.addEventListener('click',function(){var values={},before={};fields.forEach(function(f){values[f.col]=f.get();before[f.col]=f.was});save.disabled=true;
    host({dd:'edit',source:b.p.source,row:r,values:values,before:before,force:force}).then(function(res){save.disabled=false;if(res.ok){off();return}force=!!res.warn;msg.className=res.warn?'msg warn':'msg err';msg.textContent=res.warn?T.warn+res.error+' '+T.again:(res.error||'Error')})});br.appendChild(save)}
  if(LIVE&&b.p.canDelete){var d=el('button','btn danger',T.del),armed=false;d.type='button';d.addEventListener('click',function(){if(!armed){armed=true;d.textContent=T.sure;d.classList.add('sure');return}d.disabled=true;host({dd:'delete',source:b.p.source,row:r}).then(function(){var ov=document.querySelector('.ov');if(ov&&ov.parentNode)ov.parentNode.removeChild(ov)})});br.appendChild(d)}});
 if(fields.length){fields[0].inp.focus();if(fields[0].inp.select)fields[0].inp.select()}}
function csvOf(s,rows,cols){var q=function(v){v=v===null||v===undefined?'':String(v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};var out=[cols.map(q).join(',')];rows.forEach(function(r){out.push(cols.map(function(c){var i=ci(s,c);return q(i<0?'':fmt(s.rows[r][i],s,i))}).join(','))});return '\ufeff'+out.join('\r\n')}
function badge(txt){var h=0;for(var i=0;i<txt.length;i++)h=(h*31+txt.charCodeAt(i))%360;var e=el('span','badge',txt);e.style.background='hsl('+h+' 70% 45% / .16)';e.style.color='hsl('+h+' 60% 32%)';return e}
R.records=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);var q=ss(b.p.source),box=el('div'),sortC=b.p.sortCol||'',sortD=b.p.sortDir==='desc'?'desc':'asc',bc=b.p.badgeCols||[];
 function cell(c,r){var i=ci(s,c);if(i<0)return document.createTextNode('');if(s.types&&s.types[i]==='image')return vnode(s,i,s.rows[r][i]);var t=fmt(s.rows[r][i],s,i);if(t&&bc.indexOf(c)>=0)return badge(t);return document.createTextNode(t)}
 function draw(){box.textContent='';var rows=view(b.p.source,b),lk=linkOf(b,s);
  var sc=ci(s,sortC)>=0?sortC:'',sd=sortD;
  if(sc){var si=ci(s,sc),k=sd==='desc'?-1:1;rows.sort(function(a,c){var x=s.rows[a][si],y=s.rows[c][si];if(x===y)return 0;if(x===null||x===undefined||x==='')return 1;if(y===null||y===undefined||y==='')return -1;if(isNum(x)&&isNum(y))return (x-y)*k;return fmt(x,s,si).localeCompare(fmt(y,s,si),FA?'fa':'en',{numeric:true})*k})}
  var total=rows.length,ps=Math.max(1,+b.p.pageSize||25),pages=Math.max(1,Math.ceil(total/ps));if(q.pg>pages)q.pg=pages;
  var shown=(b.p.cols&&b.p.cols.length)?b.p.cols:s.cols,top=el('div','cnt');top.appendChild(el('span','',fmt(total)+' '+T.of+' '+fmt(s.rows.length)+' '+T.rec));
  if(b.p.canExport&&total&&!EDIT){var ex=el('button','csv',T.csv);ex.type='button';ex.addEventListener('click',function(){try{var bl=new Blob([csvOf(s,rows,shown)],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download=((b.p.title||s.name||'data')+'.csv');document.body.appendChild(a);a.click();setTimeout(function(){document.body.removeChild(a)},100)}catch(e){}});top.appendChild(ex)}
  box.appendChild(top);
  if(!total){box.appendChild(el('div','empty',lk&&lk.none?T.pickfirst:T.none));return}
  var slice=rows.slice((q.pg-1)*ps,q.pg*ps),lay=b.p.layout||'table',canClick=b.p.detail&&b.p.detail!=='none';
  function pickRow(r){q.sel=r;emit(b.p.source);if(b.p.detail==='fields'||b.p.detail==='form')detail(b,s,r)}
  if(lay==='table'){var w=el('div','tbl'),t=el('table'),th=el('thead'),tr=el('tr');
   shown.forEach(function(c){var h=el('th','',c+(sc===c?(sd==='desc'?' ▼':' ▲'):''));h.addEventListener('click',function(){if(sortC===c)sortD=sortD==='asc'?'desc':'asc';else{sortC=c;sortD='asc'}draw()});tr.appendChild(h)});th.appendChild(tr);t.appendChild(th);
   var tb=el('tbody');slice.forEach(function(r){var row=el('tr',(canClick?'click':'')+(q.sel===r?' on':''));shown.forEach(function(c){var td=el('td');td.appendChild(cell(c,r));row.appendChild(td)});if(canClick)row.addEventListener('click',function(){pickRow(r)});tb.appendChild(row)});t.appendChild(tb);w.appendChild(t);box.appendChild(w)}
  else{var wrap=el('div',lay==='list'?'list':(lay==='gallery'?'cards gal':'cards')),ti=ci(s,b.p.titleCol),su=ci(s,b.p.subtitleCol),im=ci(s,b.p.imageCol);if(im<0&&s.types)im=s.types.indexOf('image');if(ti<0)ti=0;
   slice.forEach(function(r){var it=el(canClick?'button':'div','item'+(canClick?' click':'')+(q.sel===r?' on':''));if(canClick){it.type='button';it.addEventListener('click',function(){pickRow(r)})}
    var iv=im>=0?String(s.rows[r][im]||''):'';if(IMG.test(iv)||(/^https?:\/\//i.test(iv)&&!C.offline)){var g=el('img',lay==='gallery'?'gimg':'');g.src=iv;g.alt='';it.appendChild(g)}else if(lay==='gallery')it.appendChild(el('div','gimg ph',fmt(s.rows[r][ti],s,ti).slice(0,1)));
    var tx=el('div');tx.appendChild(el('div','t',fmt(s.rows[r][ti],s,ti)));if(su>=0)tx.appendChild(el('div','s',fmt(s.rows[r][su],s,su)));
    var mc=(b.p.cols||[]).filter(function(c){return ci(s,c)>=0&&ci(s,c)!==ti&&ci(s,c)!==su});if(mc.length){var m=el('div','m');mc.forEach(function(c){var sp=el('span');sp.appendChild(el('b','',c+': '));sp.appendChild(cell(c,r));m.appendChild(sp)});tx.appendChild(m)}
    it.appendChild(tx);wrap.appendChild(it)});box.appendChild(wrap)}
  if(pages>1){var pg=el('div','pager'),pv=el('button','',T.prev),nx=el('button','',T.next);pv.type=nx.type='button';pv.disabled=q.pg<=1;nx.disabled=q.pg>=pages;
   pv.addEventListener('click',function(){q.pg--;draw()});nx.addEventListener('click',function(){q.pg++;draw()});pg.appendChild(pv);pg.appendChild(el('span','',fmt(q.pg)+' / '+fmt(pages)));pg.appendChild(nx);box.appendChild(pg)}}
 draw();bind(b,draw,box);return box};
R.form=function(b){var s=S(b.p.source);if(!s)return el('div','note',T.nodata);
 if(!LIVE)return EDIT?el('div','note',T.liveonly):null;
 var wrap=el('div','frm'),cols=(b.p.cols&&b.p.cols.length)?b.p.cols:s.cols,inputs=[],req=b.p.required||[],size=b.p.stepSize>0?Math.floor(b.p.stepSize):0,pages=[];
 function pageEl(n){while(pages.length<=n){var d=el('div','stp');if(pages.length)d.style.display='none';wrap.appendChild(d);pages.push(d)}return pages[n]}
 if(b.p.title)wrap.appendChild(el('h3','',b.p.title));
 cols.forEach(function(c,n){var i=ci(s,c);if(i<0)return;var ty=(s.types&&s.types[i])||'text',f=el('label','fld'),inp,isReq=req.indexOf(c)>=0;f.appendChild(el('span','',c+(isReq?' *':'')));if(s.notes&&s.notes[c])f.appendChild(el('small','hint',s.notes[c]));
  if(s.look&&s.look[c]){inp=el('select');var o0=el('option','','—');o0.value='';inp.appendChild(o0);s.look[c].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];inp.appendChild(o)})}
  else if(ty==='boolean'){inp=el('input');inp.type='checkbox'}
  else if(ty==='image'){inp=el('input');inp.type='file';inp.accept='image/*';inp.className='imgin';var pv=el('img','pic');pv.style.display='none';inp.addEventListener('change',function(){var fl=inp.files&&inp.files[0];inp.dd='';pv.style.display='none';if(!fl)return;shrink(fl,function(u){inp.dd=u||'';if(u){pv.src=u;pv.style.display=''}})});f.appendChild(pv)}
  else{inp=el('input');inp.type=ty==='integer'||ty==='real'?'number':'text';if(ty==='date')inp.placeholder='YYYY-MM-DD';if(ty==='jdate')inp.placeholder=FA?'مثلاً 1405/01/31':'e.g. 1405/01/31';if(ty==='real')inp.step='any';if(ty==='integer')inp.step='1';
   if(ty==='text'&&s.masks&&s.masks[c]){var mk=s.masks[c];inp.placeholder=mk.e;inp.dir='ltr';inp.addEventListener('input',function(){var f2=ddMask(mk.m,inp.value);if(f2!==inp.value)inp.value=f2})}
   if(ty==='integer'&&IDLIKE.test(c)){var mx=0;s.rows.forEach(function(r){if(isNum(r[i])&&r[i]>mx)mx=r[i]});inp.value=String(Math.floor(mx)+1)}
   else if(ty==='text'){var seen={},vals=[];s.rows.forEach(function(r){var v=r[i];if(v===null||v===undefined||v==='')return;v=String(v);if(!seen[v]){seen[v]=1;vals.push(v)}});if(vals.length>1&&vals.length<=40){var dl=el('datalist');dl.id='dl-'+b.id+'-'+n;vals.sort().forEach(function(v){var o=el('option');o.value=v;dl.appendChild(o)});inp.setAttribute('list',dl.id);f.appendChild(dl)}}}
  f.appendChild(inp);inp.addEventListener('input',function(){f.classList.remove('bad');pend=false});var pgn=size?Math.floor(inputs.length/size):0;(size?pageEl(pgn):wrap).appendChild(f);inputs.push([i,inp,ty,c,isReq,f,pgn])});
 var act=el('div','act'),sb=el('button','btn',b.p.submitLabel||'OK'),msg=el('span','msg'),bk=null,nx=null,sn=null,cur=0,pend=false;sb.type='button';
 if(pages.length>1){bk=el('button','btn ghost',T.prev);nx=el('button','btn',T.next);bk.type=nx.type='button';sn=el('span','stepno');act.appendChild(sn);act.appendChild(bk);act.appendChild(nx)}
 act.appendChild(sb);act.appendChild(msg);wrap.appendChild(act);
 function show(n){if(!bk)return;cur=n;pages.forEach(function(d,k){d.style.display=k===n?'':'none'});bk.style.display=n>0?'':'none';nx.style.display=n<pages.length-1?'':'none';sb.style.display=n===pages.length-1?'':'none';sn.textContent=T.step+' '+fmt(n+1)+' '+T.of+' '+fmt(pages.length)}
 show(0);
 function val(p){return p[2]==='boolean'&&p[1].type==='checkbox'?(p[1].checked?'1':''):(p[2]==='image'?(p[1].dd||''):p[1].value)}
 function need(list){inputs.forEach(function(p){p[5].classList.remove('bad')});msg.className='msg err';msg.textContent=T.req+list.map(function(p){return p[3]}).join('، ');list.forEach(function(p){p[5].classList.add('bad')});show(list[0][6]);list[0][1].focus()}
 if(bk){bk.addEventListener('click',function(){msg.textContent='';show(cur-1)});nx.addEventListener('click',function(){var m=inputs.filter(function(p){return p[6]===cur&&p[4]&&String(val(p)).trim()===''});if(m.length){need(m);return}msg.textContent='';msg.className='msg';show(cur+1)})}
 function go(){var vals=s.cols.map(function(){return ''}),miss=[];inputs.forEach(function(p){var v=val(p);vals[p[0]]=v;if(p[4]&&String(v).trim()==='')miss.push(p)});
  msg.textContent='';msg.className='msg';inputs.forEach(function(p){p[5].classList.remove('bad')});
  if(miss.length){need(miss);return}
  sb.disabled=true;delete FL[b.id];
  host({dd:'insert',source:b.p.source,values:vals,force:pend}).then(function(r){sb.disabled=false;if(r.ok){pend=false;show(0);msg.className='msg ok';msg.textContent=b.p.successText||'OK';FL[b.id]=msg.textContent;inputs.forEach(function(p){if(p[1].type==='checkbox')p[1].checked=false;else if(!(p[2]==='integer'&&IDLIKE.test(p[3]))){p[1].value='';if(p[2]==='image'){p[1].dd='';var pi=p[1].parentNode&&p[1].parentNode.querySelector('img.pic');if(pi)pi.style.display='none'}}})}else{pend=!!r.warn;msg.className=r.warn?'msg warn':'msg err';msg.textContent=r.warn?T.warn+r.error+' '+T.again:(r.error||'Error');var first=null;inputs.forEach(function(p){if(r.fields&&r.fields.indexOf(p[3])>=0){p[5].classList.add('bad');if(!first)first=p;}});if(first&&!r.warn){show(first[6]);first[1].focus()}}})}
 if(FL[b.id]){msg.className='msg ok';msg.textContent=FL[b.id]}
 sb.addEventListener('click',go);wrap.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target&&e.target.tagName==='INPUT'){e.preventDefault();if(nx&&cur<pages.length-1)nx.click();else go()}});
 return wrap};
function enhSel(sel){if(sel.__dd||sel.closest('.dd-pop'))return;sel.__dd=1;var w=el('span','dd-sel');sel.parentNode.insertBefore(w,sel);w.appendChild(sel);
 var b=el('button');b.type='button';w.appendChild(b);function lab(){var o=sel.options[sel.selectedIndex];b.textContent=o?o.textContent:''}lab();sel.addEventListener('change',lab);
 var pop=null;function close(){if(pop){pop.remove();pop=null;document.removeEventListener('mousedown',out,true);document.removeEventListener('keydown',key,true)}}
 function out(e){if(pop&&!pop.contains(e.target)&&e.target!==b)close()}function key(e){if(e.key==='Escape'){e.stopPropagation();close()}}
 b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();if(pop){close();return}lab();pop=el('div','dd-pop');
  Array.prototype.forEach.call(sel.options,function(o,i){var r=el('div',i===sel.selectedIndex?'on':'',o.textContent);r.addEventListener('click',function(){sel.selectedIndex=i;sel.dispatchEvent(new Event('change',{bubbles:true}));close()});pop.appendChild(r)});
  document.body.appendChild(pop);var rc=b.getBoundingClientRect(),vh=window.innerHeight;pop.style.minWidth=rc.width+'px';var h=Math.min(260,pop.scrollHeight+10);
  var top=rc.bottom+4;if(top+h>vh&&rc.top-h-4>0)top=rc.top-h-4;pop.style.top=top+'px';
  var vw=window.innerWidth;if(document.documentElement.dir==='rtl'){pop.style.right=Math.max(0,vw-rc.right)+'px'}else{pop.style.left=Math.max(0,Math.min(rc.left,vw-pop.offsetWidth))+'px'}
  document.addEventListener('mousedown',out,true);document.addEventListener('keydown',key,true)})}
function enhAll(){if(!C||EDIT)return;Array.prototype.forEach.call(document.querySelectorAll('#app select'),enhSel)}
new MutationObserver(enhAll).observe(document.documentElement,{childList:true,subtree:true});
var DRAGID='';
function dz(node,loc){if(!EDIT)return node;if(!node.classList.contains('dz'))node.classList.add('dz');node.setAttribute('data-dz',JSON.stringify(loc));return node}
function dzOf(n){while(n&&n.nodeType===1){if(n.classList&&n.classList.contains('dz'))return n;n=n.parentNode}return null}
function inDragged(n){while(n&&n.nodeType===1){if(DRAGID&&n.getAttribute&&n.getAttribute('data-bid')===DRAGID)return true;n=n.parentNode}return false}
function kidsOf(c){return Array.prototype.filter.call(c.children,function(x){return x.classList&&x.classList.contains('blk')})}
function dropAt(e){var t=e.target;if(!t||!t.closest)return null;var b=t.closest('.blk'),c,idx,r=null,c0=dzOf(t);if(b&&c0&&b!==c0&&b.contains(c0))b=null;
 if(b){if(inDragged(b))return null;c=dzOf(b.parentNode);if(!c)return null;var ks=kidsOf(c),i=ks.indexOf(b);if(i<0)return null;var rc=b.getBoundingClientRect(),cr=c.getBoundingClientRect();
  var hor=rc.width<cr.width*0.85,rtl=document.documentElement.dir==='rtl',after;
  if(hor)after=rtl?e.clientX<rc.left+rc.width/2:e.clientX>rc.left+rc.width/2;else after=e.clientY>rc.top+rc.height/2;
  idx=i+(after?1:0);r={hor:hor,after:after,rc:rc,rtl:rtl}}
 else{c=dzOf(t);if(!c||inDragged(c))return null;var ks2=kidsOf(c);idx=ks2.length;var cr2=c.getBoundingClientRect(),lr=ks2.length?ks2[ks2.length-1].getBoundingClientRect():null;
  r={hor:false,after:true,rc:lr||{left:cr2.left,right:cr2.right,top:cr2.top-3,bottom:cr2.top,width:cr2.width,height:0},rtl:false}}
 var loc=null;try{loc=JSON.parse(c.getAttribute('data-dz'))}catch(x){}if(!loc)return null;return{loc:loc,index:idx,r:r}}
function indicator(d){var ind=document.getElementById('dd-ind');if(!d){if(ind)ind.style.display='none';return}
 if(!ind){ind=el('div');ind.id='dd-ind';ind.style.cssText='position:fixed;z-index:60;pointer-events:none;background:var(--accent);border-radius:2px;box-shadow:0 0 0 1px var(--surface)';document.body.appendChild(ind)}
 var r=d.r,rc=r.rc;ind.style.display='block';
 if(r.hor){var x=r.after?(r.rtl?rc.left:rc.right):(r.rtl?rc.right:rc.left);ind.style.left=(x-2)+'px';ind.style.top=rc.top+'px';ind.style.width='4px';ind.style.height=rc.height+'px'}
 else{var y=r.after?rc.bottom:rc.top;ind.style.left=rc.left+'px';ind.style.top=(y-2)+'px';ind.style.width=rc.width+'px';ind.style.height='4px'}}
function hasNew(e){var ty=e.dataTransfer&&e.dataTransfer.types;return !!ty&&Array.prototype.indexOf.call(ty,'application/x-dd-new')>=0}
document.addEventListener('dragover',function(e){if(!EDIT||(!DRAGID&&!hasNew(e)))return;e.preventDefault();e.dataTransfer.dropEffect=DRAGID?'move':'copy';indicator(dropAt(e));
 if(e.clientY<48)window.scrollBy(0,-16);else if(e.clientY>window.innerHeight-48)window.scrollBy(0,16)},true);
document.addEventListener('drop',function(e){if(!EDIT||(!DRAGID&&!hasNew(e)))return;e.preventDefault();var d=dropAt(e);indicator(null);if(!d){DRAGID='';return}
 var m={parent:d.loc.parent,col:d.loc.col,region:d.loc.region,index:d.index};
 if(DRAGID){m.dd='move';m.id=DRAGID}else{m.dd='add';m.type=e.dataTransfer.getData('application/x-dd-new')}
 DRAGID='';if(m.dd==='add'&&!m.type)return;post(m)},true);
document.addEventListener('dragend',function(){DRAGID='';indicator(null);Array.prototype.forEach.call(document.querySelectorAll('.dragging'),function(x){x.classList.remove('dragging')})},true);
document.addEventListener('dragleave',function(e){if(e.relatedTarget===null)indicator(null)},true);
function block(b){var f=R[b.type];if(!f)return null;var n=f(b);if(!n)return null;return pick(b,n)}
function region(name,tag,wrapCls){var list=name==='body'?curBody():(C.page[name]||[]);var node=el(tag,'reg '+wrapCls+(name==='body'?'':' '+(C.page.style[name+'Bg']||'surface')));node.setAttribute('data-label',(C.labels&&C.labels[name])||name);
 var inner=name==='body'?node:el('div','wrap');if(name==='body')node.className+=' wrap';
 list.forEach(function(b){var e=block(b);if(e)inner.appendChild(e)});if(EDIT){dz(inner,{region:name});inner.appendChild(addBtn({region:name},list.length>0))}if(name!=='body')node.appendChild(inner);return node}
function render(){if(!EDIT&&PG!=='home'&&!pgHas(PG))PG='home';var y=window.scrollY,s=C.page.style,r=document.documentElement;
 r.setAttribute('data-theme',s.theme||'auto');
 r.style.setProperty('--accent',/^#[0-9a-f]{6}$/i.test(s.accent)?s.accent:'#2563eb');r.style.setProperty('--r',(Math.max(0,Math.min(28,+s.radius||0)))+'px');
 var cl=s.colors||{},hx=/^#[0-9a-f]{6}$/i;['bg','surface','text','border'].forEach(function(k){var v=cl[k];if(v&&(hx.test(v)||v==='transparent'))r.style.setProperty('--'+k,v);else r.style.removeProperty('--'+k)});
 var hasT=hx.test(cl.text||''),hasS=hx.test(cl.surface||'');['--text2','--text3','--surface2'].forEach(function(k){r.style.removeProperty(k)});
 if(hasT){r.style.setProperty('--text2','color-mix(in srgb,var(--text) 78%,var(--surface))');r.style.setProperty('--text3','color-mix(in srgb,var(--text) 58%,var(--surface))')}
 if(hasS||hasT)r.style.setProperty('--surface2','color-mix(in srgb,var(--surface) 92%,var(--text))');
 var ac=hx.test(s.accent)?s.accent:'#2563eb',lum=(parseInt(ac.slice(1,3),16)*299+parseInt(ac.slice(3,5),16)*587+parseInt(ac.slice(5,7),16)*114)/1000;r.style.setProperty('--onaccent',lum>160?'#111827':'#fff');
 r.style.zoom=(+s.fontScale>=70&&+s.fontScale<=160&&+s.fontScale!==100)?(+s.fontScale/100):'';
 r.style.setProperty('--dn',{compact:'.55',roomy:'1.5'}[s.density]||'1');
 var sh={none:'none',strong:'0 2px 4px rgba(20,24,40,.12),0 10px 28px rgba(20,24,40,.16)'}[s.shadow];if(sh)r.style.setProperty('--shadow',sh);else r.style.removeProperty('--shadow');
 var ff=function(v){return /^[\w\s,'"\-]{1,160}$/.test(v||'')?v:''};
 if(ff(s.fontTitle))r.style.setProperty('--hfont',ff(s.fontTitle)+',var(--font)');else r.style.removeProperty('--hfont');
 if(s.scheme==='light'||s.scheme==='dark')r.style.colorScheme=s.scheme;else r.style.removeProperty('color-scheme');
 r.style.setProperty('--w',{narrow:'720px',normal:'1080px',wide:'1360px',full:'100%'}[s.width]||'1080px');
 r.style.setProperty('--font',ff(s.fontStack)||{serif:'Georgia,"Times New Roman","Vazirmatn",serif',rounded:'"Nunito","Varela Round","Vazirmatn",system-ui,sans-serif',mono:'ui-monospace,Menlo,Consolas,"Vazirmatn",monospace'}[s.font]||'system-ui,-apple-system,"Segoe UI",Roboto,Tahoma,"Vazirmatn",sans-serif');
 subs={};var root=document.getElementById('app');root.textContent='';root.className=EDIT?'edit':'';root.style.display='contents';
 root.appendChild(region('header','header','ap-header'));var pt=pageTabs();if(pt)root.appendChild(pt);var m=region('body','main','ap-main');root.appendChild(m);root.appendChild(region('footer','footer','ap-footer'));
 var cs=document.getElementById('dd-app-css');if(cs)cs.textContent=String(s.css||'').replace(/<\/style/gi,'');
 var pb=document.getElementById('dd-print');if(pb&&pb.parentNode)pb.parentNode.removeChild(pb);
 if(!EDIT&&s.printBtn!==false){pb=el('button','btn print-fab',(FA?'چاپ':'Print'));pb.id='dd-print';pb.type='button';pb.setAttribute('data-testid','app-print');pb.addEventListener('click',function(){window.print()});document.body.appendChild(pb)}
 window.scrollTo(0,y)}
document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href^="#p="]'):null;if(!a)return;e.preventDefault();var id=(a.getAttribute('href')||'').slice(3);if(EDIT){post({dd:'page',id:id});return}pgGo(id)});
window.addEventListener('hashchange',function(){if(EDIT)return;var id=pgFromHash();if(id&&id!==PG){PG=id;render();window.scrollTo(0,0)}else if(!location.hash&&PG!=='home'){PG='home';render()}});
window.addEventListener('message',function(e){var d=e.data;if(!d||typeof d!=='object'||!d.dd)return;
 if(d.dd==='cfg'&&e.source===window.parent){C=d.cfg;FA=C.lang==='fa';EDIT=!!C.edit;LIVE=!!C.live;render()}
 else if(d.dd==='sel'&&e.source===window.parent){SEL=d.id||'';mark()}
 else if(d.dd==='result'&&waits[d.rid]){var f=waits[d.rid];delete waits[d.rid];f(d)}});
if(!EDIT){var p0=pgFromHash();if(p0)PG=p0}
render();
if(window.parent!==window)post({dd:'ready'});
})();
`;
