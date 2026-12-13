import{i as e,l as t,n,t as r}from"./jsx-runtime-CAU-IGJh.js";var i=n(),a=t(e(),1),o=r(),s=`1797121152201`,c=[{id:`mobile`,label:`Mobile App`,badge:`6 Tabs · 4 Modals`},{id:`lightshow`,label:`Light Show Studio`,badge:`/lightshow`},{id:`studio`,label:`WBT Studio`,badge:`/studio`},{id:`demo`,label:`Judge Mirror`,badge:`/demo`},{id:`ops`,label:`Ops Console`,badge:`/ops`}],l=[{label:`Acasă`,href:`/`,kind:`tab`},{label:`Hartă`,href:`/map`,kind:`tab`},{label:`Pe scenă`,href:`/stage`,kind:`tab`},{label:`Clasament`,href:`/ranks`,kind:`tab`},{label:`Mâncare`,href:`/food`,kind:`tab`},{label:`Colaborări`,href:`/partners`,kind:`tab`},{label:`Setări`,href:`/settings`,kind:`modal`},{label:`Notificări`,href:`/notifications`,kind:`modal`},{label:`Prieteni`,href:`/friends`,kind:`modal`},{label:`Vendor KDS`,href:`/vendor-scan`,kind:`kds`}];function u(){let e=window.location.hash.replace(/^#\/?/,``).toLowerCase();return e===`lightshow`||e===`studio`||e===`demo`||e===`ops`||e===`mobile`?e:`mobile`}function d(){let[e,t]=(0,a.useState)(()=>u()),[n,r]=(0,a.useState)(`iphone`),[i,d]=(0,a.useState)(`/`),[f,p]=(0,a.useState)(()=>{try{return window.sessionStorage.getItem(`stagebuddy_demo_role`)===`wbt_ops`}catch{return!1}}),[m,h]=(0,a.useState)(!0),[g,_]=(0,a.useState)(()=>typeof window<`u`?{width:window.innerWidth,height:window.innerHeight}:{width:1280,height:900}),v=g.width<=640,[y,b]=(0,a.useState)(!1),x=(0,a.useRef)(null),S=(0,a.useRef)(null);(0,a.useEffect)(()=>{let e=()=>_({width:window.innerWidth,height:window.innerHeight}),n=e=>{let n=e.data;if(n?.type===`stagebuddy:mobile-route`&&typeof n.pathname==`string`&&d(n.pathname),n?.type===`stagebuddy:studio-route`&&typeof n.path==`string`){let e=n.path.replace(/^\/+/,``);(e===`lightshow`||e===`studio`||e===`demo`||e===`ops`)&&(t(e),window.history.replaceState(null,``,`#${e}`))}};return window.addEventListener(`resize`,e),window.addEventListener(`message`,n),()=>{window.removeEventListener(`resize`,e),window.removeEventListener(`message`,n)}},[]);let C=e=>{b(!1),t(e),window.history.replaceState(null,``,`#${e}`),e!==`mobile`&&S.current?.contentWindow&&S.current.contentWindow.postMessage({type:`stagebuddy:navigate-studio`,surface:e},`*`)},w=e=>{b(!1),e.kind===`kds`?(p(!0),x.current?.contentWindow?.postMessage({type:`stagebuddy:set-demo-role`,role:`wbt_ops`},`*`)):x.current?.contentWindow?.postMessage({type:`stagebuddy:navigate-mobile`,href:e.href},`*`)},T=()=>{let e=!f;p(e),x.current?.contentWindow?.postMessage({type:`stagebuddy:set-demo-role`,role:e?`wbt_ops`:`attendee`,preserveRoute:!0},`*`)},E=n===`iphone`?{width:390,height:844}:{width:360,height:800},D=m?Math.min(1,Math.max(.7,(g.height-148)/(E.height+24))):1;return(0,o.jsxs)(`div`,{className:`portal-root`,children:[(0,o.jsx)(`style`,{children:`
        *, *::before, *::after { box-sizing: border-box; }
        html, body, #root {
          margin: 0;
          padding: 0;
          height: 100%;
          width: 100%;
          background: #F4F3F8;
          color: #111827;
          font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .portal-root {
          display: flex;
          flex-direction: column;
          height: 100%;
          width: 100%;
          overflow: hidden;
        }
        .portal-bar {
          background: #252A4A;
          color: #FFFFFF;
          border-bottom: 1px solid rgba(255, 255, 255, 0.12);
          padding: 10px 16px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          z-index: 20;
        }
        .portal-brand {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .portal-mark {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: linear-gradient(135deg, #9428AA, #A82291);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 13px;
          color: #FFFFFF;
          flex-shrink: 0;
        }
        .portal-title {
          font-weight: 700;
          font-size: 14px;
          line-height: 1.25;
        }
        .portal-sub {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.72);
        }
        .portal-tabs {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .portal-tab {
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.08);
          color: #FFFFFF;
          border-radius: 9999px;
          padding: 6px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          text-decoration: none;
        }
        .portal-tab.active {
          border-color: transparent;
          background: linear-gradient(135deg, #9428AA, #A82291);
        }
        .portal-tab-badge {
          font-size: 10px;
          opacity: 0.8;
          font-weight: 500;
        }
        .portal-links {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .portal-link {
          color: rgba(255, 255, 255, 0.88);
          font-size: 11px;
          font-weight: 600;
          text-decoration: none;
          padding: 5px 9px;
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
        }
        .portal-link:hover {
          background: rgba(255, 255, 255, 0.16);
        }
        .portal-stage {
          flex: 1;
          min-height: 0;
          position: relative;
          display: flex;
          flex-direction: column;
          background: radial-gradient(circle at 18% 12%, rgba(148, 40, 170, 0.12), transparent 45%), #F4F3F8;
        }
        .mobile-workspace {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 10px 12px 14px;
          gap: 10px;
          overflow: auto;
        }
        .mobile-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 6px;
          max-width: 960px;
        }
        .chip-btn {
          border: 1px solid #E6E7EE;
          background: #FFFFFF;
          color: #252A4A;
          border-radius: 9999px;
          padding: 5px 10px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
        }
        .chip-btn.active {
          background: #4A2552;
          border-color: #4A2552;
          color: #FFFFFF;
        }
        .phone-shell {
          background: #141726;
          border-radius: 42px;
          padding: 12px;
          box-shadow: 0 24px 60px rgba(37, 42, 74, 0.28), 0 0 0 1px rgba(255, 255, 255, 0.14);
          display: flex;
          flex-direction: column;
          align-items: center;
          flex-shrink: 0;
        }
        .phone-screen {
          border-radius: 32px;
          overflow: hidden;
          background: #FFFFFF;
          border: 0;
          display: block;
        }
        .portal-menu-btn {
          display: none;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: rgba(255, 255, 255, 0.08);
          color: #FFFFFF;
          border-radius: 10px;
          width: 38px;
          height: 38px;
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
        }
        .portal-menu-title {
          width: 100%;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: rgba(255, 255, 255, 0.6);
          margin-top: 4px;
        }
        @media (max-width: 640px) {
          html, body, #root { height: 100dvh; }
          .portal-root { height: 100dvh; }
          .portal-bar {
            position: relative;
            flex-wrap: nowrap;
            padding: 8px 12px;
            padding-top: max(8px, env(safe-area-inset-top));
          }
          .portal-mark { width: 30px; height: 30px; font-size: 12px; }
          .portal-sub { display: none; }
          .portal-title { font-size: 13px; }
          .portal-menu-btn { display: inline-flex; align-items: center; justify-content: center; }
          .portal-menu {
            display: none;
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            max-height: calc(100dvh - 60px);
            overflow-y: auto;
            background: #252A4A;
            padding: 6px 12px 14px;
            flex-direction: column;
            gap: 8px;
            box-shadow: 0 18px 40px rgba(17, 24, 39, 0.45);
          }
          .portal-menu.open { display: flex; }
          .portal-menu .portal-tab { padding: 8px 12px; font-size: 13px; }
          .portal-menu .chip-btn {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.14);
            color: #FFFFFF;
            padding: 7px 12px;
            font-size: 12px;
          }
          .portal-menu .chip-btn.active {
            background: linear-gradient(135deg, #9428AA, #A82291);
            border-color: transparent;
          }
          .mobile-workspace { padding: 0; gap: 0; overflow: hidden; }
          .mobile-toolbar.desktop-only { display: none; }
        }
        @media (min-width: 641px) {
          .portal-menu { display: contents; }
          .portal-menu-title, .portal-menu .mobile-only { display: none; }
        }
        .studio-frame {
          width: 100%;
          height: 100%;
          border: 0;
          display: block;
          background: #FFFFFF;
        }
      `}),(0,o.jsxs)(`header`,{className:`portal-bar`,children:[(0,o.jsxs)(`div`,{className:`portal-brand`,children:[(0,o.jsx)(`div`,{className:`portal-mark`,children:`SB`}),(0,o.jsxs)(`div`,{children:[(0,o.jsx)(`div`,{className:`portal-title`,children:`StageBuddy · Self-Hosted Web Demo`}),(0,o.jsx)(`div`,{className:`portal-sub`,children:`StageBuddy Web Demo · 100% Client Sandbox`})]})]}),(0,o.jsx)(`button`,{type:`button`,className:`portal-menu-btn`,"aria-label":`Meniu`,"aria-expanded":y,onClick:()=>b(e=>!e),children:y?`✕`:`☰`}),(0,o.jsxs)(`div`,{className:`portal-menu ${y?`open`:``}`,children:[(0,o.jsx)(`div`,{className:`portal-menu-title`,children:`Secțiuni`}),(0,o.jsx)(`nav`,{className:`portal-tabs`,"aria-label":`Demo surfaces`,children:c.map(t=>(0,o.jsxs)(`button`,{type:`button`,className:`portal-tab ${e===t.id?`active`:``}`,onClick:()=>C(t.id),children:[(0,o.jsx)(`span`,{children:t.label}),(0,o.jsx)(`span`,{className:`portal-tab-badge`,children:t.badge})]},t.id))}),(0,o.jsx)(`div`,{className:`portal-menu-title`,children:`Documente`}),(0,o.jsxs)(`div`,{className:`portal-links`,children:[(0,o.jsx)(`a`,{className:`portal-link`,href:`./fixes-to-port-to-hackstage.txt`,target:`_blank`,rel:`noreferrer`,children:`Fixes List (.txt)`}),(0,o.jsx)(`a`,{className:`portal-link`,href:`./bugs-and-incompatibilities.txt`,target:`_blank`,rel:`noreferrer`,children:`Bugs Report (.txt)`}),(0,o.jsx)(`a`,{className:`portal-link`,href:`./port-evaluation-8-of-10.txt`,target:`_blank`,rel:`noreferrer`,children:`8/10 Judge (.txt)`}),(0,o.jsx)(`a`,{className:`portal-link`,href:`https://github.com/Asociatie-studenti-SA/HackStage`,target:`_blank`,rel:`noreferrer`,children:`Upstream Repo`})]}),v&&e===`mobile`?(0,o.jsxs)(o.Fragment,{children:[(0,o.jsx)(`div`,{className:`portal-menu-title`,children:`Ecrane aplicație`}),(0,o.jsxs)(`div`,{className:`portal-links mobile-only`,children:[l.map(e=>(0,o.jsx)(`button`,{type:`button`,className:`chip-btn ${i===e.href?`active`:``}`,onClick:()=>w(e),children:e.label},e.href)),(0,o.jsxs)(`button`,{type:`button`,className:`chip-btn ${f?`active`:``}`,onClick:T,children:[`Role: `,f?`wbt_ops`:`attendee`]})]})]}):null]})]}),(0,o.jsxs)(`main`,{className:`portal-stage`,children:[(0,o.jsxs)(`div`,{className:`mobile-workspace`,style:{display:e===`mobile`?`flex`:`none`},children:[(0,o.jsxs)(`div`,{className:`mobile-toolbar desktop-only`,children:[l.map(e=>{let t=i===e.href;return(0,o.jsx)(`button`,{type:`button`,className:`chip-btn ${t?`active`:``}`,onClick:()=>w(e),children:e.label},e.href)}),(0,o.jsx)(`button`,{type:`button`,className:`chip-btn ${n===`iphone`?`active`:``}`,onClick:()=>r(`iphone`),children:`390×844`}),(0,o.jsx)(`button`,{type:`button`,className:`chip-btn ${n===`android`?`active`:``}`,onClick:()=>r(`android`),children:`360×800`}),(0,o.jsx)(`button`,{type:`button`,className:`chip-btn ${m?`active`:``}`,onClick:()=>h(e=>!e),children:m?`Fit Screen`:`1:1 Scale`}),(0,o.jsxs)(`button`,{type:`button`,className:`chip-btn ${f?`active`:``}`,onClick:T,title:`Vendor KDS requires wbt_ops/admin role in unmodified upstream vendor-scan.tsx`,children:[`Role: `,f?`wbt_ops`:`attendee`]}),(0,o.jsx)(`a`,{className:`chip-btn`,href:`./mobile.html?v=${s}`,target:`_blank`,rel:`noreferrer`,children:`Fullscreen Mobile ↗`})]}),v?(0,o.jsx)(`iframe`,{ref:x,title:`StageBuddy Mobile Preview`,src:`./mobile.html?v=${s}`,style:{width:`100%`,flex:1,minHeight:0,border:0,display:`block`}}):(0,o.jsx)(`div`,{className:`phone-shell`,style:{zoom:D},children:(0,o.jsx)(`iframe`,{ref:x,title:`StageBuddy Mobile Preview`,src:`./mobile.html?v=${s}`,className:`phone-screen`,style:{width:E.width,height:E.height}})})]}),(0,o.jsx)(`iframe`,{ref:S,title:`StageBuddy Studio Web`,src:`./studio.html?v=${s}#/${e===`mobile`?`studio`:e}`,className:`studio-frame`,style:{display:e===`mobile`?`none`:`block`}})]})]})}var f=document.getElementById(`root`);f&&(0,i.createRoot)(f).render((0,o.jsx)(a.StrictMode,{children:(0,o.jsx)(d,{})}));