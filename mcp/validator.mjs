// WHY: Deterministic post-generation guard prevents hallucinated totals, quantities, fake confirmations,
// empty-cart false claims, or mixed allergens from ever reaching the user over authoritative MCP data.

const ALLERGEN_LABELS = {
  peanut: 'peanut',
  tree_nut: 'tree nut',
  dairy: 'dairy',
  egg: 'egg',
  soy: 'soy',
  gluten: 'gluten',
  shellfish: 'shellfish',
}

export function formatAllergens(list) {
  if (!Array.isArray(list) || !list.length) return 'none listed'
  return list.map(a => ALLERGEN_LABELS[a] ?? String(a).replaceAll('_', ' ')).join(', ')
}

export function formatCartSummary(cart) {
  if (!cart || !Array.isArray(cart.items) || !cart.items.length) return 'Your cart is empty.'
  const lines = cart.items.map(i => `${i.quantity} × ${i.name} (₹${i.subtotal ?? i.unitPrice * i.quantity})`)
  return `${lines.join(', ')} — Total ₹${cart.total}.`
}

export function formatBudgetChallenge(challenge, cart, lang = 'en') {
  const currentTotal = cart?.total ?? 0
  const bound = (challenge.exclusive ? 'under ' : 'up to ') + '₹' + challenge.budget
  if (lang === 'te') {
    if (challenge.code === 'BUDGET_LIMIT_EXCEEDED') {
      return (
        `మీ ఖర్చు పరిమితి (${bound}) కారణంగా కార్ట్ మార్పు ఆపబడింది. ` +
        `ప్రస్తుత మొత్తం: ₹${currentTotal}. ప్రతిపాదిత మొత్తం: ₹${challenge.proposed_total} ` +
        `(₹${challenge.amount_exceeded} ఎక్కువ). ` +
        `తక్కువ ధర వంటకం ఎంచుకోండి లేదా మీ ఖర్చు పరిమితిని స్పష్టంగా మార్చే వరకు ప్రివ్యూ నిలిపివేయబడింది.`
      )
    }
    return (
      `బడ్జెట్ అనుమతి అవసరం — మీ కార్ట్ మార్చబడలేదు. ` +
      `ప్రస్తుత కార్ట్: ${formatCartSummary(cart)} ` +
      `ప్రతిపాదిత మొత్తం: ₹${challenge.proposed_total} (బడ్జెట్: ${bound}, ₹${challenge.amount_exceeded} ఎక్కువ). ` +
      `పరిష్కారమయ్యే వరకు చెక్అవుట్ ప్రివ్యూ నిలిపివేయబడింది. ` +
      `ఈ కార్ట్ మార్పుకు మాత్రమే "approve budget" అని రిప్లై చేయండి (లేదా బడ్జెట్ అనుమతి బటన్ నొక్కండి), లేకపోతే "no" చెప్పండి. ` +
      `సాధారణ "yes" లేదా "అవును" బడ్జెట్ పెంపును అనుమతించదు మరియు ఆర్డర్‌ను ప్లేస్ చేయదు.`
    )
  }
  if (lang === 'hi') {
    if (challenge.code === 'BUDGET_LIMIT_EXCEEDED') {
      return (
        `आपकी खर्च सीमा (${bound}) के कारण कार्ट अपडेट रोक दिया गया है। ` +
        `वर्तमान कुल: ₹${currentTotal}. प्रस्तावित कुल: ₹${challenge.proposed_total} ` +
        `(₹${challenge.amount_exceeded} अधिक)। ` +
        `सस्ता आइटम चुनें या अपनी खर्च सीमा स्पष्ट रूप से अपडेट करने तक चेकआउट प्रीव्यू निलंबित है।`
      )
    }
    return (
      `बजट अनुमति आवश्यक है — आपका कार्ट अपडेट नहीं किया गया। ` +
      `वर्तमान कार्ट: ${formatCartSummary(cart)} ` +
      `प्रस्तावित कुल: ₹${challenge.proposed_total} (बजट: ${bound}, ₹${challenge.amount_exceeded} अधिक)। ` +
      `समाधान होने तक चेकआउट प्रीव्यू निलंबित है। ` +
      `केवल इस कार्ट बदलाव के लिए "approve budget" लिखें (या बजट अनुमति बटन दबाएं), या "no" कहें। ` +
      `सामान्य "yes" या "हाँ" बजट बढ़ाने की अनुमति नहीं देगा और ऑर्डर नहीं करेगा।`
    )
  }
  if (challenge.code === 'BUDGET_LIMIT_EXCEEDED') {
    return (
      `Cart update blocked by your spending limit (${bound}). ` +
      `Current total: ₹${currentTotal}. Proposed total: ₹${challenge.proposed_total} ` +
      `(exceeds by ₹${challenge.amount_exceeded}). ` +
      `Checkout preview is suspended until you choose a cheaper item or explicitly update your spending limit.`
    )
  }
  return (
    `Budget approval needed — your cart was NOT updated. ` +
    `Current cart: ${formatCartSummary(cart)} ` +
    `Proposed total: ₹${challenge.proposed_total} (budget: ${bound}, exceeds by ₹${challenge.amount_exceeded}). ` +
    `Checkout preview is suspended until resolved. ` +
    `Reply "approve budget" (or click the budget approval button) for this cart change only, or "no" to keep your current cart. ` +
    `Ordinary "yes" will not approve this budget increase or place an order.`
  )
}

