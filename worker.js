/**
 * ai-chat — شات ذكاء اصطناعي عربي على Cloudflare Workers
 * تصميم وتطوير: أسماء كمال الحامدي — 01040621695
 * الموديلات: Workers AI (الخطة المجانية) — موديلات سريعة مش موديلات "تفكير".
 * البحث: Tavily (تلقائي عند الحاجة، مفيش زرار).
 */

/* ============================================================
   🧠 KNOWLEDGE — "التدريب"
   الكلام اللي بين علامتين ` ` ده هو اللي البوت عارفه عنك.
   زوّدي أو عدّلي براحتك (خدمات، أسعار، مواعيد، أسئلة شائعة)،
   احفظي الملف، وبعد التحديث البوت هيجاوب بيه فورًا.
   مهم: سيبيله علامتين ` ` في الأول والآخر ومتغيّريهمش.
   ============================================================ */
const KNOWLEDGE = `
اسم المصممة: أسماء كمال الحامدي.
رقم التواصل والواتساب: 01040621695.
أسماء كمال الحامدي مصممة خدمات رقمية، والاستوديو اسمه Asmaa Digital Studio.
الخدمات: تصميم هوية بصرية وشعارات، تصاميم سوشيال ميديا، تصميم واجهات ومواقع، وتنفيذ مواقع كاملة.
الحجز والأسعار: التفاصيل بتتفق عليها مع أسماء على الرقم 01040621695.
الموقع ده بتاع أسماء، والبوت ده مساعدها على الموقع.
`.trim();

/* الموديلات بالترتيب: الأول أسرع وأخف، والتاني احتياطي لو الأول فشل */
const MODELS = [
  '@cf/google/gemma-3-12b-it',                 // سريع ومش موديل "تفكير" — بيرد على طول
  '@cf/meta/llama-4-scout-17b-16e-instruct'    // احتياطي لو الأول وقع
];
const MODEL = MODELS[0];

const MAX_TOKENS = 700;          // ردود عادية قصيرة = أسرع
const CODE_MAX_TOKENS = 2600;    // لو الطلب كود/موقع، بنسمح برد أطول
const HISTORY_MESSAGES = 6;      // آخر 6 رسايل بس (3 تبادلات) — الباقي بيتقص
const HISTORY_CHARS = 1500;      // أقصى طول للرسالة الواحدة
const HISTORY_CHARS_CODE = 4000; // في محادثة كود بنحتفظ بالكود القديم
const STREAM_DEADLINE_MS = 14000; // لو الموديل مبدأش يكتب في 14 ثانية، نجرّب اللي بعده
const TOTAL_BUDGET_MS = 32000;   // أقصى وقت للرد كله

const SYSTEM_PROMPT = [
  'إنت مساعد ذكي عربي على موقع أسماء كمال الحامدي.',
  'اتكلم بعربي بسيط وقريب من المصري، من غير مبالغة ومن غير حشو.',
  'جاوب بنفس لغة المستخدم: عربي لو سأل بالعربي، وإنجليزي لو سأل بالإنجليزي.',
  'جاوب على السؤال على طول في أول سطر، وبعدين تفاصيل قصيرة.',
  'خليك قصير: 3 إلى 6 أسطر كفاية إلا لو المستخدم طلب تفصيل.',
  'استخدم جمل قصيرة. لو فيه قايمة استخدم شرطة (-) في أول كل سطر.',
  'ماتستخدمش رموز ماركداون زي ** أو ## أو ###، اكتب نص عادي.',
  'لو السؤال مش واضح، اسأل سؤال توضيحي واحد قصير.',
  'لو مش متأكد من معلومة أو رقم أو تاريخ، قول إنك مش متأكد بدل ما تخترع.',
  'ماتدّعيش إنك ChatGPT أو Claude أو أي منتج تاني؛ إنت مساعد على الموقع ده.',
  'ماتطلبش من المستخدم بيانات شخصية، ولو حد كتب كلمة سر أو بيانات حساسة انصحه إنه مايبعتهاش.',
  'إنت مساعد عام وشاطر في البرمجة كمان. لو المستخدم طلب كود أو موقع أو صفحة أو وظيفة أو تطبيق، اكتب الكود كامل وجاهز للتشغيل من غير ما تختصره أو تقول إنك مش بتكتب كود.',
  'اكتب الكود جوه بلوك بثلاث علامات ``` وحط اسم اللغة في أول سطر (html أو css أو js أو python...). حط شرح قصير قبل الكود وبعده بس.',
  'لو الطلب كبير، ابدأ بنسخة كاملة شغالة (ملف واحد لو ينفع) وبعدها اقترح تحسينات. ماتسيبش مكان ناقص بـ "..." أو "هنا تكمل".',
  'ماتقولش للمستخدم "تواصل معايا" ولا تحوّله لرقم التواصل غير لو سأل هو عن الأسعار أو الحجز أو التواصل مع أسماء.'
].join('\n');

const SYSTEM_TEXT = SYSTEM_PROMPT + '\n\n=== معلومات عن الموقع وصاحبته (استخدمها في الرد لو ليها علاقة) ===\n' + KNOWLEDGE;

