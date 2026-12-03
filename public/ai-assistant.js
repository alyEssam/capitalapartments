// public/ai-assistant.js - Free Built-in Smart Housing Assistant
(function () {
  if (window.__aiAssistantLoaded) return;
  window.__aiAssistantLoaded = true;

  const style = document.createElement('style');
  style.textContent = `
    #ai-fab-btn {
      position: fixed;
      bottom: 22px;
      left: 22px;
      z-index: 9990;
      background: linear-gradient(135deg, #1e3a8a, #2563eb);
      color: #fff;
      border: none;
      border-radius: 50px;
      padding: 12px 20px;
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 800;
      cursor: pointer;
      box-shadow: 0 8px 24px rgba(37, 99, 235, 0.35);
      display: flex;
      align-items: center;
      gap: 8px;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    #ai-fab-btn:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(37, 99, 235, 0.45); }
    #ai-chat-panel {
      position: fixed;
      bottom: 82px;
      left: 22px;
      width: 390px;
      max-width: calc(100vw - 28px);
      height: 540px;
      max-height: calc(100vh - 110px);
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
      border: 1.5px solid #cbd5e1;
      z-index: 9991;
      display: none;
      flex-direction: column;
      overflow: hidden;
      direction: rtl;
    }
    #ai-chat-header {
      background: linear-gradient(135deg, #1e3a8a, #2563eb);
      color: #fff;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    #ai-chat-messages {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 0.85rem;
    }
    .ai-msg { max-width: 90%; padding: 10px 12px; border-radius: 12px; line-height: 1.55; word-wrap: break-word; }
    .ai-msg-user { align-self: flex-start; background: #2563eb; color: #fff; border-bottom-right-radius: 4px; }
    .ai-msg-bot { align-self: flex-end; background: #fff; color: #0f172a; border: 1px solid #e2e8f0; border-bottom-left-radius: 4px; }
    .ai-quick-chips { display: flex; gap: 6px; flex-wrap: wrap; padding: 8px 12px; background: #fff; border-top: 1px solid #e2e8f0; }
    .ai-chip { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 14px; padding: 4px 10px; font-size: 0.74rem; font-weight: 700; cursor: pointer; }
    .ai-chip:hover { background: #dbeafe; }
    #ai-chat-input-row { display: flex; gap: 6px; padding: 10px 12px; background: #fff; border-top: 1px solid #e2e8f0; }
    #ai-chat-input { flex: 1; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; font-family: inherit; font-size: 0.85rem; outline: none; }
    #ai-chat-input:focus { border-color: #2563eb; }
    .ai-apt-mini { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 9px; margin-top: 6px; font-size: 0.78rem; }
    .ai-apt-mini-btn { background: #2563eb; color: #fff; border: none; border-radius: 6px; padding: 3px 8px; font-size: 0.72rem; cursor: pointer; margin-top: 4px; margin-left: 4px; }
  `;
  document.head.appendChild(style);

  const fab = document.createElement('button');
  fab.id = 'ai-fab-btn';
  fab.type = 'button';
  fab.innerHTML = '<span>🤖</span><span>المساعد الذكي للشقق</span>';
  fab.onclick = function () { if (window.toggleAiChat) window.toggleAiChat(); };
  document.body.appendChild(fab);

  const panel = document.createElement('div');
  panel.id = 'ai-chat-panel';
  panel.innerHTML = `
    <div id="ai-chat-header">
      <div>
        <div style="font-weight: 800; font-size: 0.95rem;">🤖 المساعد الذكي للمنصة</div>
        <div style="font-size: 0.72rem; opacity: 0.9;">اسأل عن أي شقة، الأقساط، الاتجاهات، أو بيانات المالك</div>
      </div>
      <button type="button" onclick="toggleAiChat()" style="background: rgba(255,255,255,0.2); color: #fff; border: none; border-radius: 8px; padding: 4px 10px; cursor: pointer; font-weight: 800;">✕</button>
    </div>
    <div id="ai-chat-messages">
      <div class="ai-msg ai-msg-bot">
        أهلاً بك! أنا المساعد الذكي للمنصة. تقدر تسألني عن أي حاجة، مثلاً:
        <ul style="margin: 6px 0 0 0; padding-right: 16px;">
          <li>"اعرض لي شقق R5 دور متكرر 3 غرف خلفي بحري أقل من 3.5 مليون"</li>
          <li>"أقساط شقة CL32 B02 F-10"</li>
          <li>"مين صاحب شقة CL33 B05 F-12 ورقم تليفونه"</li>
          <li>"شقق مناسبة لرغباتي"</li>
        </ul>
      </div>
    </div>
    <div class="ai-quick-chips">
      <button type="button" class="ai-chip" onclick="askAiQuick('شقق مناسبة لرغباتي')">🎯 مناسبة لرغباتي</button>
      <button type="button" class="ai-chip" onclick="askAiQuick('شقق R5 متكرر خلفي بحري')">🌿 R5 خلفي بحري</button>
      <button type="button" class="ai-chip" onclick="askAiQuick('شقق R3 متاحة للتبادل')">🏢 R3 متاح للتبادل</button>
    </div>
    <div id="ai-chat-input-row">
      <input id="ai-chat-input" type="text" placeholder="اكتب سؤالك هنا..." onkeydown="if(event.key==='Enter') sendAiQuery()">
      <button type="button" onclick="sendAiQuery()" style="background: #2563eb; color: #fff; border: none; border-radius: 10px; padding: 0 14px; font-weight: 800; cursor: pointer;">إرسال</button>
    </div>
  `;
  document.body.appendChild(panel);

  window.toggleAiChat = function () {
    panel.style.display = panel.style.display === 'flex' ? 'none' : 'flex';
  };

  window.askAiQuick = function (q) {
    document.getElementById('ai-chat-input').value = q;
    sendAiQuery();
  };

  function appendMsg(html, isUser) {
    const box = document.getElementById('ai-chat-messages');
    const div = document.createElement('div');
    div.className = 'ai-msg ' + (isUser ? 'ai-msg-user' : 'ai-msg-bot');
    div.innerHTML = html;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function normDigits(s) {
    return String(s || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }

  function findSpecificApt(q) {
    const apts = (typeof state !== 'undefined' && state.apartments) ? state.apartments : [];
    const upper = normDigits(q).toUpperCase();
    const clMatch = upper.match(/CL\s*(\d+)/);
    const bldMatch = upper.match(/B\s*0?(\d+)/) || upper.match(/مبنى\s*(\d+)/) || upper.match(/عمارة\s*(\d+)/);
    const unitMatch = upper.match(/F\s*-?\s*0*(\d+[A-Z]?)/);
    if (!unitMatch) return null;
    const uNum = unitMatch[1];
    return apts.find(a => {
      const aUnit = String(a.unit_number || '').toUpperCase().replace(/^F-?0*/, '');
      if (aUnit !== uNum) return false;
      if (clMatch && String(a.neighborhood).toUpperCase() !== `CL${clMatch[1]}`) return false;
      if (bldMatch) {
        const bStr = String(a.building).toUpperCase().replace(/^B0*/, '');
        if (bStr !== bldMatch[1]) return false;
      }
      return true;
    }) || null;
  }

  window.sendAiQuery = async function () {
    const inp = document.getElementById('ai-chat-input');
    const rawQ = (inp.value || '').trim();
    if (!rawQ) return;
    inp.value = '';
    appendMsg(rawQ, true);

    const q = normDigits(rawQ).toLowerCase();
    const apts = (typeof state !== 'undefined' && state.apartments) ? state.apartments : [];
    const fmt = n => Math.round(Number(n) || 0).toLocaleString('ar-EG');

    // 1. Specific apartment inquiry (installments / owner / specs / similar area / similar price)
    const specificApt = findSpecificApt(rawQ) || (
      (q.includes('تكافئ') || q.includes('نفس المساح') || q.includes('قدها') || q.includes('نفس السعر') || q.includes('رينج السعر') || q.includes('رسم') || q.includes('هندسي') || q.includes('حمام') || q.includes('غرف')) && window._lastAiApt
        ? window._lastAiApt
        : null
    );
    if (specificApt) {
      window._lastAiApt = specificApt;
      const specs = typeof getR5UnitSpecs === 'function' ? getR5UnitSpecs(specificApt) : null;

      // Similar area or similar price request for this apartment
      if (q.includes('تكافئ') || q.includes('نفس المساح') || q.includes('قدها')) {
        const sim = apts.filter(a => a.id !== specificApt.id && Math.abs(Number(a.area) - Number(specificApt.area)) <= 10);
        sim.sort((a, b) => (b.owner_swap_status === 'WANTS_SWAP' ? 1 : 0) - (a.owner_swap_status === 'WANTS_SWAP' ? 1 : 0));
        const top = sim.slice(0, 5);
        let html = `شقق مكافئة في المساحة لـ <strong>${specificApt.neighborhood} ${specificApt.building} ${specificApt.unit_number}</strong> (${specificApt.area} م²):<br>`;
        for (const a of top) {
          const s = typeof getR5UnitSpecs === 'function' ? getR5UnitSpecs(a) : null;
          html += `<div class="ai-apt-mini"><strong>${a.district} - ${a.neighborhood} - ${a.building} - ${a.unit_number}</strong> (${a.area} م²) | ${fmt(a.total_price)} ج.م ${s ? `| ${s.aspect}` : ''}<br><button class="ai-apt-mini-btn" onclick="openInstallmentsModal(${a.id})">💰 الأقساط</button></div>`;
        }
        appendMsg(top.length ? html : 'لم أجد شقق مكافئة في المساحة.', false);
        return;
      }

      if (q.includes('نفس السعر') || q.includes('رينج السعر') || q.includes('في السعر')) {
        const sim = apts.filter(a => a.id !== specificApt.id && Math.abs(Number(a.total_price) - Number(specificApt.total_price)) <= 150000);
        sim.sort((a, b) => (b.owner_swap_status === 'WANTS_SWAP' ? 1 : 0) - (a.owner_swap_status === 'WANTS_SWAP' ? 1 : 0));
        const top = sim.slice(0, 5);
        let html = `شقق في نفس رينج سعر <strong>${specificApt.neighborhood} ${specificApt.building} ${specificApt.unit_number}</strong> (${fmt(specificApt.total_price)} ج.م):<br>`;
        for (const a of top) {
          const s = typeof getR5UnitSpecs === 'function' ? getR5UnitSpecs(a) : null;
          html += `<div class="ai-apt-mini"><strong>${a.district} - ${a.neighborhood} - ${a.building} - ${a.unit_number}</strong> (${a.area} م²) | ${fmt(a.total_price)} ج.م ${s ? `| ${s.aspect}` : ''}<br><button class="ai-apt-mini-btn" onclick="openInstallmentsModal(${a.id})">💰 الأقساط</button></div>`;
        }
        appendMsg(top.length ? html : 'لم أجد شقق في نفس رينج السعر.', false);
        return;
      }

      const isInst = q.includes('قسط') || q.includes('اقساط') || q.includes('أقساط') || q.includes('سعر') || q.includes('استكمال') || q.includes('مقدم');
      const isOwner = q.includes('صاحب') || q.includes('مالك') || q.includes('رقم') || q.includes('تليفون') || q.includes('اسم') || q.includes('قرعة');

      let html = `<strong>🏢 ${specificApt.district} - ${specificApt.neighborhood} - مبنى ${specificApt.building} - وحدة ${specificApt.unit_number}</strong><br>`;
      html += `📐 المساحة: ${specificApt.area} م² | ${specificApt.floor_label || 'الدور ' + specificApt.floor}<br>`;
      html += `💰 إجمالي السعر: <strong>${fmt(specificApt.total_price)} ج.م</strong><br>`;
      if (specs) {
        html += `🧭 الاتجاه: <strong>${specs.aspectLabel}</strong> | ${specs.compass}<br>`;
        html += `🛏️ الغرف: <strong>${specs.bedrooms} غرف</strong> | 🚿 الحمامات: <strong>${specs.bathrooms} حمام</strong><br>`;
      }

      if (isInst && typeof calculateUnitInstallments === 'function') {
        const calc = calculateUnitInstallments(specificApt.total_price, 0);
        const p7 = calc.plans.find(p => p.years === 7) || calc.plans[0];
        const p20 = calc.plans.find(p => p.years === 20);
        html += `<div class="ai-apt-mini">
          <strong>💵 ملخص الاستكمال والأقساط:</strong><br>
          • المتبقي للاستكمال قبل التأمين: ${fmt(calc.completionBeforeIns)} ج.م<br>
          • 7 سنوات: قسط <strong>${fmt(p7.monthlyInstallment)} ج.م/شهر</strong> (شامل التأمين: ${fmt(p7.completionWithIns)} ج.م)<br>
          ${p20 ? `• 20 سنة: قسط <strong>${fmt(p20.monthlyInstallment)} ج.م/شهر</strong>` : ''}
        </div>`;
      }

      if (isOwner || (!isInst && specificApt.owner_name)) {
        if (specificApt.owner_name) {
          html += `<div class="ai-apt-mini">
            <strong>👤 بيانات المالك المسجل بالمنصة:</strong><br>
            • الاسم: ${specificApt.owner_name}<br>
            • الهاتف/واتساب: ${specificApt.owner_phone || 'غير متاح'}<br>
            • الحالة: ${specificApt.owner_swap_status === 'WANTS_SWAP' ? 'راغب في التبديل 🔄' : (specificApt.owner_swap_status === 'KEPT_ORIGINAL' ? 'محتفظ بالشقة 🛡️' : 'تم التوافق الودي 🤝')}
          </div>`;
        } else {
          html += `<div class="ai-apt-mini">⏳ صاحب الوحدة لم يسجل بياناته على المنصة بعد.</div>`;
        }
      }

      html += `<button class="ai-apt-mini-btn" onclick="openInstallmentsModal(${specificApt.id})">💰 تفاصيل الأقساط</button>`;
      if (typeof openFloorPlanModal === 'function') {
        html += `<button class="ai-apt-mini-btn" style="background:#0f766e;" onclick="openFloorPlanModal(${specificApt.id})">📐 الرسم الهندسي</button>`;
      }
      appendMsg(html, false);
      return;
    }

    // 1b. If user asks about a specific apartment's price/rooms/bathrooms/plan without specifying unit details
    const asksUnitDetail = q.includes('سعر') || q.includes('قسط') || q.includes('اقساط') || q.includes('أقساط') || q.includes('استكمال') || q.includes('حمام') || q.includes('غرف') || q.includes('رسم') || q.includes('هندسي') || q.includes('تكافئ') || q.includes('نفس المساح');
    const hasFilterKeywords = q.includes('أقل من') || q.includes('اقل من') || q.includes('تحت') || q.includes('رغباتي') || q.includes('مناسب') || q.includes('متاح') || q.includes('متكرر') || q.includes('أرضي') || q.includes('ارضي') || q.includes('r5') || q.includes('r3');
    if (asksUnitDetail && !hasFilterKeywords) {
      appendMsg('من فضلك اكتب مواصفات/رقم الشقة اللي بتسأل عنها (مثلاً: <strong>CL32 B02 F-10</strong> أو <strong>R3 D7 62 F-05</strong>)، وهجيب لك السعر والغرف والحمامات والرسم الهندسي والشقق المكافئة فوراً.', false);
      return;
    }

    // 2. Filter apartments by natural language + user preferences
    let results = apts.slice();
    const wantsMyPrefs = q.includes('رغباتي') || q.includes('مناسب') || q.includes('امكانيات') || q.includes('إمكانيات');

    const desText = wantsMyPrefs ? ((document.getElementById('reg-desired-notes')?.value || (state.currentUser && state.currentUser.swap_desired_notes) || '').toLowerCase()) : '';
    const undesText = wantsMyPrefs ? ((document.getElementById('reg-undesired-notes')?.value || (state.currentUser && state.currentUser.swap_undesired_notes) || '').toLowerCase()) : '';
    const combinedQ = q + ' ' + desText;

    if (combinedQ.includes('r5') || combinedQ.includes('جاردن')) results = results.filter(a => a.district === 'R5');
    else if (combinedQ.includes('r3')) results = results.filter(a => a.district === 'R3');

    if (combinedQ.includes('متكرر')) results = results.filter(a => a.floor >= 1 && a.floor < 7);
    else if (combinedQ.includes('أرضي') || combinedQ.includes('ارضي')) results = results.filter(a => a.floor === 0);
    else if (combinedQ.includes('أخير') || combinedQ.includes('اخير')) results = results.filter(a => a.floor >= 5);

    if (combinedQ.includes('متاح') || combinedQ.includes('تبديل')) {
      results = results.filter(a => a.owner_swap_status === 'WANTS_SWAP');
    }

    // Price filter (e.g. "أقل من 3.5 مليون" or "اقل من 3000000")
    const priceM = q.match(/(?:أقل من|اقل من|تحت)\s*(\d+(?:\.\d+)?)\s*(مليون)?/);
    if (priceM) {
      let limit = Number(priceM[1]);
      if (priceM[2] || limit < 100) limit *= 1000000;
      results = results.filter(a => Number(a.total_price) <= limit);
    }

    // Area filter
    const areaM = q.match(/(?:أكبر من|اكبر من|فوق)\s*(\d+)/);
    if (areaM && Number(areaM[1]) < 500) {
      results = results.filter(a => Number(a.area) >= Number(areaM[1]));
    }

    // R5 specs filters
    const wantFront = combinedQ.includes('أمامي') || combinedQ.includes('امامي') || combinedQ.includes('واجهة');
    const wantBack = combinedQ.includes('خلفي') || combinedQ.includes('جاردن');
    const wantBahari = combinedQ.includes('بحري');
    const wantQebli = combinedQ.includes('قبلي');
    const wantRooms = combinedQ.includes('3 غرف') || combinedQ.includes('ثلاث غرف') ? 3 : (combinedQ.includes('غرفتين') || combinedQ.includes('2 غرف') ? 2 : (combinedQ.includes('غرفة واحدة') || combinedQ.includes('1 غرفة') ? 1 : 0));

    if (wantFront || wantBack || wantBahari || wantQebli || wantRooms) {
      results = results.filter(a => {
        const s = typeof getR5UnitSpecs === 'function' ? getR5UnitSpecs(a) : null;
        if (!s) return false;
        if (wantFront && s.aspect !== 'أمامي') return false;
        if (wantBack && s.aspect !== 'خلفي') return false;
        if (wantBahari && !s.compass.includes('بحري')) return false;
        if (wantQebli && !s.compass.includes('قبلي')) return false;
        if (wantRooms && s.bedrooms !== wantRooms) return false;
        return true;
      });
    }

    // Exclude undesired notes if asking for suitable apartments
    if (undesText) {
      if (undesText.includes('الأرضي') || undesText.includes('الارضي')) results = results.filter(a => a.floor !== 0);
      if (undesText.includes('الأخير') || undesText.includes('الاخير')) results = results.filter(a => a.floor < 5);
      if (undesText.includes('r3')) results = results.filter(a => a.district !== 'R3');
      if (undesText.includes('r5')) results = results.filter(a => a.district !== 'R5');
    }

    // Prioritize WANTS_SWAP first
    results.sort((a, b) => (b.owner_swap_status === 'WANTS_SWAP' ? 1 : 0) - (a.owner_swap_status === 'WANTS_SWAP' ? 1 : 0));

    if (results.length === 0) {
      appendMsg('لم أجد شقق مطابقة تماماً لهذه المواصفات. جرب تقليل الشروط أو كتابة رقم الشقة مباشرة (مثل: CL32 B02 F-10).', false);
      return;
    }

    const top = results.slice(0, 5);
    let reply = `لقيت <strong>${results.length}</strong> شقة مطابقة، ودي أبرز ${top.length} نتائج:<br>`;
    for (const a of top) {
      const s = typeof getR5UnitSpecs === 'function' ? getR5UnitSpecs(a) : null;
      reply += `<div class="ai-apt-mini">
        <strong>${a.district} - ${a.neighborhood} - ${a.building} - ${a.unit_number}</strong> (${a.area} م²)<br>
        ${a.floor_label || ''} | ${fmt(a.total_price)} ج.م ${s ? `| ${s.aspect} | ${s.compass}` : ''}<br>
        <button class="ai-apt-mini-btn" onclick="openInstallmentsModal(${a.id})">💰 الأقساط</button>
        ${a.owner_swap_status === 'WANTS_SWAP' ? `<button class="ai-apt-mini-btn" style="background:#16a34a;" onclick="addPreference(${a.id})">➕ أضف للرغبات</button>` : ''}
      </div>`;
    }
    appendMsg(reply, false);
  };
})();