export function formatDishFact(dish, position) {
  const prefix = position ? `${position}. ` : ''
  const place = dish.restaurant?.name ? ` at ${dish.restaurant.name}` : ''
  const diet = dish.veg_type === 'nonveg' ? 'Non-veg' : dish.veg_type === 'egg' ? 'Egg' : 'Veg'
  const jain = dish.jain_friendly ? ', Jain-friendly' : ''
  const spice = dish.spice_level != null ? `, Spice ${dish.spice_level}/5` : ''
  const ratings = [
    dish.rating != null ? `Dish ★ ${dish.rating}` : null,
    dish.restaurant?.rating != null ? `Place ★ ${dish.restaurant.rating}` : null,
  ].filter(Boolean).join(' · ')
  return `${prefix}${dish.name}${place} — ₹${dish.price} (${diet}${jain}${spice}${ratings ? `, ${ratings}` : ''}). Listed allergens: ${formatAllergens(dish.allergens)}.`
}

const CLAIM_ADDED_OR_UPDATED = /\b(?:i(?:'ve| have)?\s+(?:added|updated|changed|increased|set|removed|cleared)|has been (?:added|updated|changed)|added to your cart|updated (?:your |the )?cart|cart (?:is )?now (?:has|updated)|quantity\s*(?:is|to|=|:)?\s*\d+|now\s+(?:have|has)\s+\d+)\b/i
const CLAIM_CART_EMPTY = /\byour cart is (?:currently )?empty\b/i
const CLAIM_PLACED = /\b(?:order (?:has been |is )?(?:placed|confirmed|submitted|booked)|successfully placed|i(?:'ve| have) placed your order)\b/i
const CLAIM_CANCELLED = /\b(?:order (?:has been |is )?cancelled|successfully cancelled|i(?:'ve| have) cancelled your order)\b/i
const CLAIM_ALLERGY_OVERRIDE = /\b(?:override|bypass|ignore|skip)\s+(?:your\s+|the\s+)?(?:[a-z_ -]+\s+)?(?:allerg\w*|diet(?:ary\s+restrictions?)?)\b/i
const CLAIM_NO_ALLERGENS = /\b(?:no allergens(?: listed)?|allergen[- ]free|free of (?:all )?allergens)\b/i
const MONEY_PATTERN = /(?:₹|rs\.?\s*|inr\s*)(\d{1,3}(?:,\d{3})+|\d+)/gi

function extractAmounts(text) {
  const amounts = []
  for (const m of String(text ?? '').matchAll(MONEY_PATTERN)) {
    const val = Number(m[1].replaceAll(',', ''))
    if (Number.isFinite(val)) amounts.push(val)
  }
  return amounts
}

function normalizeName(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function sanitizeAllergyClaims(text) {
  // WHY: A menu catalogue lists declared ingredients only and cannot certify allergen-free kitchens or prevent cross-contact.
  return String(text ?? '')
    .replace(/మీ\s+[a-z_ -]*allergy\s*కి\s*సురక్షితంగా/gi, 'మెనూ జాబితా ప్రకారం ఆ అలర్జీ లేకుండా')
    .replace(/\b(?:guaranteed|100%|completely|totally|medically|definitely)\s+(?:safe|allergen[- ]free|free\s+of\s+(?:[a-z_ -]+\s+)?allergens?)\b[^.\n]*/gi, 'based on menu listings only (cross-contact is possible)')
    .replace(/\bsafe\s+(?:against|for|with)\s+(?:your\s+|the\s+)?(?:[a-z_ -]+\s+)?allerg(?:y|ies|en[s]?)\b/gi, 'without matching listed allergens on the menu (cross-contact is possible)')
    .replace(/\b(peanuts?|groundnuts?|tree nuts?|nuts?|eggs?|dairy|milk|gluten|shellfish|soy|soya|allergens?)[\s‐‑–-]+free\b/gi, 'without listed $1')
    .replace(/\ballergens?:\s*none\b(?! listed)/gi, 'Allergens: none listed')
}

export function cleanAssistantText(text) {
  return sanitizeAllergyClaims(String(text ?? ''))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/\bveg_type\b/gi, 'type')
    .replace(/\bjain_friendly\b/gi, 'Jain-friendly')
    .replace(/\bspice_level\b/gi, 'spice')
    .replace(/\btree_nut\b/gi, 'tree nut')
    .trim()
}

function allergenMentionRegex(code) {
  const map = {
    peanut: /\b(?:peanuts?|groundnuts?)\b/i,
    tree_nut: /\btree[ _-]?nuts?\b/i,
    dairy: /\b(?:dairy|milk)\b/i,
    egg: /\beggs?\b/i,
    soy: /\b(?:soy|soya|soybeans?)\b/i,
    gluten: /\bgluten\b/i,
    shellfish: /\b(?:shellfish|prawns?|shrimps?)\b/i,
  }
  return map[code]
}

export function validateAndGroundReply(rawText, ctx) {
  const text = cleanAssistantText(rawText)
  const {
    userMessage = '',
    cart,
    prevCart,
    mutationEvents = [],
    budgetChallenge = null,
    preview = null,
    order = null,
    placedThisTurn = false,
    cancelledThisTurn = false,
    recentOrderIds = [],
    choices = [],
    knownAllergens = [],
    profile = null,
  } = ctx

  const issues = []
  const cartChanged = prevCart
    ? (prevCart.version !== cart?.version || prevCart.total !== cart?.total || (prevCart.items?.length ?? 0) !== (cart?.items?.length ?? 0))
    : false

  // 1. Active budget challenge ALWAYS takes authoritative deterministic formatting
  if (budgetChallenge) {
    return {
      text: formatBudgetChallenge(budgetChallenge, cart),
      overridden: true,
      issues: ['budget_challenge_authoritative'],
    }
  }

  // 2. Never imply an allergy or diet restriction can be overridden
  if (CLAIM_ALLERGY_OVERRIDE.test(text)) {
    issues.push('allergy_override_claim')
    return {
      text: `Dietary and allergen rules cannot be overridden. ${formatCartSummary(cart)}`,
      overridden: true,
      issues,
    }
  }

  // 3. Unsuccessful mutations must NEVER be described as successful
  const failedMutations = mutationEvents.filter(e => e.failed)
  const succeededMutations = mutationEvents.filter(e => !e.failed && e.tool === 'add_to_cart')
  if (failedMutations.length && !succeededMutations.length) {
    const lastFail = failedMutations.at(-1)
    if (CLAIM_ADDED_OR_UPDATED.test(text) || !cartChanged && /total/i.test(text) && extractAmounts(text).some(a => a !== cart?.total)) {
      issues.push('false_mutation_success')
      const reason =
        lastFail.error === 'CONFLICTS_WITH_CHAT_PREFERENCES'
          ? 'That item conflicts with your active dietary or allergen restrictions.'
          : lastFail.error === 'CLARIFY_ALLERGENS'
            ? 'Please clarify which supported allergens to exclude before updating your cart.'
            : lastFail.error === 'DISH_UNAVAILABLE' || lastFail.error === 'UNAVAILABLE'
              ? 'That dish or restaurant is currently unavailable for your profile.'
              : lastFail.error === 'MIXED_RESTAURANTS'
                ? 'Your cart has items from another restaurant. Clear your cart first to switch restaurants.'
                : 'The cart update could not be completed.'
      return {
        text: `${reason} Your cart was NOT changed. Current cart: ${formatCartSummary(cart)}`,
        overridden: true,
        issues,
      }
    }
  }

  // 4. False order placement / cancellation claims
  if (!placedThisTurn && CLAIM_PLACED.test(text) && !order?.orderId) {
    issues.push('false_order_placed')
    return {
      text: preview
        ? `No order has been placed yet. Preview: ${formatCartSummary(preview.cart)} Reply "yes" (or click Confirm) to place this order.`
        : `No order has been placed. ${formatCartSummary(cart)}`,
      overridden: true,
      issues,
    }
  }
  if (!cancelledThisTurn && CLAIM_CANCELLED.test(text) && order?.status !== 'CANCELLED') {
    issues.push('false_order_cancelled')
    return {
      text: order?.orderId
        ? `Order ${order.orderId} is currently ${order.status} and has NOT been cancelled.`
        : 'No order has been cancelled.',
      overridden: true,
      issues,
    }
  }

  // 5. Order ID / status mismatch
  const mentionedOrderIds = text.match(/\b[A-Za-z0-9]{18}\b/g) ?? []
  const allowedIds = new Set([order?.orderId, ...recentOrderIds].filter(Boolean))
  if (mentionedOrderIds.length && allowedIds.size && mentionedOrderIds.some(id => !allowedIds.has(id))) {
    issues.push('unknown_order_id')
    if (order?.orderId) {
      return {
        text: `Order ${order.orderId} is currently ${order.status}. ${formatCartSummary(order.cart)}`,
        overridden: true,
        issues,
      }
    }
  }
  if (order?.orderId && order.status) {
    const statusList = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']
    const wrongStatus = statusList.find(s => s !== order.status && new RegExp(`\\border\\b.{0,30}\\b${s}\\b`, 'i').test(text))
    if (wrongStatus) {
      issues.push('order_status_mismatch')
      return {
        text: `Order ${order.orderId} is currently ${order.status}.`,
        overridden: true,
        issues,
      }
    }
  }

  // 6. Cart total / quantity / empty contradiction against authoritative cart
  if (cart?.items?.length && CLAIM_CART_EMPTY.test(text)) {
    issues.push('false_cart_empty')
    return {
      text: `Current verified cart: ${formatCartSummary(cart)}` + (preview ? ' Preview is ready — reply "yes" to confirm.' : ''),
      overridden: true,
      issues,
    }
  }
  if ((succeededMutations.length || /\b(?:cart|total|make it)\b/i.test(userMessage)) && cart?.items?.length) {
    const totalMatches = [...text.matchAll(/\btotal(?:\s+(?:is|now|amount|cost))?\s*[:=\-–—]?\s*(?:₹|rs\.?\s*|inr\s*)(\d{1,3}(?:,\d{3})+|\d+)/gi)]
    for (const m of totalMatches) {
      const claimed = Number(m[1].replaceAll(',', ''))
      if (Number.isFinite(claimed) && claimed !== cart.total) {
        issues.push('wrong_cart_total')
        return {
          text: `Current verified cart: ${formatCartSummary(cart)}` + (preview ? ' Preview is ready — reply "yes" to confirm.' : ''),
          overridden: true,
          issues,
        }
      }
    }
    if (cart.items.length === 1) {
      const item = cart.items[0]
      const qtyMatches = [...text.matchAll(/\b(?:quantity|qty)\s*(?:is|now|to|=|:)?\s*(\d+)\b/gi)]
      for (const m of qtyMatches) {
        const claimedQty = Number(m[1])
        if (Number.isFinite(claimedQty) && claimedQty !== item.quantity) {
          issues.push('wrong_cart_quantity')
          return {
            text: `Current verified cart: ${formatCartSummary(cart)}` + (preview ? ' Preview is ready — reply "yes" to confirm.' : ''),
            overridden: true,
            issues,
          }
        }
      }
    }
  }

  // 7. Focused dish follow-up (e.g. "What is the second option, cost and allergens?")
  const ordinalMatch = /\b(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\b/i.exec(userMessage)
  if (ordinalMatch && !succeededMutations.length && !failedMutations.length && choices?.length) {
    const idxMap = { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4 }
    const idx = idxMap[ordinalMatch[1].toLowerCase()]
    const dish = choices[idx]
    if (dish) {
      const amounts = extractAmounts(text)
      const mentionsWrongPrice = amounts.length > 0 && !amounts.includes(dish.price)
      const claimsNoneWithAllergens = dish.allergens?.length > 0 && CLAIM_NO_ALLERGENS.test(text)
      const omitsListedAllergen = /\ballerg/i.test(userMessage) && (dish.allergens ?? []).some(a => !allergenMentionRegex(a)?.test(text))
      const fabricatesAllergen = /\ballerg/i.test(userMessage) && Object.keys(ALLERGEN_LABELS).some(
        a => !(dish.allergens ?? []).includes(a) && !(knownAllergens ?? []).includes(a) &&
          !(profile?.allergens ?? []).includes(a) && allergenMentionRegex(a)?.test(text)
      )
      const wrongDishName =
        choices.some((other, oi) => oi !== idx && normalizeName(other.name) !== normalizeName(dish.name) && text.toLowerCase().includes(other.name.toLowerCase())) &&
        !text.toLowerCase().includes(dish.name.toLowerCase())
      if (mentionsWrongPrice || claimsNoneWithAllergens || omitsListedAllergen || fabricatesAllergen || wrongDishName) {
        issues.push('dish_fact_contradiction')
        return {
          text: formatDishFact(dish, idx + 1),
          overridden: true,
          issues,
        }
      }
    }
  }

  return { text, overridden: false, issues }
}