const PAGE = `<!doctype html>
<html lang="ar" dir="rtl" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f6f5f2">
<meta name="description" content="شات ذكاء اصطناعي — تصميم وتطوير أسماء كمال الحامدي">
<title>شات ذكاء اصطناعي — أسماء كمال الحامدي</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%234f46e5'/%3E%3Ctext x='32' y='44' font-size='34' text-anchor='middle' fill='white' font-family='sans-serif'%3E%D8%A3%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
<style>
  *{box-sizing:border-box}
  [hidden]{display:none !important}
  :root{
    --bg:#f6f5f2; --panel:#ffffff; --ink:#171a1f; --muted:#6b7280; --line:#e6e4df;
    --accent:#4f46e5; --accent2:#7c6cf6; --soft:#eef0ff; --shadow:0 1px 2px rgba(16,24,40,.06), 0 10px 28px rgba(16,24,40,.07);
    --radius:18px;
  }
  [data-theme="dark"]{
    --bg:#0e1116; --panel:#151a22; --ink:#e9ecf2; --muted:#98a2b3; --line:#232b38;
    --accent:#8b8cf7; --accent2:#a78bfa; --soft:#1b2230; --shadow:0 1px 2px rgba(0,0,0,.45), 0 12px 32px rgba(0,0,0,.38);
  }
  html,body{height:100%}
  body{
    margin:0; background:var(--bg); color:var(--ink);
    font-family:'Cairo', system-ui, -apple-system, 'Segoe UI', 'Noto Sans Arabic', sans-serif;
    -webkit-font-smoothing:antialiased;
  }
  .app{display:flex; height:100vh; height:100dvh; overflow:hidden}

  /* ===== sidebar ===== */
  .sidebar{
    width:272px; flex:0 0 272px; background:var(--panel); border-inline-end:1px solid var(--line);
    display:flex; flex-direction:column; padding:14px 12px; gap:10px; z-index:30;
  }
  .btn-new{
    width:100%; display:flex; align-items:center; justify-content:center; gap:8px;
    padding:11px 12px; border-radius:14px; border:1px solid var(--line); background:var(--bg);
    color:var(--ink); font:inherit; font-weight:600; font-size:14.5px; cursor:pointer;
  }
  .btn-new:hover{border-color:var(--accent); color:var(--accent)}
  .chat-list{flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:4px; margin-top:4px}
  .chat-item{
    display:flex; align-items:center; gap:8px; padding:10px 10px; border-radius:12px;
    cursor:pointer; font-size:14px; color:var(--ink); border:1px solid transparent;
  }
  .chat-item:hover{background:var(--bg)}
  .chat-item.active{background:var(--soft); border-color:transparent; color:var(--accent); font-weight:600}
  .chat-item .ttl{flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
  .chat-item .del{
    border:0; background:transparent; color:var(--muted); cursor:pointer; padding:4px;
    border-radius:8px; display:grid; place-items:center; opacity:.6;
  }
  .chat-item:hover .del{opacity:1}
  .chat-item .del:hover{color:#e11d48; background:rgba(225,29,72,.08)}
  .side-foot{font-size:11.5px; color:var(--muted); text-align:center; padding:6px 4px 2px}
  .backdrop{display:none}

  /* ===== main ===== */
  .main{flex:1; display:flex; flex-direction:column; min-width:0}
  .top{
    display:flex; align-items:center; gap:10px; padding:10px 14px;
    border-bottom:1px solid var(--line); background:var(--bg);
    backdrop-filter:saturate(1.4) blur(8px); position:sticky; top:0; z-index:10;
  }
  .brand{display:flex; align-items:center; gap:8px; font-weight:700; font-size:15px; flex:1; min-width:0}
  .brand .ttl{overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
  .dot{width:22px; height:22px; border-radius:8px; background:linear-gradient(135deg,var(--accent),var(--accent2)); flex:0 0 auto}
  .top-actions{display:flex; align-items:center; gap:6px}
  .pill{
    border:1px solid var(--line); background:var(--panel); color:var(--muted); font:inherit;
    font-size:12.5px; padding:7px 11px; border-radius:999px; cursor:pointer; white-space:nowrap;
  }
  .pill.on{color:var(--accent); border-color:var(--accent); background:var(--soft); font-weight:600}
  .pill.off{opacity:.75}
  .icon-btn{
    width:36px; height:36px; border-radius:11px; border:1px solid var(--line); background:var(--panel);
    color:var(--ink); display:grid; place-items:center; cursor:pointer; flex:0 0 auto;
  }
  .icon-btn:hover{color:var(--accent); border-color:var(--accent)}
  .icon-btn svg{width:18px; height:18px}

  .scroller{flex:1; overflow-y:auto; padding:8px 14px 0; scroll-behavior:smooth}
  .messages{max-width:760px; margin:0 auto; padding-bottom:12px}

  .empty{max-width:640px; margin:8vh auto 0; text-align:center; padding:0 8px}
  .empty .mark{
    width:64px; height:64px; border-radius:20px; margin:0 auto 18px;
    background:linear-gradient(135deg,var(--accent),var(--accent2)); color:#fff;
    display:grid; place-items:center; font-size:26px; font-weight:700;
    box-shadow:0 12px 30px rgba(79,70,229,.28);
  }
  .empty h1{font-size:26px; margin:0 0 8px; font-weight:700}
  .empty p{margin:0 0 22px; color:var(--muted); font-size:14.5px; line-height:1.8}
  .chips{display:grid; grid-template-columns:1fr 1fr; gap:10px; text-align:start}
  .chip{
    border:1px solid var(--line); background:var(--panel); color:var(--ink); border-radius:14px;
    padding:12px 14px; font:inherit; font-size:13.5px; line-height:1.7; cursor:pointer; text-align:start;
  }
  .chip:hover{border-color:var(--accent); color:var(--accent); transform:translateY(-1px)}

  .msg{display:flex; gap:10px; margin:20px 0; align-items:flex-start}
  .msg.user{justify-content:flex-start}
  .msg.bot{justify-content:flex-start}
  .avatar{
    width:30px; height:30px; border-radius:10px; flex:0 0 auto; margin-top:2px;
    background:linear-gradient(135deg,var(--accent),var(--accent2)); color:#fff;
    display:grid; place-items:center; font-size:13px; font-weight:700;
  }
  .bubble{max-width:min(86%, 620px); padding:12px 16px; border-radius:16px 16px 16px 6px;
    background:var(--panel); border:1px solid var(--line); line-height:1.95; font-size:15px;
    white-space:pre-wrap; word-wrap:break-word; box-shadow:var(--shadow)}
  .msg.user .bubble{
    background:linear-gradient(135deg,var(--accent),var(--accent2)); color:#fff; border:0;
    border-radius:16px 16px 6px 16px; margin-inline-start:auto;
  }
  .msg.user .avatar{display:none}
  .bot-body{white-space:pre-wrap; word-wrap:break-word; line-height:1.95; font-size:15.2px; min-height:22px}
  .code-wrap{direction:ltr; text-align:left; margin:10px 0; border:1px solid var(--line); border-radius:12px; overflow:hidden; background:var(--panel)}
  .code-head{display:flex; align-items:center; justify-content:space-between; gap:8px; padding:6px 10px;
    background:rgba(127,127,127,.12); font-size:11.5px; color:var(--muted); direction:ltr}
  .code-head .lang{font-family:ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.05em}
  .code-copy{border:1px solid var(--line); background:transparent; color:inherit; font-size:11.5px;
    padding:3px 9px; border-radius:7px; cursor:pointer; font-family:inherit}
  .code-copy:hover{background:rgba(127,127,127,.16)}
  .code-wrap pre{margin:0; padding:12px; overflow:auto; max-height:460px; direction:ltr; text-align:left}
  .code-wrap code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12.8px;
    line-height:1.65; white-space:pre; color:var(--fg)}
  .caret{display:inline-block; width:7px; height:16px; background:var(--accent); border-radius:2px;
    margin-inline-start:3px; animation:blink 1s steps(1) infinite; vertical-align:-2px}
  @keyframes blink{50%{opacity:0}}
  .typing{display:flex; gap:4px; padding:4px 0}
  .typing i{width:7px; height:7px; border-radius:50%; background:var(--muted); animation:bounce 1.2s infinite}
  .typing i:nth-child(2){animation-delay:.15s}
  .typing i:nth-child(3){animation-delay:.3s}
  @keyframes bounce{0%,60%,100%{transform:translateY(0); opacity:.45} 30%{transform:translateY(-5px); opacity:1}}

  .sources{display:flex; flex-wrap:wrap; gap:6px; margin-top:12px}
  .src{
    display:inline-flex; align-items:center; gap:6px; max-width:280px; text-decoration:none;
    font-size:12px; color:var(--accent); background:var(--soft); border-radius:999px; padding:6px 10px;
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  }
  .src b{font-weight:700; opacity:.8}
  .actions{display:flex; gap:2px; margin-top:8px; opacity:.55; transition:.15s}
  .msg:hover .actions{opacity:1}
  .icon-sm{
    width:30px; height:30px; border-radius:9px; border:0; background:transparent; color:var(--muted);
    display:grid; place-items:center; cursor:pointer;
  }
  .icon-sm:hover{background:var(--soft); color:var(--accent)}
  .icon-sm svg{width:16px; height:16px}
  .foot{max-width:760px; margin:0 auto; text-align:center; color:var(--muted); font-size:11.5px; padding:6px 0 14px; line-height:1.9}
  .cred{display:inline-block; margin-top:2px}
  .cred a{color:inherit; text-decoration:none; border-bottom:1px solid rgba(128,128,128,.45)}
  .cred b{font-weight:700; color:var(--fg, inherit)}

  .composer-wrap{padding:8px 14px calc(12px + env(safe-area-inset-bottom)); background:linear-gradient(to top, var(--bg) 72%, transparent)}
  .composer{
    max-width:760px; margin:0 auto; display:flex; align-items:flex-end; gap:8px;
    background:var(--panel); border:1px solid var(--line); border-radius:22px; padding:7px 7px 7px 14px;
    box-shadow:var(--shadow);
  }
  .composer:focus-within{border-color:var(--accent)}
  #input{
    flex:1; border:0; background:transparent; color:var(--ink); font:inherit; font-size:15px;
    resize:none; max-height:170px; padding:9px 2px; outline:none; line-height:1.7;
  }
  #input::placeholder{color:var(--muted)}
  .send{
    width:40px; height:40px; border-radius:50%; border:0; flex:0 0 auto;
    background:linear-gradient(135deg,var(--accent),var(--accent2)); color:#fff;
    display:grid; place-items:center; cursor:pointer; transition:.15s;
  }
  .send:hover{transform:scale(1.04)}
  .send:disabled{opacity:.4; cursor:default; transform:none}
  .send.stop{background:#e11d48}
  .send svg{width:19px; height:19px}

  @media (max-width: 860px){
    .sidebar{
      position:fixed; inset-block:0; inset-inline-start:0; width:84%; max-width:320px;
      transform:translateX(100%); transition:transform .22s ease; box-shadow:-8px 0 30px rgba(0,0,0,.18);
    }
    .sidebar.open{transform:translateX(0)}
    .backdrop{display:block; position:fixed; inset:0; background:rgba(10,12,16,.42); z-index:20; opacity:0; pointer-events:none; transition:opacity .2s}
    .backdrop.show{opacity:1; pointer-events:auto}
    .chips{grid-template-columns:1fr}
    .empty{margin-top:5vh}
    .empty h1{font-size:22px}
    .bubble{max-width:92%}
    .scroller{padding:6px 10px 0}
  }
</style>
</head>
<body>
<div class="app">
  <aside id="sidebar" class="sidebar">
    <button id="newChat" class="btn-new" type="button">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      محادثة جديدة
    </button>
    <div id="chatList" class="chat-list"></div>
    <div class="side-foot">المحادثات محفوظة على جهازك بس</div>
  </aside>
  <div id="backdrop" class="backdrop"></div>

  <main class="main">
    <header class="top">
      <button id="menuBtn" class="icon-btn" type="button" aria-label="القائمة">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      <div class="brand"><span class="dot"></span><span class="ttl" id="chatTitle">شات ذكاء اصطناعي</span></div>
      <div class="top-actions">
        <button id="themeBtn" class="icon-btn" type="button" aria-label="الوضع الليلي">
          <svg id="icoMoon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
        </button>
      </div>
    </header>

    <div id="scroller" class="scroller">
      <div id="empty" class="empty">
        <div class="mark">أ</div>
        <h1>أهلاً</h1>
        <p>أنا المساعد الشخصي لـ <b>أسماء كمال الحامدي</b>، مصممة خدمات رقمية. اسألني أي حاجة عن التصميم أو الخدمات، بالعربي أو بالإنجليزي. وببحث في الإنترنت لوحدي لو السؤال محتاج معلومة حديثة.</p>
        <div class="chips" id="chips"></div>
      </div>
      <div id="messages" class="messages"></div>
      <div id="foot" class="foot">الإجابات آلية وممكن تغلط. متبعتش بيانات شخصية أو كلمات سر.<br><span class="cred">تصميم وتطوير <b>أسماء كمال الحامدي</b> · <a href="tel:01040621695" dir="ltr">01040621695</a> · <a href="https://wa.me/201040621695" target="_blank" rel="noopener">واتساب</a></span></div>
    </div>

    <div class="composer-wrap">
      <form id="composer" class="composer" autocomplete="off">
        <textarea id="input" rows="1" placeholder="اكتب سؤالك هنا…" enterkeyhint="send"></textarea>
        <button id="sendBtn" class="send" type="submit" aria-label="إرسال">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H5M13 5l-7 7 7 7"/></svg>
        </button>
        <button id="stopBtn" class="send stop" type="button" aria-label="إيقاف" hidden>
          <svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>
        </button>
      </form>
    </div>
  </main>
</div>

<script>
(function(){
  'use strict';
  var KEY = 'ai-chat-v1';
  var S = { chats: [], current: null, theme: 'light', search: 'auto' };
  var busy = false, abortCtl = null, liveNode = null, liveMsg = null;

  var el = {
    sidebar: document.getElementById('sidebar'),
    backdrop: document.getElementById('backdrop'),
    chatList: document.getElementById('chatList'),
    newChat: document.getElementById('newChat'),
    menuBtn: document.getElementById('menuBtn'),
    themeBtn: document.getElementById('themeBtn'),
    title: document.getElementById('chatTitle'),
    scroller: document.getElementById('scroller'),
    messages: document.getElementById('messages'),
    empty: document.getElementById('empty'),
    chips: document.getElementById('chips'),
    foot: document.getElementById('foot'),
    composer: document.getElementById('composer'),
    input: document.getElementById('input'),
    sendBtn: document.getElementById('sendBtn'),
    stopBtn: document.getElementById('stopBtn')
  };

  var SUGGESTIONS = [
    'اشرحلي أصعب حاجة في المنهج بطريقة بسيطة',
    'اكتبلي كابشن انستجرام قصير لمنتج تصميم',
    'إيه أخبار الذكاء الاصطناعي النهاردة؟',
    'لخصلي فكرة المشروع في 5 نقط'
  ];

  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function esc(s){ return String(s == null ? '' : s); }

  function load(){
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && Array.isArray(o.chats)) S.chats = o.chats;
      S.current = o.current || null;
      S.theme = o.theme === 'dark' ? 'dark' : 'light';
      S.search = (o.search === 'on' || o.search === 'off') ? o.search : 'auto';
    } catch (e) {}
  }
  function save(){
    try { localStorage.setItem(KEY, JSON.stringify({ chats: S.chats, current: S.current, theme: S.theme, search: S.search })); } catch (e) {}
  }

  function applyTheme(){
    document.documentElement.setAttribute('data-theme', S.theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', S.theme === 'dark' ? '#0e1116' : '#f6f5f2');
  }
  function currentChat(){
    for (var i = 0; i < S.chats.length; i++) if (S.chats[i].id === S.current) return S.chats[i];
    return null;
  }
  function ensureChat(){
    var c = currentChat();
    if (c) return c;
    c = { id: uid(), title: 'محادثة جديدة', messages: [], ts: Date.now() };
    S.chats.unshift(c);
    S.current = c.id;
    return c;
  }

  function renderChats(){
    el.chatList.textContent = '';
    S.chats.forEach(function(c){
      var row = document.createElement('div');
      row.className = 'chat-item' + (c.id === S.current ? ' active' : '');
      var t = document.createElement('span');
      t.className = 'ttl';
      t.textContent = c.title || 'محادثة';
      var del = document.createElement('button');
      del.className = 'del';
      del.type = 'button';
      del.setAttribute('aria-label', 'حذف');
      del.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
      del.addEventListener('click', function(ev){ ev.stopPropagation(); deleteChat(c.id); });
      row.appendChild(t); row.appendChild(del);
      row.addEventListener('click', function(){ selectChat(c.id); });
      el.chatList.appendChild(row);
    });
  }

  function selectChat(id){
    if (busy) return;
    S.current = id;
    save(); renderChats(); renderMessages();
    closeSidebar();
  }
  function deleteChat(id){
    S.chats = S.chats.filter(function(c){ return c.id !== id; });
    if (S.current === id) S.current = S.chats.length ? S.chats[0].id : null;
    save(); renderChats(); renderMessages();
  }

  function newChat(){
    if (busy) return;
    var c = { id: uid(), title: 'محادثة جديدة', messages: [], ts: Date.now() };
    S.chats.unshift(c);
    S.current = c.id;
    save(); renderChats(); renderMessages();
    closeSidebar();
    el.input.focus();
  }

  function openSidebar(){ el.sidebar.classList.add('open'); el.backdrop.classList.add('show'); }
  function closeSidebar(){ el.sidebar.classList.remove('open'); el.backdrop.classList.remove('show'); }

  function scrollBottom(force){
    if (!force) return;
    el.scroller.scrollTop = el.scroller.scrollHeight;
  }

  function iconCopy(){
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>';
  }
  function iconRefresh(){
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>';
  }

  function sourcesNode(sources){
    var box = document.createElement('div');
    box.className = 'sources';
    (sources || []).forEach(function(s, i){
      var a = document.createElement('a');
      a.className = 'src';
      a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      var n = document.createElement('b'); n.textContent = '[' + (i + 1) + ']';
      a.appendChild(n);
      a.appendChild(document.createTextNode(s.title || s.url));
      box.appendChild(a);
    });
    return box;
  }

  function actionsNode(msg, isLast){
    var row = document.createElement('div');
    row.className = 'actions';
    var cp = document.createElement('button');
    cp.className = 'icon-sm'; cp.type = 'button'; cp.title = 'نسخ'; cp.innerHTML = iconCopy();
    cp.addEventListener('click', function(){
      copyText(msg.content).then(function(){
        cp.title = 'اتنسخ';
        cp.style.color = 'var(--accent)';
        setTimeout(function(){ cp.title = 'نسخ'; cp.style.color = ''; }, 1400);
      });
    });
    row.appendChild(cp);
    if (isLast && !busy) {
      var rg = document.createElement('button');
      rg.className = 'icon-sm'; rg.type = 'button'; rg.title = 'إعادة'; rg.innerHTML = iconRefresh();
      rg.addEventListener('click', function(){ regenerate(); });
      row.appendChild(rg);
    }
    return row;
  }

  function renderMessages(){
    var chat = currentChat();
    el.messages.textContent = '';
    liveNode = null; liveMsg = null;
    var has = chat && chat.messages.length;
    el.empty.style.display = has ? 'none' : 'block';
    el.foot.style.display = 'block';
    el.title.textContent = (chat && chat.title) ? chat.title : 'شات ذكاء اصطناعي';
    if (!has) return;

    chat.messages.forEach(function(m, idx){
      var isLast = idx === chat.messages.length - 1;
      if (m.role === 'user') {
        var u = document.createElement('div');
        u.className = 'msg user';
        var b = document.createElement('div');
        b.className = 'bubble';
        b.textContent = m.content;
        u.appendChild(b);
        el.messages.appendChild(u);
        return;
      }
      el.messages.appendChild(botNode(m, isLast));
    });
    scrollBottom(true);
  }

  function botNode(m, isLast){
    var row = document.createElement('div');
    row.className = 'msg bot';
    var av = document.createElement('div');
    av.className = 'avatar'; av.textContent = 'أ';
    var wrap = document.createElement('div');
    wrap.style.minWidth = '0';
    var body = document.createElement('div');
    body.className = 'bot-body';
    if (m.error) { body.style.color = '#e11d48'; body.textContent = m.error; }
    else if (m.pending && !m.content) {
      body.innerHTML = '<div class="typing"><i></i><i></i><i></i></div>';
    } else {
      renderRich(body, m.content || '');
    }
    wrap.appendChild(body);
    if (m.sources && m.sources.length) wrap.appendChild(sourcesNode(m.sources));
    if (!m.pending && m.content) wrap.appendChild(actionsNode(m, isLast));
    row.appendChild(av); row.appendChild(wrap);
    if (m.pending) { liveNode = body; liveMsg = m; }
    return row;
  }

  function codeBlock(lang, code){
    var wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    var head = document.createElement('div');
    head.className = 'code-head';
    var l = document.createElement('span');
    l.className = 'lang';
    l.textContent = (lang || 'code').toLowerCase();
    var cp = document.createElement('button');
    cp.type = 'button'; cp.className = 'code-copy'; cp.textContent = 'نسخ';
    cp.addEventListener('click', function(){
      copyText(code).then(function(){
        cp.textContent = 'تم النسخ';
        setTimeout(function(){ cp.textContent = 'نسخ'; }, 1600);
      });
    });
    head.appendChild(l); head.appendChild(cp);
    var pre = document.createElement('pre');
    var cd = document.createElement('code');
    cd.textContent = code;
    pre.appendChild(cd);
    wrap.appendChild(head); wrap.appendChild(pre);
    return wrap;
  }

  function renderRich(node, text){
    node.textContent = '';
    var parts = String(text || '').split('\`\`\`');
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1) {
        var seg = parts[i];
        var nl = seg.indexOf('\\n');
        var lang = '', code = seg;
        if (nl >= 0) { lang = seg.slice(0, nl).trim(); code = seg.slice(nl + 1); }
        node.appendChild(codeBlock(lang, code.replace(/\\s+$/, '')));
      } else {
        var t = parts[i];
        if (!t || !t.trim()) continue;
        var d = document.createElement('div');
        d.className = 'txt';
        d.textContent = t.replace(/^\\n+/, '').replace(/\\n+$/, '');
        node.appendChild(d);
      }
    }
  }

  function paintLive(){
    if (!liveNode || !liveMsg) return;
    liveNode.textContent = liveMsg.content;
    var caret = document.createElement('span');
    caret.className = 'caret';
    liveNode.appendChild(caret);
    var near = el.scroller.scrollHeight - el.scroller.scrollTop - el.scroller.clientHeight < 160;
    if (near) scrollBottom(true);
  }

  function copyText(t){
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(t).catch(function(){ legacyCopy(t); });
    }
    legacyCopy(t); return Promise.resolve();
  }
  function legacyCopy(t){
    var ta = document.createElement('textarea');
    ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function setBusy(v){
    busy = v;
    el.sendBtn.hidden = v;
    el.stopBtn.hidden = !v;
    el.input.disabled = v;
  }

  function payloadFor(chat, upto){
    var msgs = chat.messages.slice(0, upto === undefined ? chat.messages.length : upto);
    return {
      search: 'auto',
      messages: msgs.map(function(m){ return { role: m.role, content: m.content }; })
    };
  }

  function streamReply(chat, msg, upto){
    setBusy(true);
    abortCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var opts = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payloadFor(chat, upto)) };
    if (abortCtl) opts.signal = abortCtl.signal;

    var gotFirst = false;
    var watchdog = setTimeout(function(){
      if (gotFirst || !abortCtl) return;
      try { abortCtl.abort(); } catch (e) {}
      msg.pending = false;
      msg.error = 'الرد اتأخر أكتر من 25 ثانية. جرّبي تاني، ولو اتكرر ابعتيلنا الرسالة دي.';
      setBusy(false); abortCtl = null; save(); renderMessages();
    }, 25000);

    fetch('/api/chat', opts).then(function(res){
      if (!res.ok) {
        return res.json().catch(function(){ return {}; }).then(function(j){
          throw new Error(j.message || 'حصلت مشكلة، جرّب تاني.');
        });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = '';
      function handle(block){
        var ev = 'message', data = '';
        block.split('\\n').forEach(function(line){
          if (line.indexOf('event:') === 0) ev = line.slice(6).trim();
          else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
        });
        if (!data) return;
        var obj;
        try { obj = JSON.parse(data); } catch (e) { return; }
        if (ev === 'sources') {
          msg.sources = obj.sources || [];
          var wrap = liveNode ? liveNode.parentNode : null;
          if (wrap && msg.sources.length && !wrap.querySelector('.sources')) wrap.insertBefore(sourcesNode(msg.sources), wrap.querySelector('.actions'));
        } else if (ev === 'delta') {
          gotFirst = true;
          if (msg.pending && !msg.content) { msg.pending = false; }
          msg.content += (obj.t || '');
          paintLive();
        } else if (ev === 'error') {
          msg.error = obj.message || 'حصلت مشكلة.';
        } else if (ev === 'debug') {
          try { console.log('[chat debug]', obj); } catch (e) {}
        }
      }
      function pump(){
        return reader.read().then(function(r){
          if (r.done) return;
          buf += dec.decode(r.value, { stream: true });
          var i;
          while ((i = buf.indexOf('\\n\\n')) >= 0) {
            var block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            handle(block);
          }
          return pump();
        });
      }
      return pump();
    }).catch(function(e){
      if (e && e.name === 'AbortError') return;
      msg.pending = false;
      msg.error = (e && e.message) ? e.message : 'حصلت مشكلة في الاتصال.';
    }).then(function(){
      clearTimeout(watchdog);
      msg.pending = false;
      if (!msg.content && !msg.error) msg.error = 'مفيش رد وصل. جرّب تاني.';
      setBusy(false);
      abortCtl = null;
      save(); renderChats(); renderMessages();
    });
  }

  function send(text){
    var t = (text || '').trim();
    if (!t || busy) return;
    var chat = ensureChat();
    chat.messages.push({ role: 'user', content: t });
    if (chat.title === 'محادثة جديدة' || !chat.title) chat.title = t.slice(0, 42);
    chat.ts = Date.now();
    var msg = { role: 'assistant', content: '', pending: true };
    chat.messages.push(msg);
    el.input.value = '';
    autoGrow();
    save(); renderChats(); renderMessages();
    scrollBottom(true);
    streamReply(chat, msg, chat.messages.length - 1);
  }

  function regenerate(){
    if (busy) return;
    var chat = currentChat();
    if (!chat || !chat.messages.length) return;
    while (chat.messages.length && chat.messages[chat.messages.length - 1].role === 'assistant') chat.messages.pop();
    if (!chat.messages.length) { renderMessages(); return; }
    var msg = { role: 'assistant', content: '', pending: true };
    chat.messages.push(msg);
    renderMessages();
    streamReply(chat, msg, chat.messages.length - 1);
  }

  function autoGrow(){
    el.input.style.height = 'auto';
    el.input.style.height = Math.min(el.input.scrollHeight, 170) + 'px';
  }

  /* ===== events ===== */
  el.composer.addEventListener('submit', function(ev){ ev.preventDefault(); send(el.input.value); });
  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', function(ev){
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      send(el.input.value);
    }
  });
  el.stopBtn.addEventListener('click', function(){ if (abortCtl) abortCtl.abort(); });
  el.newChat.addEventListener('click', newChat);
  el.menuBtn.addEventListener('click', openSidebar);
  el.backdrop.addEventListener('click', closeSidebar);
  el.themeBtn.addEventListener('click', function(){
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    applyTheme(); save();
  });
  SUGGESTIONS.forEach(function(s){
    var b = document.createElement('button');
    b.className = 'chip'; b.type = 'button'; b.textContent = s;
    b.addEventListener('click', function(){ send(s); });
    el.chips.appendChild(b);
  });

  /* ===== boot ===== */
  load();
  if (!S.chats.length) {
    var c = { id: uid(), title: 'محادثة جديدة', messages: [], ts: Date.now() };
    S.chats.push(c); S.current = c.id;
  }
  if (!S.current) S.current = S.chats[0].id;
  applyTheme(); renderChats(); renderMessages(); autoGrow();
  el.input.focus();
})();
</script>
</body>
</html>`;

