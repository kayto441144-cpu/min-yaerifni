// إعداد الاتصال: ضع بيانات مشروع Supabase هنا بعد إنشائه.
const SUPABASE_URL = "https://bwvcolluclfiusrnwunz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_37evPHvrNdNgdV97mf2Pow_4M-nYM6j";
const configured = SUPABASE_URL.startsWith("https://") && SUPABASE_URL.endsWith(".supabase.co") && SUPABASE_ANON_KEY.startsWith("sb_publishable_");
const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const $ = id => document.getElementById(id);
const screens = ["home","create","created","join","answer","result","leaderboard","account","my-quizzes"];
let activeQuiz = null, lastResult = null, currentLink = "";
function show(id){screens.forEach(s=>$(s).classList.toggle("hidden",s!==id));window.scrollTo({top:0,behavior:"smooth"});}
let currentUser = null;

async function checkSession(){
  if(!db) return;
  const {data} = await db.auth.getSession();
  currentUser = data.session?.user || null;
}

async function registerAccount(email,password){
  const {data,error} = await db.auth.signUp({
    email: email.trim(),
    password
  });

  if(error) throw error;

  if(data.session){
    currentUser = data.user;
    show("home");
  }else{
    currentUser = null;
    throw Error("تم إنشاء حسابك! افتح بريدك الإلكتروني واضغط Confirm your email، ثم سجّل الدخول.");
  }

  return data;
}

