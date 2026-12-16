export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Telegram-Init-Data',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // API marshrutlari
    if (url.pathname.startsWith('/api/')) {
      try {
        const initData = request.headers.get('X-Telegram-Init-Data') || '';
        const user = await verifyTelegramWebAppData(initData, env.BOT_TOKEN);
        
        if (!user) {
          return jsonResponse({ error: 'Ruxsat etilmagan kirish (Invalid Telegram initData)' }, 401, corsHeaders);
        }

        // 1. Foydalanuvchi holati va fanlar ro'yxatini olish
        if (url.pathname === '/api/me' && request.method === 'GET') {
          await env.DB.prepare(
            'INSERT OR IGNORE INTO users (telegram_id, username, first_name) VALUES (?, ?, ?)'
          ).bind(user.id, user.username || '', user.first_name || '').run();

          const dbUser = await env.DB.prepare('SELECT * FROM users WHERE telegram_id = ?').bind(user.id).first();
          const subjects = await env.DB.prepare('SELECT * FROM subjects').all();
          const subs = await env.DB.prepare('SELECT subject_id, status FROM subscriptions WHERE telegram_id = ?').bind(user.id).all();

          const subMap = {};
          for (const s of subs.results) subMap[s.subject_id] = s.status;

          const resultSubjects = subjects.results.map(sub => ({
            ...sub,
            status: subMap[sub.id] || 'locked' // 'locked', 'pending', 'paid'
          }));

          return jsonResponse({
            user: dbUser,
            subjects: resultSubjects
          }, 200, corsHeaders);
        }

        // 2. Sotib olingan fan savollarini olish (Faqat 'paid' bo'lsa!)
        if (url.pathname === '/api/questions' && request.method === 'GET') {
          const subjectId = url.searchParams.get('subject_id');
          const sub = await env.DB.prepare(
            'SELECT status FROM subscriptions WHERE telegram_id = ? AND subject_id = ?'
          ).bind(user.id, subjectId).first();

          if (!sub || sub.status !== 'paid') {
            return jsonResponse({ error: 'Ushbu fan uchun tarif sotib olinmagan!' }, 403, corsHeaders);
          }

          // Savollar JSON faylidan o'qiladi (yoki D1 dan)
          const assetUrl = new URL(`/data/${subjectId}.json`, request.url);
          const qRes = await env.ASSETS.fetch(assetUrl);
          if (!qRes.ok) {
            return jsonResponse({ error: 'Savollar bazasi topilmadi' }, 404, corsHeaders);
          }
          const questions = await qRes.json();
          return jsonResponse({ questions }, 200, corsHeaders);
        }

        return jsonResponse({ error: 'Endpoint topilmadi' }, 404, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err.message }, 500, corsHeaders);
      }
    }

    // Telegram Bot Webhook (Kontakt qabul qilish va Admin tasdiqlash uchun)
    if (url.pathname === '/webhook/telegram' && request.method === 'POST') {
      const update = await request.json();
      await handleTelegramUpdate(update, env);
      return new Response('OK', { status: 200 });
    }

    // Qolgan barcha so'rovlar uchun Frontend (HTML/CSS/JS) ni qaytarish
    return env.ASSETS.fetch(request);
  }
};

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

// Telegram WebApp initData kriptografik tekshiruvi (HMAC-SHA256)
async function verifyTelegramWebAppData(telegramInitData, botToken) {
  if (!telegramInitData || !botToken) return null;
  const urlParams = new URLSearchParams(telegramInitData);
  const hash = urlParams.get('hash');
  if (!hash) return null;
  urlParams.delete('hash');

  const keys = Array.from(urlParams.keys()).sort();
  const dataCheckString = keys.map(key => `${key}=${urlParams.get(key)}`).join('\n');

  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    'raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
  const signatureKey = await crypto.subtle.importKey(
    'raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', signatureKey, encoder.encode(dataCheckString));
  const hexHash = Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, '0')).join('');

  if (hexHash !== hash) return null;
  return JSON.parse(urlParams.get('user'));
}

// Telegram Bot xabarlarini qayta ishlash
async function handleTelegramUpdate(update, env) {
  const msg = update.message;
  if (!msg) return;

  const chatId = msg.chat.id;
  const text = msg.text || '';

  // /start komandasi
  if (text.startsWith('/start')) {
    const user = await env.DB.prepare('SELECT phone_number FROM users WHERE telegram_id = ?').bind(chatId).first();
    if (!user || !user.phone_number) {
      await sendTelegram(env.BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: "👋 Assalomu alaykum! Yakuniy nazorat testlaridan foydalanish uchun avval Telegram raqamingizni tasdiqlang (1 kishi = 1 akkaunt):",
        reply_markup: {
          keyboard: [[{ text: "📱 Telefon raqamni yuborish", request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true
        }
      });
    } else {
      await sendMiniAppButton(env.BOT_TOKEN, chatId, env.WEBAPP_URL);
    }
  }

  // Kontakt yuborilganda
  if (msg.contact) {
    if (msg.contact.user_id !== msg.from.id) {
      await sendTelegram(env.BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: "❌ Iltimos, faqat o'zingizning shaxsiy Telegram raqamingizni tugma orqali yuboring!"
      });
      return;
    }
    await env.DB.prepare(
      'INSERT INTO users (telegram_id, username, first_name, phone_number) VALUES (?, ?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET phone_number = excluded.phone_number'
    ).bind(msg.from.id, msg.from.username || '', msg.from.first_name || '', msg.contact.phone_number).run();

    await sendTelegram(env.BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      text: "✅ Raqamingiz muvaffaqiyatli tasdiqlandi!",
      reply_markup: { remove_keyboard: true }
    });
    await sendMiniAppButton(env.BOT_TOKEN, chatId, env.WEBAPP_URL);
  }
}

async function sendMiniAppButton(token, chatId, webAppUrl) {
  await sendTelegram(token, 'sendMessage', {
    chat_id: chatId,
    text: "🎓 Yakuniy nazorat testlari platformasiga xush kelibsiz! Quyidagi tugma orqali ilovani oching:",
    reply_markup: {
      inline_keyboard: [[{ text: "🚀 Testlarni boshlash (Mini App)", web_app: { url: webAppUrl } }]]
    }
  });
}

async function sendTelegram(token, method, body) {
  await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}