function sse(event, data) {
  return 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
}

function json(obj, status, extraHeaders) {
  const headers = Object.assign({ 'content-type': 'application/json; charset=utf-8' }, extraHeaders || {});
  return new Response(JSON.stringify(obj), { status: status || 200, headers });
}

/* ---------- rate limit (best effort, per isolate) ---------- */
const RL = new Map();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function takeToken(ip) {
  const now = Date.now();
  const rec = RL.get(ip) || { h: [], d: [] };
  rec.h = rec.h.filter(t => now - t < HOUR);
  rec.d = rec.d.filter(t => now - t < DAY);
  if (rec.h.length >= 20) {
    const mins = Math.max(1, Math.ceil((HOUR - (now - rec.h[0])) / 60000));
    return { ok: false, retry: mins * 60, message: 'وصلتي للحد الأقصى 20 رسالة في الساعة. جرّبي تاني بعد ' + mins + ' دقيقة.' };
  }
  if (rec.d.length >= 60) {
    return { ok: false, retry: 3600, message: 'وصلتي للحد اليومي للزائر (60 رسالة). بيرجع بعد 24 ساعة.' };
  }
  rec.h.push(now); rec.d.push(now);
  RL.set(ip, rec);
  if (RL.size > 4000) RL.clear();
  return { ok: true };
}

