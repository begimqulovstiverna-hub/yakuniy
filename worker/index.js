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

    // 1. To'lov shlyuzidan avtomatik tasdiq keladigan webhook (Click / Payme / Tashqi servis)
    if (url.pathname === '/api/payment/callback' && request.method === 'POST') {
      try {
        const body = await request.json();
        // Xavfsizlik uchun maxfiy kalit tekshiruvi (Cloudflare Secrets da PAYMENT_SECRET qo'yiladi)
        const secretHeader = request.headers.get('X-Payment-Secret');
        if (env.PAYMENT_SECRET && secretHeader !== env.PAYMENT_SECRET) {
          return jsonResponse({ error: 'Invalid payment secret' }, 403, corsHeaders);
        }

        const { order_id, status } = body;
        if (!order_id || status !== 'paid') {
          return jsonResponse({ error: 'Invalid order payload' }, 400, corsHeaders);
        }

        const order = await env.DB.prepare('SELECT * FROM orders WHERE order_id = ?').bind(order_id).first();
        if (!order) {
          return jsonResponse({ error: 'Order not found' }, 404, corsHeaders);
        }

        await activateSubjectForUser(env, order.telegram_id, order.subject_id, order_id);
        return jsonResponse({ ok: true, activated_subject: order.subject_id }, 200, corsHeaders);
      } catch (err) {
        return jsonResponse({ error: err.message }, 500, corsHeaders);
      }
    }

    // 2. Mini App uchun himoyalangan API marshrutlari
    if (url.pathname.startsWith('/api/')) {
      try {
        const initData = request.headers.get('X-Telegram-Init-Data') || '';
        const user = await verifyTelegramWebAppData(initData, env.BOT_TOKEN);

        if (!user) {
          return jsonResponse({ error: 'Ruxsat etilmagan kirish (Invalid Telegram initData)' }, 401, corsHeaders);
        }

        // Foydalanuvchi va faqat unga tegishli obuna holatlarini olish
        if (url.pathname === '/api/me' && request.method === 'GET') {
          await env.DB.prepare(
            'INSERT OR IGNORE INTO users (telegram_id, username, first_name) VALUES (?, ?, ?)'
          ).bind(user.id, user.username || '', user.first_name || '').run();

          const dbUser = await env.DB.prepare('SELECT * FROM users WHERE telegram_id = ?').bind(user.id).first();
          const subjects = await env.DB.prepare('SELECT * FROM subjects').all();
          const subs = await env.DB.prepare(
            'SELECT subject_id, status FROM subscriptions WHERE telegram_id = ?'
          ).bind(user.id).all();

          const subMap = {};
          for (const s of subs.results) subMap[s.subject_id] = s.status;

          const resultSubjects = subjects.results.map(sub => ({
            ...sub,
            status: subMap[sub.id] || 'locked'
          }));

          return jsonResponse({ user: dbUser, subjects: resultSubjects }, 200, corsHeaders);
        }

        // Bitta aniq fan uchun unikal buyurtma tokeni (order_id) va to'lov havolasi yaratish
        if (url.pathname === '/api/create-order' && request.method === 'POST') {
          const { subject_id, provider } = await request.json();

          // Telefon raqam tasdiqlanganligini tekshirish
          const dbUser = await env.DB.prepare('SELECT phone_number FROM users WHERE telegram_id = ?').bind(user.id).first();
          if (!dbUser || !dbUser.phone_number) {
            return jsonResponse({ error: 'Avval botda telefon raqamni tasdiqlang!' }, 403, corsHeaders);
          }

          const subject = await env.DB.prepare('SELECT * FROM subjects WHERE id = ?').bind(subject_id).first();
          if (!subject) {
            return jsonResponse({ error: 'Fan topilmadi' }, 404, corsHeaders);
          }

          // Allaqachon sotib olinganmi tekshirish
          const existingSub = await env.DB.prepare(
            'SELECT status FROM subscriptions WHERE telegram_id = ? AND subject_id = ?'
          ).bind(user.id, subject_id).first();

          if (existingSub && existingSub.status === 'paid') {
            return jsonResponse({ error: 'Bu fan sizda allaqachon faol!' }, 400, corsHeaders);
          }

          const orderId = `ORD_${user.id}_${subject_id}_${Date.now().toString(36).toUpperCase()}`;
          const chosenProvider = provider || 'click';

          await env.DB.prepare(
            'INSERT INTO orders (order_id, telegram_id, subject_id, amount_uzs, provider, status) VALUES (?, ?, ?, ?, ?, ?)'
          ).bind(orderId, user.id, subject_id, subject.price_uzs, chosenProvider, 'pending').run();

          // To'lov havolasi (Click / Payme / Telegram Stars uchun tayyor URL)
          let paymentUrl = '';
          if (chosenProvider === 'click' && env.CLICK_MERCHANT_ID && env.CLICK_SERVICE_ID) {
            paymentUrl = `https://my.click.uz/services/pay?service_id=${env.CLICK_SERVICE_ID}&merchant_id=${env.CLICK_MERCHANT_ID}&amount=${subject.price_uzs}&transaction_param=${orderId}`;
          } else if (chosenProvider === 'payme' && env.PAYME_MERCHANT_ID) {
            const params = btoa(`m=${env.PAYME_MERCHANT_ID};ac.order_id=${orderId};a=${subject.price_uzs * 100}`);
            paymentUrl = `https://checkout.paycom.uz/${params}`;
          }

          return jsonResponse({
            order_id: orderId,
            subject_id: subject.id,
            subject_title: subject.title,
            amount_uzs: subject.price_uzs,
            payment_url: paymentUrl
          }, 200, corsHeaders);
        }

        // To'lov holatini tekshirish (foydalanuvchi to'lovdan qaytgach)
        if (url.pathname === '/api/order-status' && request.method === 'GET') {
          const orderId = url.searchParams.get('order_id');
          const order = await env.DB.prepare(
            'SELECT order_id, subject_id, status FROM orders WHERE order_id = ? AND telegram_id = ?'
          ).bind(orderId, user.id).first();

          if (!order) {
            return jsonResponse({ error: 'Buyurtma topilmadi' }, 404, corsHeaders);
          }
          return jsonResponse({ order }, 200, corsHeaders);
        }

        // Sotib olingan fan savollarini olish (Faqat 'paid' bo'lsa)
        if (url.pathname === '/api/questions' && request.method === 'GET') {
          const subjectId = url.searchParams.get('subject_id');
          const sub = await env.DB.prepare(
            'SELECT status FROM subscriptions WHERE telegram_id = ? AND subject_id = ?'
          ).bind(user.id, subjectId).first();

          if (!sub || sub.status !== 'paid') {
            return jsonResponse({ error: 'Ushbu fan uchun tarif sotib olinmagan!' }, 403, corsHeaders);
          }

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

    // 3. Telegram Bot Webhook (Kontakt + Pre-checkout / Successful payment)
    if (url.pathname === '/webhook/telegram' && request.method === 'POST') {
      const update = await request.json();
      await handleTelegramUpdate(update, env);
      return new Response('OK', { status: 200 });
    }

    return env.ASSETS.fetch(request);
  }
};

// Faqat aniq bitta fanni (subjectId) foydalanuvchiga avtomatik ochish
async function activateSubjectForUser(env, telegramId, subjectId, orderId) {
  await env.DB.prepare(
    `UPDATE orders SET status = 'paid', paid_at = CURRENT_TIMESTAMP WHERE order_id = ?`
  ).bind(orderId).run();

  await env.DB.prepare(
    `INSERT INTO subscriptions (telegram_id, subject_id, status, paid_at)
     VALUES (?, ?, 'paid', CURRENT_TIMESTAMP)
     ON CONFLICT(telegram_id, subject_id)
     DO UPDATE SET status = 'paid', paid_at = CURRENT_TIMESTAMP`
  ).bind(telegramId, subjectId).run();

  const sub = await env.DB.prepare('SELECT title FROM subjects WHERE id = ?').bind(subjectId).first();
  await sendTelegram(env.BOT_TOKEN, 'sendMessage', {
    chat_id: telegramId,
    text: `✅ To'lovingiz avtomatik tasdiqlandi!\n\n📚 Fan: <b>${sub ? sub.title : subjectId}</b>\n🔑 Token: <code>${orderId}</code>\n\nEndi Mini App'ga kirib, faqat ushbu fan testlarini ishlashingiz mumkin.`,
    parse_mode: 'HTML'
  });
}

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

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

async function handleTelegramUpdate(update, env) {
  // Telegram Stars / Invoice to'lov so'rovi kelsa avtomatik tasdiqlash
  if (update.pre_checkout_query) {
    await sendTelegram(env.BOT_TOKEN, 'answerPreCheckoutQuery', {
      pre_checkout_query_id: update.pre_checkout_query.id,
      ok: true
    });
    return;
  }

  const msg = update.message;
  if (!msg) return;

  // Telegram Stars to'lovi muvaffaqiyatli o'tganda avtomatik kursni ochish
  if (msg.successful_payment) {
    const payload = msg.successful_payment.invoice_payload || '';
    const [orderId, subjectId] = payload.split('::');
    if (orderId && subjectId) {
      await activateSubjectForUser(env, msg.from.id, subjectId, orderId);
    }
    return;
  }

  const chatId = msg.chat.id;
  const text = msg.text || '';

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