async function loginAccount(email,password){
  const {data,error} = await db.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if(error) throw error;

  currentUser = data.user;

  const pendingCode = sessionStorage.getItem("pendingQuizCode");

  if(pendingCode){
    sessionStorage.removeItem("pendingQuizCode");
    await loadQuiz(pendingCode);
  }else{
    show("home");
  }
}
async function logoutAccount(){
  const {error} = await db.auth.signOut();
  if(error) throw error;
  currentUser = null;
}function needDb(){if(!db){alert("الموقع يحتاج ربط قاعدة البيانات أولاً. اتبع خطوات ملف README_AR.txt.");return false;}return true;}
function clean(v){return String(v||"").trim();}
function safeText(el,text){el.textContent=text;}
function shareUrl(code){return location.origin+location.pathname+"?q="+encodeURIComponent(code);}
function parseCode(value){let v=clean(value);try{if(v.includes("?")){const u=new URL(v);v=u.searchParams.get("q")||v;}}catch{}return v.toUpperCase();}
$("create-start").onclick=async()=>{
  await checkSession();

  if(!currentUser){
    $("account-message").textContent="⚠️ تنبيه: إذا لم تسجل الدخول، فلن يُحفظ اختبارك ضمن اختبارات حسابك. سجّل الدخول أولاً.";
    show("account");
    return;
  }

  show("create");
  if(!$("questions-editor").children.length)addQuestion();
};
$("open-code").onclick=()=>show("join");
document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>show(b.dataset.go));
$("add-question").onclick=addQuestion;
function addQuestion(){
 const box=$("questions-editor");if(box.children.length>=10)return;
 const n=box.children.length+1, card=document.createElement("div");card.className="question-card";
 card.innerHTML=`<div class="qhead"><span>السؤال ${n}</span><button class="remove-q" type="button">حذف</button></div>
 <input class="qtext" maxlength="110" placeholder="اكتب سؤالك هنا">
 <div class="option-row"><input type="radio" name="correct-${n}" value="0" checked><input type="text" class="opt" maxlength="55" placeholder="الخيار الأول"></div>
 <div class="option-row"><input type="radio" name="correct-${n}" value="1"><input type="text" class="opt" maxlength="55" placeholder="الخيار الثاني"></div>
 <div class="option-row"><input type="radio" name="correct-${n}" value="2"><input type="text" class="opt" maxlength="55" placeholder="الخيار الثالث"></div>
 <div class="option-row"><input type="radio" name="correct-${n}" value="3"><input type="text" class="opt" maxlength="55" placeholder="الخيار الرابع"></div>
 <small class="muted">حدد الدائرة بجانب الإجابة الصحيحة.</small>`;
 card.querySelector(".remove-q").onclick=()=>{card.remove();renumber();};
 box.appendChild(card);renumber();
}
function renumber(){[...$("questions-editor").children].forEach((c,i)=>{c.querySelector(".qhead span").textContent=`السؤال ${i+1}`;});$("question-count").textContent=`${$("questions-editor").children.length} / 10`;$("add-question").disabled=$("questions-editor").children.length>=10;}
function readQuestions(){
 const cards=[...$("questions-editor").children];if(cards.length<3)throw Error("أضف 3 أسئلة على الأقل.");
 return cards.map((c,i)=>{const prompt=clean(c.querySelector(".qtext").value),opts=[...c.querySelectorAll(".opt")].map(x=>clean(x.value)),correct=Number(c.querySelector('input[type=radio]:checked').value);
 if(!prompt||opts.some(x=>!x)||new Set(opts).size!==4)throw Error(`أكمل السؤال ${i+1} وأدخل أربعة خيارات مختلفة.`);
 return {prompt,options:opts,correct_index:correct};});
}
$("publish-quiz").onclick=async()=>{
 $("create-error").textContent="";
 if(!needDb())return;
 try{
  const owner=clean($("owner-name").value),title=clean($("quiz-title").value),questions=readQuestions();
  if(owner.length<2)throw Error("اكتب اسماً من حرفين على الأقل.");
  if(!title)throw Error("اكتب عنوان الاختبار.");
  $("publish-quiz").disabled=true;$("publish-quiz").textContent="جارٍ إنشاء الاختبار...";
  await checkSession();
if(!currentUser)throw Error("يجب تسجيل الدخول أولاً حتى تتمكن من حفظ اختبارك.");
const {data,error}=await db.rpc("create_quiz",{p_owner_name:owner,p_title:title,p_questions:questions});
  if(error)throw error;
  activeQuiz={code:data,owner_name:owner,title};currentLink=shareUrl(data);
  safeText($("created-title"),title);safeText($("share-link"),currentLink);show("created");
 }catch(e){$("create-error").textContent=e.message||"حدث خطأ، حاول مرة أخرى.";}
 finally{$("publish-quiz").disabled=false;$("publish-quiz").textContent="أنشئ الرابط";}
};
async function loadQuiz(code){
 if(!needDb())return false;
 await checkSession();
 if(!currentUser){
  sessionStorage.setItem("pendingQuizCode",code);
  $("account-message").textContent="🔒 يجب تسجيل الدخول أولاً حتى تتمكن من تجربة الاختبار.";
  show("account");
  return false;
 }
 const {data,error}=await db.rpc("get_quiz",{p_code:code});
 if(error||!data)throw Error("لم نعثر على الاختبار. تأكد من الرابط.");
 activeQuiz=data;activeQuiz.code=code;
 safeText($("answer-title"),data.title);safeText($("answer-subtitle"),`اختبار أنشأه ${data.owner_name}`);
 const area=$("answer-questions");area.innerHTML="";
 data.questions.forEach((q,i)=>{
  const card=document.createElement("div");card.className="question-card";
  const h=document.createElement("h3");h.textContent=`${i+1}. ${q.prompt}`;card.appendChild(h);
  q.options.forEach((o,j)=>{const lab=document.createElement("label");lab.className="option-row";const radio=document.createElement("input");radio.type="radio";radio.name=`answer-${i}`;radio.value=j;const span=document.createElement("span");span.textContent=o;lab.append(radio,span);card.appendChild(lab);});
  area.appendChild(card);
 });
 show("answer");return true;
}
$("load-by-code").onclick=async()=>{try{$("join-error").textContent="";await loadQuiz(parseCode($("quiz-code-input").value));}catch(e){$("join-error").textContent=e.message;}};
$("submit-answers").onclick=async()=>{
 try{
  const player=clean($("player-name").value);if(player.length<2)throw Error("اكتب اسماً من حرفين على الأقل.");
  const answers=activeQuiz.questions.map((q,i)=>{const v=document.querySelector(`input[name="answer-${i}"]:checked`);if(!v)throw Error(`أجب عن السؤال رقم ${i+1}.`);return Number(v.value);});
  $("submit-answers").disabled=true;
  const {data,error}=await db.rpc("submit_quiz",{p_code:activeQuiz.code,p_player_name:player,p_answers:answers});
  if(error)throw error;lastResult=data;
  safeText($("result-score"),`${data.score} من ${data.total} — ${data.percent}%`);
  safeText($("result-message"),data.message);show("result");
 }catch(e){$("answer-error").textContent=e.message||"تعذر إرسال الإجابات.";}
 finally{$("submit-answers").disabled=false;}
};
async function showBoard(){
 if(!needDb()||!activeQuiz)return;
 const {data,error}=await db.rpc("get_leaderboard",{p_code:activeQuiz.code});
 if(error){alert("تعذر تحميل الترتيب.");return;}
 safeText($("board-title"),activeQuiz.title);safeText($("board-subtitle"),`ترتيب المشاركين في اختبار ${activeQuiz.owner_name}`);
 const list=$("board-list");list.innerHTML="";
 if(!data.length){list.innerHTML='<div class="empty">لا توجد نتائج بعد. شارك الاختبار ليبدأ التحدي!</div>';}
 data.forEach((r,i)=>{const item=document.createElement("div");item.className="board-item";const rank=document.createElement("div");rank.className="rank";rank.textContent=["🥇","🥈","🥉"][i]||i+1;const name=document.createElement("div");name.className="board-name";name.textContent=r.player_name;const score=document.createElement("div");score.className="board-score";score.textContent=`${r.score}/${r.total}`;item.append(rank,name,score);list.appendChild(item);});
 show("leaderboard");
}
$("show-results").onclick=showBoard;$("result-board").onclick=showBoard;
$("result-again").onclick=()=>{show("home");};
$("copy-link").onclick=async()=>{try{await navigator.clipboard.writeText(currentLink);$("copy-status").textContent="تم نسخ الرابط!";}catch{$("copy-status").textContent="اضغط مطولاً على الرابط لنسخه."; }};
$("share-native").onclick=async()=>{if(navigator.share)await navigator.share({title:activeQuiz.title,text:"شارك في اختباري!",url:currentLink});else $("copy-link").click();};
$("board-share").onclick=()=>$("share-native").click();
const params=new URLSearchParams(location.search),initialCode=params.get("q");
if(initialCode){loadQuiz(parseCode(initialCode)).catch(e=>{show("join");$("join-error").textContent=e.message;});}
$("register-btn").onclick=async()=>{
 try{
  const email=clean($("account-email").value);
  const password=$("account-password").value;
  if(!email||password.length<6)throw Error("أدخل بريداً إلكترونياً وكلمة مرور من 6 أحرف على الأقل.");
  await registerAccount(email,password);
  $("account-message").textContent="تم إنشاء الحساب بنجاح!";
 }catch(e){$("account-message").textContent=e.message;}
};