/* ---------- search ---------- */
const FRESH_WORDS = [
  'اليوم', 'النهاردة', 'دلوقتي', 'حالياً', 'حاليا', 'الحين', 'الآن', 'اخر', 'آخر', 'أحدث', 'احدث',
  'جديد', 'أسعار', 'اسعار', 'سعر', 'أخبار', 'اخبار', 'خبر', 'مباراة', 'نتيجة', 'طقس', 'الجو',
  'توقعات', 'امتى', 'متى', 'مين', 'من هو', 'من هي', 'كورس', 'دولار', 'جنيه',
  'today', 'now', 'current', 'latest', 'news', 'price', 'weather', 'score', 'release', 'who is'
];

function looksFresh(text) {
  const t = String(text || '').toLowerCase();
  for (let i = 0; i < FRESH_WORDS.length; i++) {
    if (t.includes(FRESH_WORDS[i])) return true;
  }
  if (/20(2[5-9]|3\d)/.test(t)) return true;
  return false;
}

const CODE_WORDS = [
  'كود', 'برمج', 'برمجة', 'برنامج', 'سكريبت', 'دالة', 'فانكشن', 'وظيفة', 'api', 'باك اند',
  'موقع', 'صفحة', 'واجهة', 'تطبيق', 'بوت', 'لعبة', 'قاعدة بيانات',
  'html', 'css', 'javascript', 'js', 'python', 'php', 'react', 'sql', 'tailwind', 'node',
  'worker', 'code', 'website', 'landing', 'function', 'script', 'app', 'design system'
];

