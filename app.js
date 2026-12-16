const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
  const user = tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (user) {
    document.getElementById("user-badge").textContent =
      `${user.first_name || ""} ${user.last_name || ""} (ID: ${user.id})`.trim();
  }
}

const CATALOG = [
  {
    id: "it_digital_tech",
    name: "Axborot tizimlari va raqamli texnologiyalar",
    description: "3 ta alohida bo‘lim: 300 ta yakuniy savol, 128 talik oraliq bank (nazariy + amaliy) va 4 ta mustaqil topshiriq.",
    sections: [
      {
        id: "it_final_300",
        title: "1-bo‘lim: Yakuniy nazorat savollari (300 ta)",
        info: "Qiyinlik darajasi, mashg‘ulot turi, mavzu raqami va tayanch tushunchalar bilan.",
        sampleQuestions: [
          "1. Kompyuter savodxonligi deganda nimani tushunasiz? (kompyuter va raqamli vositalardan samarali foydalana olish, bilim va ko‘nikma, axborot bilan ishlash, xavfsizlik)",
          "2. Ma’lumot (data) va axborot (information) tushunchalarining farqi nimada? (ma’lumot — xom faktlar, axborot — qayta ishlangan va ma’noli, kontekst, misol: ballar ro‘yxati va o‘rtacha ball)",
          "5. “GIGO” (axlat kirsa — axlat chiqadi) tamoyili nimani bildiradi? (kirish ma’lumotining sifati, noto‘g‘ri kirish — noto‘g‘ri natija, tekshirish, ishonchlilik)"
        ]
      },
      {
        id: "it_midterm_128",
        title: "2-bo‘lim: Oraliq nazorat banki (105 nazariy + 23 amaliy)",
        info: "Windows, MS Office va Google ilovalari ruscha menyu/buyruq nomlari bilan (Файл, Вставка, Сводная таблица va h.k.).",
        sampleQuestions: [
          "1. Ma’lumot (Data) va axborot (Information) o‘rtasidagi farq nima? „41, 39, 40“ sonlarini ma’lumot va axborot sifatida qanday izohlash mumkin?",
          "20. 3-2-1 backup qoidasi nima? Talaba uchun amaliy misol keltiring.",
          "106) Amaliy topshiriq: Word hujjatiga parol qo‘ying va uni yopib qayta ochganda parol so‘ralishini ko‘rsating."
        ]
      },
      {
        id: "it_independent",
        title: "3-bo‘lim: Mustaqil ta’lim topshiriqlari (4 ta)",
        info: "18–20 slaydli taqdimot, AI taqdimot, 5+ daqiqalik videodars va 40–60 soniyali 9:16 AI videorolik.",
        sampleQuestions: [
          "1-topshiriq: Mustaqil taqdimot tayyorlash (kamida 18–20 slayd, oxirgi slaydda manbalar).",
          "3-topshiriq: Mustaqil videodars tayyorlash (kamida 5:00 daqiqa, talabaning o‘zi ko‘rinib tushuntiradi).",
          "4-topshiriq: AI yordamida videorolik yaratish (40–60 soniya, vertikal 9:16 format)."
        ]
      }
    ]
  },
  {
    id: "edu_culture",
    name: "Ta’lim, jamiyat, madaniyat",
    description: "Kunduzgi, sirtqi va kechki ta’lim shakllari uchun yakuniy nazorat savollari/mavzulari (alohida baza).",
    sections: [
      {
        id: "edu_final",
        title: "1-bo‘lim: Yakuniy nazorat savollari",
        info: "Qonunchilik moddalari, allomalar merosi, madaniyat va ma’naviyat mavzulari.",
        sampleQuestions: [
          "56-modda. Ijtimoiy reabilitatsiyaga muhtoj boʻlgan bolalarni (shaxslarni) oʻqitish va tarbiyalash.",
          "“Ajdodlarimiz merosi – ta’lim-tarbiya asosi” degan iborani izohlang.",
          "“Ma’naviy jasorat” deganda nimani tushunasiz?"
        ]
      }
    ]
  }
];

let currentSubject = null;
let currentSection = null;
let currentIndex = 0;

const viewSubjects = document.getElementById("view-subjects");
const viewSections = document.getElementById("view-sections");
const viewQuiz = document.getElementById("view-quiz");

function showView(target) {
  [viewSubjects, viewSections, viewQuiz].forEach((el) => el.classList.add("hidden"));
  target.classList.remove("hidden");
}

function renderSubjects() {
  const container = document.getElementById("subjects-list");
  container.innerHTML = "";
  CATALOG.forEach((subj) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="meta">${subj.sections.length} ta alohida bo‘lim</div>
      <h3>${subj.name}</h3>
      <p>${subj.description}</p>
      <button class="btn-primary">Bo‘limlarni ochish</button>
    `;
    card.querySelector("button").addEventListener("click", () => openSubject(subj));
    container.appendChild(card);
  });
}

function openSubject(subj) {
  currentSubject = subj;
  document.getElementById("selected-subject-title").textContent = subj.name;
  const container = document.getElementById("sections-list");
  container.innerHTML = "";
  subj.sections.forEach((sec) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h3>${sec.title}</h3>
      <p>${sec.info}</p>
      <button class="btn-primary">Bo‘limni boshlash</button>
    `;
    card.querySelector("button").addEventListener("click", () => startSection(sec));
    container.appendChild(card);
  });
  showView(viewSections);
}

function startSection(sec) {
  currentSection = sec;
  currentIndex = 0;
  renderQuestion();
  showView(viewQuiz);
}

function renderQuestion() {
  const qList = currentSection.sampleQuestions;
  document.getElementById("quiz-progress").textContent =
    `Namuna ${currentIndex + 1} / ${qList.length}`;
  document.getElementById("quiz-card").innerHTML = `
    <div class="meta">${currentSection.title}</div>
    <p style="color:#f8fafc; font-size:15px; margin-bottom:0;">${qList[currentIndex]}</p>
  `;
}

document.getElementById("btn-next-question").addEventListener("click", () => {
  const len = currentSection.sampleQuestions.length;
  currentIndex = (currentIndex + 1) % len;
  renderQuestion();
});

document.getElementById("btn-back-subjects").addEventListener("click", () => showView(viewSubjects));
document.getElementById("btn-back-sections").addEventListener("click", () => openSubject(currentSubject));

renderSubjects();
