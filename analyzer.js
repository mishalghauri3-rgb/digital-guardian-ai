/* ============================================================
   DIGITAL GUARDIAN AI — Beginner-Friendly Rule-Based Message Analyzer
   Aligned with the Project Proposal's Python/Colab classification concept.
   NOTE: Results are educational indications, NOT proof of fraud or safety.
   ============================================================ */

const ANALYZER_RULES = [
  {
    id: 'sensitive_info',
    label: 'Request for Sensitive Information',
    weight: 3,
    severity: 'high',
    description: 'Asks for passwords, OTPs, PINs, CNIC, bank accounts, or private verification details.',
    recommendation: 'Never share passwords, OTPs, PINs, bank numbers, or CNIC photos via SMS, WhatsApp, or unsolicited forms.',
    regex: /\b(password|passcode|otp|one[- ]time password|pin\s*code|cvv|cnic|bank\s*account|account\s*number|card\s*number|credit\s*card|debit\s*card|iban|secret\s*code|login\s*details|personal\s*(?:details|information|info)|verification\s*(?:code|details)|mother'?s\s*maiden)\b/gi
  },
  {
    id: 'suspicious_links',
    label: 'Suspicious / Unverified Links',
    weight: 2,
    severity: 'high',
    description: 'Contains URLs, shortened links, IP-based links, or suspicious domain extensions.',
    recommendation: 'Do not tap or open links directly from unexpected messages. Manually visit the official website or app instead.',
    regex: /(https?:\/\/[^\s]+|www\.[^\s]+|\b(?:bit\.ly|tinyurl\.com|t\.co|rb\.gy|cutt\.ly|shorturl\.at|is\.gd|goo\.gl)\/[^\s]*|\b[a-z0-9-]+\.(?:xyz|top|click|info|biz|zip|loan|win|gq|tk|ml|cf|cc|vip|shop)\b(?:\/[^\s]*)?)/gi
  },
  {
    id: 'lookalike_domain',
    label: 'Look-Alike / Misspelled Brand Domain',
    weight: 3,
    severity: 'high',
    description: 'Contains a misspelled or number-substituted brand name often used in phishing links.',
    recommendation: 'Inspect every letter of the domain name carefully — attackers swap letters with numbers (e.g., 1 for l, 0 for o).',
    regex: /\b(paypa1|faceb00k|g00gle|amaz0n|rnicrosoft|whatsap{1,2}-verify|whatsaap|instagran|netfl1x|app1e-id|easypa1sa|jazzca5h|bank-?verify)\b/gi
  },
  {
    id: 'urgency',
    label: 'Urgency / Threatening Language',
    weight: 2,
    severity: 'high',
    description: 'Pressures the reader with tight deadlines, account suspension threats, or fear.',
    recommendation: 'Pause and resist pressure to act quickly. Legitimate organizations give reasonable time and official channels to verify alerts.',
    regex: /\b(urgent|urgently|immediately|right\s*now|act\s*now|hurry|last\s*chance|final\s*warning|expire[sd]?|within\s*\d+\s*(?:hours?|hrs?|minutes?|mins?|days?)|block(?:ed)?|suspend(?:ed)?|deactivat(?:e|ed)|terminat(?:e|ed)|frozen|locked|legal\s*action|limited\s*time|must\s*verify)\b/gi
  },
  {
    id: 'prizes_rewards',
    label: 'Unusual Prize / Reward Claims',
    weight: 2,
    severity: 'warn',
    description: 'Promises unexpected cash prizes, lottery winnings, bonuses, or free gifts.',
    recommendation: 'Ignore unsolicited prize notifications for contests you never entered. Unexpected cash rewards are a top scam lure.',
    regex: /\b(congratulations|congrats|you\s*(?:have\s*)?won|winner|prize|lottery|jackpot|lucky\s*draw|cash\s*reward|free\s*(?:money|gift|cash|iphone|bonus|recharge|gb)|claim\s*(?:now|your|reward|prize)|rs\.?\s*\d[\d,]*|pkr\s*\d[\d,]*|\$\s*\d[\d,]*|gift\s*card|giveaway)\b/gi
  },
  {
    id: 'impersonation',
    label: 'Account Verification / Impersonation',
    weight: 1,
    severity: 'warn',
    description: 'References banks, telecoms, wallets, or official account verification requests.',
    recommendation: 'Independently verify any claim from a bank, telecom (e.g., Jazz/Zong), or university using the official helpline on their verified website.',
    regex: /\b(verify\s*(?:your\s*)?account|account\s*verification|update\s*(?:your\s*)?(?:kyc|details|account)|jazz|jazzcash|easypaisa|zong|telenor|ufone|hbl|meezan|ubl|mcb|bank|fia|nadra|hec|university\s*admin|official\s*notice|dear\s*(?:customer|user|valued|winner))\b/gi
  },
  {
    id: 'unrealistic_offers',
    label: 'Too-Good-to-Be-True Job / Scholarship',
    weight: 2,
    severity: 'warn',
    description: 'Promises guaranteed remote jobs, unrealistic income, or instant scholarships.',
    recommendation: 'Verify job and scholarship opportunities on official institution websites. Never trust guaranteed high pay for minimal work.',
    regex: /\b(work\s*from\s*home|earn\s*(?:daily|easily|online|money)|guaranteed\s*(?:job|income|scholarship|admission|profit)|part[- ]time\s*job|easy\s*money|no\s*experience\s*needed|daily\s*income|full\s*scholarship|selected\s*for\s*(?:a\s*)?(?:job|scholarship)|investment\s*double|double\s*your\s*money)\b/gi
  },
  {
    id: 'payment_demand',
    label: 'Upfront Payment / Fee Request',
    weight: 3,
    severity: 'high',
    description: 'Asks the user to pay a registration fee, processing charge, tax, or transfer money.',
    recommendation: 'Never send advance fees, crypto, or wallet transfers to unlock a prize, job offer, scholarship, or account.',
    regex: /\b(pay\s*(?:now|fee|rs|pkr|\$)|registration\s*fee|processing\s*fee|delivery\s*charge|tax\s*fee|send\s*money|transfer\s*(?:money|funds|amount)|deposit\s*(?:now|rs|pkr|amount)|crypto|bitcoin|usdt|advance\s*payment|security\s*fee|small\s*fee)\b/gi
  },
  {
    id: 'click_prompt',
    label: 'Direct Action / Click Prompt',
    weight: 1,
    severity: 'warn',
    description: 'Pushes the user to tap a link, open an attachment, or call an unverified number.',
    recommendation: 'Stop before following commands from strangers. Check the message carefully and confirm through an independent source.',
    regex: /\b(click\s*(?:here|this|the\s*link|below|now)|tap\s*(?:here|the\s*link)|open\s*attachment|download\s*now|reply\s*with|submit\s*(?:your|here)|fill\s*(?:out|this)\s*form|call\s*(?:this\s*number|immediately))\b/gi
  }
];

const ANALYZER_PRESETS = [
  {
    label: 'Fake Prize / Jazz Link',
    platform: 'SMS',
    sender: 'Unknown',
    text: 'Congratulations! You have won Rs. 50,000 cash reward in Jazz lucky draw! Click http://bit.ly/claim-jazz-prize now and share your CNIC and Easypaisa account number within 24 hours to claim your prize.'
  },
  {
    label: 'Urgent Account Block',
    platform: 'Email',
    sender: 'Unknown',
    text: 'URGENT FINAL WARNING: Dear customer, your bank account will be blocked within 2 hours due to incomplete verification. Click https://secure-bank-verify.xyz/login immediately and enter your password and OTP code.'
  },
  {
    label: 'Fake Student Job Offer',
    platform: 'WhatsApp',
    sender: 'Unknown',
    text: 'Work from home part-time job! Guaranteed daily income of Rs. 10,000 with no experience needed. Selected candidates must pay a small registration fee of Rs. 500 and submit personal details via our form.'
  },
  {
    label: 'Legitimate Class Notice',
    platform: 'Email',
    sender: 'Known',
    text: 'Assalam-o-Alaikum class, tomorrow\'s ICT lab session has been moved to Room 204 at 10:00 AM. Please bring your project proposal printout and notebook for discussion. Best regards, Course Instructor.'
  }
];

/* Escape HTML to safely display pasted messages */
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* Check if pasted text appears to contain real sensitive secrets */
function detectSensitiveDataWarning(text) {
  const hasCnic = /\b\d{5}-\d{7}-\d\b/.test(text);
  const hasCard = /\b(?:\d[ -]?){13,16}\b/.test(text);
  const hasOtpLiteral = /\b(?:otp|pin|code)\s*(?:is|:|=)\s*\d{4,8}\b/i.test(text);
  const hasPwdLiteral = /\b(?:password|pass)\s*(?:is|:|=)\s*\S{4,}/i.test(text);
  return hasCnic || hasCard || hasOtpLiteral || hasPwdLiteral;
}

/* Main rule-based analysis function */
function analyzeMessage(text, platform = 'WhatsApp', sender = 'Unknown') {
  const cleanText = String(text || '').trim();
  const detected = [];
  const matchSpans = [];
  let score = 0;

  ANALYZER_RULES.forEach(rule => {
    const regex = new RegExp(rule.regex.source, 'gi');
    const matches = [];
    let m;
    while ((m = regex.exec(cleanText)) !== null) {
      if (m[0].length === 0) break;
      const val = m[0];
      if (!matches.some(x => x.toLowerCase() === val.toLowerCase())) {
        matches.push(val);
      }
      matchSpans.push({
        start: m.index,
        end: m.index + val.length,
        severity: rule.severity,
        label: rule.label
      });
    }
    if (matches.length > 0) {
      score += rule.weight;
      detected.push({
        id: rule.id,
        label: rule.label,
        weight: rule.weight,
        severity: rule.severity,
        description: rule.description,
        recommendation: rule.recommendation,
        matches: matches.slice(0, 6)
      });
    }
  });

  // Sender context rule
  if (sender === 'Unknown' && detected.length > 0) {
    score += 1;
    detected.push({
      id: 'unknown_sender',
      label: 'Unknown Sender Context',
      weight: 1,
      severity: 'warn',
      description: 'Warning signs combined with an unknown sender increase the likelihood of a scam attempt.',
      recommendation: 'Verify the sender through a trusted, independent channel before responding.',
      matches: ['Unknown sender']
    });
  } else if (sender === 'Not sure' && detected.length >= 2) {
    score += 1;
    detected.push({
      id: 'uncertain_sender',
      label: 'Unverified Sender Identity',
      weight: 1,
      severity: 'warn',
      description: 'You indicated uncertainty about who sent this message.',
      recommendation: 'Confirm the sender\'s identity via a known official phone number or email.',
      matches: ['Not sure']
    });
  }

  // Classify risk level
  let riskLevel = 'Low Risk';
  let riskClass = 'low';
  let riskSummary = 'No strong scam warning signs were matched by our basic rules. Still stay alert — simple rules cannot catch every threat.';

  if (score >= 5) {
    riskLevel = 'High-Risk';
    riskClass = 'high';
    riskSummary = 'Multiple strong warning indicators were detected. Treat this message as potentially fraudulent and do NOT click links or share details.';
  } else if (score >= 2) {
    riskLevel = 'Suspicious';
    riskClass = 'suspicious';
    riskSummary = 'One or more caution signals were found. Verify the message through official channels before taking any action.';
  }

  // Suggest category mapped to Excel workbook taxonomy
  let suggestedCategory = 'Other / Unknown';
  const ids = detected.map(d => d.id);
  if (ids.includes('unrealistic_offers')) {
    suggestedCategory = 'Fake Job / Scholarship Offer';
  } else if (ids.includes('prizes_rewards') || ids.includes('payment_demand')) {
    suggestedCategory = 'Financial Scam';
  } else if (ids.includes('impersonation') || ids.includes('sensitive_info') || ids.includes('urgency')) {
    suggestedCategory = 'Account Verification';
  }

  // Map primary warning sign & action for Threat Data Mgmt compatibility
  let primaryWarningSign = 'Suspicious links';
  if (ids.includes('sensitive_info')) primaryWarningSign = 'Collecting personal information';
  else if (ids.includes('prizes_rewards')) primaryWarningSign = 'Unusual prizes or rewards';
  else if (ids.includes('urgency')) primaryWarningSign = 'Urgent account verification';
  else if (ids.includes('unrealistic_offers')) primaryWarningSign = 'Too-good-to-be-true offers';
  else if (ids.includes('suspicious_links') || ids.includes('lookalike_domain')) primaryWarningSign = 'Suspicious links';
  else if (ids.includes('impersonation')) primaryWarningSign = 'Fake identity or impersonation';
  else if (detected.length === 0) primaryWarningSign = 'None detected';

  let requestedAction = 'Click a link';
  if (ids.includes('payment_demand')) requestedAction = 'Make a payment';
  else if (ids.includes('sensitive_info')) requestedAction = 'Share personal information';
  else if (ids.includes('prizes_rewards')) requestedAction = 'Claim a reward';

  const hasUrl = ids.includes('suspicious_links') || ids.includes('lookalike_domain') ? 'Yes' : 'No';

  // Deduplicated safety recommendations
  const recommendations = [];
  detected.forEach(d => {
    if (d.recommendation && !recommendations.includes(d.recommendation)) {
      recommendations.push(d.recommendation);
    }
  });
  if (recommendations.length === 0) {
    recommendations.push('Always check the sender identity and verify unexpected requests through official channels.');
    recommendations.push('Keep your passwords strong, enable 2FA, and never share OTP codes.');
  } else {
    recommendations.push('If this message reached you in real life, consider blocking and reporting the sender inside the app.');
  }

  // Build safely highlighted HTML preview (non-overlapping spans)
  const highlightedHtml = buildHighlightedText(cleanText, matchSpans);

  return {
    id: `ANL-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    timestamp: new Date().toISOString(),
    text: cleanText,
    platform,
    sender,
    score,
    maxScale: 12,
    riskLevel,
    riskClass,
    riskSummary,
    suggestedCategory,
    primaryWarningSign,
    requestedAction,
    hasUrl,
    indicators: detected,
    recommendations,
    highlightedHtml,
    sensitiveWarning: detectSensitiveDataWarning(cleanText)
  };
}

function buildHighlightedText(text, spans) {
  if (!spans || spans.length === 0) return escapeHtml(text);

  // Sort by start index, longer spans first
  const sorted = [...spans].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const merged = [];
  sorted.forEach(span => {
    const last = merged[merged.length - 1];
    if (!last || span.start >= last.end) {
      merged.push({ ...span });
    } else if (span.end > last.end) {
      last.end = span.end;
      if (span.severity === 'high') last.severity = 'high';
    }
  });

  let out = '';
  let cursor = 0;
  merged.forEach(span => {
    out += escapeHtml(text.slice(cursor, span.start));
    const cls = span.severity === 'high' ? 'hl-mark' : 'hl-mark warn';
    out += `<mark class="${cls}" title="${escapeHtml(span.label)}">${escapeHtml(text.slice(span.start, span.end))}</mark>`;
    cursor = span.end;
  });
  out += escapeHtml(text.slice(cursor));
  return out;
}