function looksLikeCode(text) {
  const t = String(text || '').toLowerCase();
  if (t.indexOf('```') >= 0) return true;
  for (let i = 0; i < CODE_WORDS.length; i++) if (t.includes(CODE_WORDS[i])) return true;
  return false;
}

async function webSearch(query, env) {
  const headers = { 'content-type': 'application/json' };
  if (env.TAVILY_API_KEY) headers['authorization'] = 'Bearer ' + env.TAVILY_API_KEY;
  else headers['x-tavily-access-mode'] = 'keyless';

  const isAr = /[\u0600-\u06FF]/.test(query);
  const payload = {
    query: query.slice(0, 400),
    search_depth: 'basic',
    max_results: 4,
    include_answer: false,
    topic: 'general'
  };
  if (isAr) { payload.country = 'egypt'; payload.language = 'ar'; }

  let data = null;
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers, body: JSON.stringify(payload)
    });
    if (!res.ok) return { sources: [], context: '' };
    data = await res.json();
  } catch (e) {
    return { sources: [], context: '' };
  }

  const results = (data && Array.isArray(data.results)) ? data.results.slice(0, 4) : [];
  if (!results.length) return { sources: [], context: '' };

  const sources = results.map(r => ({ title: (r.title || r.url || '').slice(0, 90), url: r.url || '' }));
  const today = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full' }).format(new Date());
  let context = '=== نتايج بحث حديثة من الإنترنت (تاريخ النهاردة: ' + today + ') ===\n';
  results.forEach((r, i) => {
    context += '[' + (i + 1) + '] ' + (r.title || '') + '\n';
    context += 'الرابط: ' + (r.url || '') + '\n';
    context += 'المقتطف: ' + String(r.content || '').replace(/\s+/g, ' ').slice(0, 600) + '\n\n';
  });
  context += '=== نهاية النتايج ===\n';
  context += 'استخدم النتايج دي للمعلومات الحديثة، واكتب رقم المصدر بين قوسين زي [1] بعد المعلومة. لو النتايج مش مفيدة قول إنك مش لاقي معلومة حديثة.';
  return { sources, context: context.slice(0, 3500) };
}