$("login-btn").onclick=async()=>{
 try{
  const email=clean($("account-email").value);
  const password=$("account-password").value;
  await loginAccount(email,password);
  $("account-message").textContent="تم تسجيل الدخول بنجاح!";
 }catch(e){$("account-message").textContent=e.message;}
};

$("logout-btn").onclick=async()=>{
 try{
  await logoutAccount();
  $("account-message").textContent="تم تسجيل الخروج.";
 }catch(e){$("account-message").textContent=e.message;}
};

checkSession();
async function loadMyQuizzes(){
  if(!db) return;

  await checkSession();

  if(!currentUser){
    $("account-message").textContent="سجّل الدخول أولاً.";
    show("account");
    return;
  }

  const box=$("my-quizzes-list");
  box.textContent="جارٍ تحميل اختباراتك...";

  const {data,error}=await db.rpc("get_my_quizzes");

  if(error){
    box.textContent="حدث خطأ: "+error.message;
    return;
  }

  box.innerHTML="";

  if(!data || data.length===0){
    box.textContent="لم تنشئ أي اختبار بعد.";
    return;
  }

  data.forEach(q=>{
    const btn=document.createElement("button");
    btn.className="btn secondary full";
    btn.textContent="📋 "+q.title;
    btn.onclick=()=>loadMyQuizResults(q.id);
    box.appendChild(btn);
  });
}

$("my-quizzes").querySelector(".back").onclick=()=>show("home");

async function loadMyQuizResults(id){
  const box=$("my-quiz-results");
  box.textContent="جارٍ تحميل المشاركين...";

  const {data,error}=await db.rpc("get_my_quiz_results",{
    p_quiz_id:id
  });

  if(error){
    box.textContent="حدث خطأ: "+error.message;
    return;
  }

  box.innerHTML="";

  if(!data || data.length===0){
    box.textContent="لم يشارك أحد في هذا الاختبار بعد.";
    return;
  }

  data.forEach(r=>{
    const item=document.createElement("p");
    item.textContent="👤 "+r.player_name+" — "+r.score+"/"+r.total;
    box.appendChild(item);
  });
}