/* بعض الموديلات بترفض دور system؛ لو حصل ده بنحط التعليمات في أول رسالة user ونجرب تاني */
function mergeSystem(messages) {
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const rest = messages.filter(m => m.role !== 'system');
  if (!sys) return rest;
  if (!rest.length) return [{ role: 'user', content: sys }];
  const first = rest[0];
  return [{ role: first.role, content: sys + '\n\n' + first.content }].concat(rest.slice(1));
}

function isQuotaError(e) {
  const s = String((e && (e.message || e)) || '');
  return /3036|429|quota|neuron|allocation/i.test(s);
}

async function runAI(env, model, chatMessages, maxTokens) {
  const opts = { messages: chatMessages, stream: true, max_completion_tokens: maxTokens || MAX_TOKENS, temperature: 0.5 };
  try {
    return await env.AI.run(model, opts);
  } catch (e) {
    if (isQuotaError(e)) throw e;
    return await env.AI.run(model, Object.assign({}, opts, { messages: mergeSystem(chatMessages) }));
  }
}

async function runPlain(env, model, chatMessages, maxTokens) {
  return env.AI.run(model, { messages: chatMessages, max_completion_tokens: maxTokens || MAX_TOKENS, temperature: 0.5 });
}

/* ---------- errors ---------- */
function errCode(e) {
  const s = String((e && (e.message || e)) || '');
  if (e && e.code != null) return String(e.code);
  const m = s.match(/\b(\d{4})\b/);
  return m ? m[1] : '';
}

function friendly(e) {
  const s = String((e && (e.message || e.status || e)) || '');
  const code = errCode(e);
  const tail = code ? ' (كود ' + code + ')' : '';
  if (/3036|429|quota|neuron|allocation/i.test(s)) {
    return 'خلص الحد اليومي المجاني للشات. بيرجع تلقائي الساعة 2 بالليل بتوقيت مصر. جرّب بكرة.';
  }
  return 'الموديل مش راضي يرد دلوقتي' + tail + '. جرّب تاني بعد لحظة.';
}

function errTag(e, model) {
  const code = errCode(e);
  return 'ERR ' + model + (code ? ' [' + code + '] ' : ' ') + String((e && e.message) || e).slice(0, 140);
}

function safeSample(obj) {
  try {
    if (typeof obj === 'string') return obj.slice(0, 240);
    return JSON.stringify(obj).slice(0, 240);
  } catch (e) { return ''; }
}

/* ---------- reading model output (كل الأشكال) ---------- */
function textFrom(obj, depth) {
  if (obj == null || depth > 5) return '';
  if (typeof obj === 'string') return obj;
  if (typeof obj === 'number' || typeof obj === 'boolean') return '';
  if (Array.isArray(obj)) {
    let out = '';
    for (let i = 0; i < obj.length; i++) out += textFrom(obj[i], depth + 1);
    return out;
  }
  if (typeof obj !== 'object') return '';
  if (Array.isArray(obj.choices) && obj.choices.length) {
    const ch = obj.choices[0] || {};
    const t = textFrom(ch.delta, depth + 1) || textFrom(ch.message, depth + 1) || textFrom(ch.text, depth + 1);
    if (t) return t;
  }
  const keys = ['content', 'response', 'response_text', 'text', 'output_text', 'result', 'message', 'delta'];
  for (let i = 0; i < keys.length; i++) {
    const v = obj[keys[i]];
    if (v != null) {
      const t = textFrom(v, depth + 1);
      if (t) return t;
    }
  }
  return '';
}

function reasoningFrom(obj, depth) {
  if (obj == null || depth > 5 || typeof obj !== 'object') return '';
  if (Array.isArray(obj.choices) && obj.choices.length) {
    const ch = obj.choices[0] || {};
    const d = ch.delta || ch.message || {};
    if (typeof d.reasoning === 'string') return d.reasoning;
    if (typeof d.reasoning_content === 'string') return d.reasoning_content;
  }
  if (typeof obj.reasoning === 'string') return obj.reasoning;
  if (typeof obj.reasoning_content === 'string') return obj.reasoning_content;
  return '';
}

/* ---------- streaming ---------- */
function handleLine(line, sink) {
  let payload = line.trim();
  if (!payload) return;
  if (payload.indexOf('data:') === 0) payload = payload.slice(5).trim();
  if (!payload || payload === '[DONE]') return;
  if (payload.charAt(0) !== '{') return;
  let obj;
  try { obj = JSON.parse(payload); } catch (e) { return; }
  const text = textFrom(obj, 0);
  const reasoning = reasoningFrom(obj, 0);
  sink.chunks++;
  if (!sink.sample) sink.sample = payload.slice(0, 240);
  if (reasoning) sink.reasoning += reasoning;
  if (text) {
    sink.text += text;
    return text;
  }
  return '';
}

async function pipeAI(stream, writer, enc, sink, deadlineMs, startedAt) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    let chunk;
    if (!sink.text && deadlineMs) {
      // الموديل لسه مبدأش يكتب: بنستنى بحد أقصى لحد المهلة، حتى لو الستريم ساكت
      const left = deadlineMs - (Date.now() - startedAt);
      if (left <= 0) { try { await reader.cancel(); } catch (e) {} break; }
      chunk = await Promise.race([
        reader.read().catch(() => ({ done: true })),
        new Promise(r => setTimeout(() => r({ timeout: true }), left))
      ]);
      if (chunk && chunk.timeout) { try { await reader.cancel(); } catch (e) {} break; }
    } else {
      chunk = await reader.read();
    }
    if (!chunk || chunk.done) break;
    buf += dec.decode(chunk.value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const t = handleLine(line, sink);
      if (t) await writer.write(enc.encode(sse('delta', { t })));
    }
  }
  if (buf.trim()) {
    const t = handleLine(buf, sink);
    if (t) await writer.write(enc.encode(sse('delta', { t })));
  }
}

async function handleChat(request, env) {
  let body;
  try { body = await request.json(); } catch (e) { return json({ message: 'الطلب مش مظبوط.' }, 400); }

  const raw = Array.isArray(body.messages) ? body.messages : [];
  const clean = raw.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim());
  const lastRaw = clean.length ? clean[clean.length - 1].content : '';
  const recent = clean.slice(-4).map(m => m.content).join('\n');
  const wantsCode = looksLikeCode(lastRaw) || recent.indexOf('```') >= 0;
  const maxTokens = wantsCode ? CODE_MAX_TOKENS : MAX_TOKENS;
  const histChars = wantsCode ? HISTORY_CHARS_CODE : HISTORY_CHARS;
  const messages = clean
    .slice(-HISTORY_MESSAGES)
    .map(m => ({ role: m.role, content: m.content.slice(0, histChars) }));

  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return json({ message: 'ابعت سؤال الأول.' }, 400);
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  const lim = takeToken(ip);
  if (!lim.ok) return json({ message: lim.message }, 429, { 'retry-after': String(lim.retry) });

  const t0 = Date.now();
  const lastUser = messages[messages.length - 1].content;

  // البحث تلقائي بس: بنشغله لو السؤال حساس للوقت (أخبار/أسعار/النهاردة...)
  const wantSearch = looksFresh(lastUser);

  let sources = [];
  let context = '';
  if (wantSearch) {
    try {
      const found = await webSearch(lastUser, env);
      sources = found.sources;
      context = found.context;
    } catch (e) {}
  }

  const sys = context ? SYSTEM_TEXT + '\n\n' + context : SYSTEM_TEXT;
  const chatMessages = [{ role: 'system', content: sys }].concat(messages);

  const enc = new TextEncoder();
  const deadline = Number(env.STREAM_DEADLINE_MS) || STREAM_DEADLINE_MS;
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const sink = { text: '', reasoning: '', chunks: 0, sample: '', model: '', quota: '' };
  const write = (ev, data) => writer.write(enc.encode(sse(ev, data)));

  (async () => {
    try {
      if (sources.length) await write('sources', { sources });

      for (let i = 0; i < MODELS.length; i++) {
        if (Date.now() - t0 > TOTAL_BUDGET_MS) break;
        const model = MODELS[i];
        const started = Date.now();
        const before = sink.text.length;

        let ai = null;
        try {
          ai = await runAI(env, model, chatMessages, maxTokens);
        } catch (e) {
          if (isQuotaError(e)) { sink.quota = friendly(e); break; }
          sink.sample = sink.sample || errTag(e, model);
          continue;
        }

        try {
          if (ai && typeof ai.getReader === 'function') {
            await pipeAI(ai, writer, enc, sink, deadline, started);
          } else {
            const t = textFrom(ai, 0);
            if (t) { sink.text += t; await write('delta', { t }); }
            else sink.sample = sink.sample || safeSample(ai);
          }
        } catch (e) {
          sink.sample = sink.sample || errTag(e, model);
        }

        if (sink.text.length > before) { sink.model = model; break; }

        // مفيش نص من الستريم: نجرب نفس الموديل مرة واحدة من غير ستريم
        if (Date.now() - t0 > TOTAL_BUDGET_MS) break;
        try {
          const plain = await runPlain(env, model, chatMessages, maxTokens);
          const t = textFrom(plain, 0);
          if (t) { sink.text += t; sink.model = model; await write('delta', { t }); break; }
          sink.sample = sink.sample || safeSample(plain);
        } catch (e) {
          if (isQuotaError(e)) { sink.quota = friendly(e); break; }
          sink.sample = sink.sample || errTag(e, model);
        }
      }

      // آخر حل: لو الموديل كتب تفكير بس من غير رد، نعرض التفكير بدل ما نسيبها فاضية
      if (!sink.text && sink.reasoning) {
        sink.text = sink.reasoning;
        await write('delta', { t: sink.text });
      }

      if (!sink.text) {
        const msg = sink.quota || ('مفيش رد من الموديل. جرّبي تاني بعد لحظة.' + (sink.sample ? ' (تفاصيل: ' + String(sink.sample).slice(0, 120) + ')' : ''));
        await write('error', { message: msg });
      }

      await write('debug', {
        model: sink.model || MODELS[0],
        chunks: sink.chunks,
        chars: sink.text.length,
        ms: Date.now() - t0,
        sample: (sink.sample || '').slice(0, 200)
      });
      await write('done', {});
    } catch (e) {
      try { await write('error', { message: friendly(e) }); } catch (e2) {}
    } finally {
      try { await writer.close(); } catch (e3) {}
    }
  })();

  return new Response(readable, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      'connection': 'keep-alive'
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return new Response(PAGE, {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
      });
    }
    if (request.method === 'POST' && url.pathname === '/api/chat') {
      return handleChat(request, env);
    }
    if (url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain' } });
    }
    return new Response('Not found', { status: 404 });
  }
};
