(async () => {
  // ==============================================================================
  // 1. GESTOR DE ESTRATÉGIAS (Design Pattern: Strategy)
  // ==============================================================================
  const PlatformManager = {
    strategies: [],
    register(strategy) { this.strategies.push(strategy); },
    getStrategy(hostname) { return this.strategies.find(s => s.matches(hostname)); }
  };

  const resolveAccountKey = (explicitKey, promptMsg, defaultKey = 'conta-piloto-01') => {
    if (explicitKey && typeof explicitKey === 'string' && explicitKey.trim()) {
      return explicitKey.trim();
    }
    try {
      if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
        const res = window.prompt(promptMsg, defaultKey);
        if (res === null) throw new Error('Exportação cancelada.');
        return (res && res.trim()) ? res.trim() : defaultKey;
      }
    } catch (e) {
      if (e.message === 'Exportação cancelada.') throw e;
    }
    return defaultKey;
  };

  // ==============================================================================
  // 2. MÓDULOS ISOLADOS DAS PLATAFORMAS (Desacoplamento)
  // ==============================================================================

  PlatformManager.register({
    name: 'Google Gemini',
    matches: hostname => hostname === 'gemini.google.com',
    extract: async (_rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Gemini cadastrada no portal:', 'conta-piloto-01');
      return window.AiPlatformPoC.Gemini.payload(response, window.location.href, navigator.userAgent, key);
    }
  });

  PlatformManager.register({
    name: 'Vyral IA',
    matches: hostname => hostname === 'app.vyral.com.br',
    extract: async (_rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Vyral cadastrada no portal:', 'conta-piloto-01');
      let storage;
      try { storage = window.localStorage; } catch {}
      return window.AiPlatformPoC.Vyral.payload(response, window.location.href, navigator.userAgent, key, storage);
    }
  });

  // --- ESTRATÉGIA DO LEONARDO AI ---
  PlatformManager.register({
    name: 'Leonardo AI',
    matches: hostname => hostname.includes('leonardo.ai'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Leonardo AI cadastrada no portal:', 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // Filtro para o novo sistema "Better Auth" do Leonardo AI
      const formattedPairs = [];
      Object.keys(cookieMap).forEach(cookieName => {
        if (cookieName.includes("better-auth.session_token") || cookieName.includes("better-auth.session_data")) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      const finalCookies = formattedPairs.join('; ');

      // Alerta de segurança caso o novo cookie principal de login falhe
      const sessionTokenKey = Object.keys(cookieMap).find(k => k.includes("better-auth.session_token"));
      if (!sessionTokenKey) {
        console.error("[AI Platform PoC] Cookies disponíveis para leitura:", Object.keys(cookieMap));
        alert("ERRO: O token de sessão do Better Auth está ausente. Verifique se tem o login feito no Leonardo AI.");
      }

      return {
        "accountKey": key,
        "label": `Leonardo 01 (Maestro)`,
        "planType": "maestro",
        "toolId": "leonardo",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });
// --- ESTRATÉGIA DO HIGGSFIELD AI (Blindada + Cloudflare + Expiração) ---
  PlatformManager.register({
    name: 'Higgsfield AI',
    matches: hostname => hostname.includes('higgsfield.ai'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Higgsfield AI cadastrada no portal:', 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");
      const cookieMap = {};
      
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          const k = parts[0].trim();
          const v = parts.slice(1).join('=').trim();
          if (!cookieMap[k] || v.length > cookieMap[k].length) cookieMap[k] = v;
        }
      });

      // Ponte Clerk: tenta recuperar o __client via múltiplas fontes
      if (!cookieMap["__client"]) {
        try {
          // Fonte 1: objeto global do Clerk exposto na página
          if (window.__clerk_client && window.__clerk_client.id) {
            cookieMap["__client"] = window.__clerk_client.id;
          }
          // Fonte 2: JWT completo via window.Clerk
          if (!cookieMap["__client"] && window.Clerk && window.Clerk.client && window.Clerk.client.id) {
            cookieMap["__client"] = window.Clerk.client.id;
          }
          // Fonte 3: varredura do localStorage por tokens Clerk
          if (!cookieMap["__client"]) {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              const val = localStorage.getItem(k);
              if (val && (val.includes("client_") || k.includes("clerk"))) {
                // Tenta capturar o JWT completo do __client (começa com eyJ)
                const jwtMatch = val.match(/(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
                const idMatch = val.match(/(client_[a-zA-Z0-9_-]{20,})/);
                if (jwtMatch) { cookieMap["__client"] = jwtMatch[1]; break; }
                if (idMatch) { cookieMap["__client"] = idMatch[1]; break; }
              }
            }
          }
        } catch (e) {
          console.warn("[AI Platform PoC] Falha na Ponte Clerk:", e.message);
        }
      }

      // Prefixos de segurança: cobre Clerk, Cloudflare, HF e cookies de rastreio
      const targetPrefixes = [
        "__client", "__session", "__clerk", "clerk", "hf-", "hf_",
        "cf_clearance", "__cf_bm", "datadome", "__refresh", "$$__device-id",
        "g_state", "fp_ref"
      ];
      
      const formattedPairs = [];
      Object.keys(cookieMap).forEach(cookieName => {
        if (targetPrefixes.some(prefix => cookieName.startsWith(prefix))) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      if (!cookieMap["__client"]) {
        console.warn("[AI Platform PoC] ATENÇÃO: O cookie __client do Clerk não foi detetado.");
      }

      let workspaceId = "";
      try {
        const sessionKey = Object.keys(cookieMap).find(k => k.startsWith("__session"));
        if (sessionKey) {
          const payloadBase64 = cookieMap[sessionKey].split('.')[1];
          const payloadJson = JSON.parse(atob(payloadBase64.replace(/-/g, '+').replace(/_/g, '/')));
          if (payloadJson.workspace_id) workspaceId = payloadJson.workspace_id;
        }
      } catch (e) {}

      return {
        "accountKey": key,
        "label": `Higgsfield 01 (Pro)`,
        "planType": "pro",
        "toolId": "higgsfield",
        "chatgptAccountId": workspaceId,
        "accessToken": "",
        "cookies": formattedPairs.join('; '),
        "userAgent": navigator.userAgent
      };
    }
  });
 // --- ESTRATÉGIA UNIFICADA: GOOGLE ECOSYSTEM (GEMINI & FLOW) ---
  PlatformManager.register({
    name: 'Google Ecosystem',
    matches: hostname => hostname.includes('google.com'),
    extract: async (rawCookies, response, explicitKey) => {
      const isGemini = window.location.hostname.includes('gemini');
      const toolId = isGemini ? "gemini" : "flow";
      
      // Ajuste para replicar a nomenclatura e o plano exatos
      const label = isGemini ? "Gemini 01 (Advanced)" : "Flow 01 (Ultra)";
      const plan = isGemini ? "advanced" : "ultra";

      const key = resolveAccountKey(explicitKey, `Chave exata da conta ${isGemini ? 'Gemini' : 'Flow'} cadastrada no portal:`, 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");
      const cookieMap = {};
      
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // Filtro Expandido: Inclui agora OSID, __Secure-OSID e SEARCH_SAMESITE
      const exactTargets = [
        "AEC", "NID", "SID", "HSID", "SSID", "APISID", "SAPISID",
        "__Secure-1PSID", "__Secure-3PSID", "__Secure-1PAPISID", "__Secure-3PAPISID",
        "SIDCC", "__Secure-1PSIDCC", "__Secure-3PSIDCC", "__Secure-1PSIDTS", "__Secure-3PSIDTS",
        "OSID", "__Secure-OSID", "SEARCH_SAMESITE"
      ];

      const formattedPairs = [];
      exactTargets.forEach(cookieName => {
        if (cookieMap[cookieName]) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      if (!cookieMap["SID"] && !cookieMap["__Secure-1PSID"]) {
        if (typeof alert === 'function') {
          alert(`ERRO: Cookies vitais do Google (SID / __Secure-1PSID) ausentes. Verifique o login no ${isGemini ? 'Gemini' : 'Flow'}.`);
        }
      }

      // Calcula uma data de expiração válida (30 dias para o futuro em milissegundos)
      const expiresAt = Date.now() + (30 * 24 * 60 * 60 * 1000);

      return {
        "accountKey": key,
        "label": label,
        "planType": plan,
        "toolId": toolId,
        "chatgptAccountId": "0", // Forçado a "0" conforme exigido pelo backend
        "accessToken": "",
        "cookies": formattedPairs.join('; '),
        "userAgent": navigator.userAgent,
        "expiresAt": expiresAt
      };
    }
  });
  // --- ESTRATÉGIA DO GROK ---
  PlatformManager.register({
    name: 'Grok',
    matches: (hostname) => ['grok.com', 'x.com'].includes(hostname),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Grok cadastrada no portal:', 'conta-piloto-01');

      const cookieMap = {};
      rawCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2) cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
      });

      const targetNames = [
        "__cf_bm", "__cuid", "__stripe_mid", "__stripe_sid", 
        "cf_clearance", "grok_device_id", "i18nextLng", 
        "sso", "sso-rw", "team-id", "x-userid"
      ];

      const formattedPairs = targetNames
        .filter(name => cookieMap[name] !== undefined)
        .map(name => `${name}=${cookieMap[name]}`);

      const extractedPlanType = cookieMap['plan_type'] || cookieMap['grok_plan'] || cookieMap['tier'] || "supergrok";

      return {
        "accountKey": key,
        "label": `Grok (${key})`,
        "toolId": "grok",
        "planType": extractedPlanType,
        "cookies": formattedPairs.join('; ')
      };
    }
  });

// --- ESTRATÉGIA DO CHATGPT ---
  PlatformManager.register({
    name: 'ChatGPT',
    matches: (hostname) => ['chatgpt.com', 'chat.openai.com'].includes(hostname),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta ChatGPT cadastrada no portal:', 'conta-piloto-01');

      const cookieMap = {};
      rawCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2) cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
      });

      // ATUALIZAÇÃO: Busca dinâmica para não falhar com mudanças de nome da OpenAI
      const targetNames = ["cf_clearance", "oai-did", "oai_did", "__cf_bm"];
      const formattedPairs = [];
      
      Object.keys(cookieMap).forEach(cookieName => {
        // Apanha o token de sessão independentemente de ter .0, .1 ou nenhum sufixo
        if (targetNames.includes(cookieName) || cookieName.startsWith("__Secure-next-auth.session-token")) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      let accessToken = "";
      let expiresAt = null;
      let chatgptAccountId = "";
      let planType = "free";

      function findValueByKey(obj, targetKey) {
        if (!obj || typeof obj !== 'object') return null;
        if (obj[targetKey]) return obj[targetKey];
        for (const key of Object.keys(obj)) {
          if (typeof obj[key] === 'object') {
            const found = findValueByKey(obj[key], targetKey);
            if (found) return found;
          }
        }
        return null;
      }

      try {
        const sessionRes = await fetch('/api/auth/session');
        if (sessionRes.ok) {
          const s = await sessionRes.json();
          accessToken = s.accessToken || "";
          expiresAt = s.expires ? new Date(s.expires).getTime() : null;

          const accountRes = await fetch('/backend-api/accounts/check/v4-2023-04-27', {
            headers: { Authorization: 'Bearer ' + accessToken }
          });
          
          if (accountRes.ok) {
            const a = await accountRes.json();
            chatgptAccountId = findValueByKey(a, 'account_id') || findValueByKey(a, 'id') || "";
            const extractedPlan = findValueByKey(a, 'plan_type');
            if (extractedPlan) planType = extractedPlan;
          }
        }
      } catch (e) {
        console.error('[AI Platform PoC] Falha na API do ChatGPT:', e);
      }

      // Trava de segurança: se a filtragem falhar, manda a string bruta em vez de vazio
      const finalCookies = formattedPairs.length > 0 ? formattedPairs.join('; ') : rawCookies;

      return {
        "accountKey": key,
        "toolId": "chatgpt",
        "chatgptAccountId": chatgptAccountId,
        "planType": planType,
        "accessToken": accessToken,
        "cookies": finalCookies,
        "userAgent": navigator.userAgent,
        "expiresAt": expiresAt
      };
    }
  });
  // --- ESTRATÉGIA DO VYRAL AI ---
  PlatformManager.register({
    name: 'Vyral AI',
    matches: hostname => hostname.includes('vyral.com.br') || hostname.includes('vyral'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Vyral cadastrada no portal:', 'conta-piloto-01');

      // Combina cookies do background e da página para cobertura total
      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // Filtro ESTRITO: Exige exclusivamente os cookies do template
      const targetNames = ["dashboardToken", "userSession"];
      const formattedPairs = [];
      
      targetNames.forEach(cookieName => {
        if (cookieMap[cookieName]) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      const finalCookies = formattedPairs.join('; ');

      if (!cookieMap["dashboardToken"] && !cookieMap["userSession"]) {
        alert("ERRO: Cookies de sessão (dashboardToken/userSession) ausentes. Verifique o login no Vyral.");
      }

      return {
        "accountKey": key,
        "label": `Vyral 01 (Pro)`,
        "planType": "pro",
        "toolId": "vyral",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });

// --- ESTRATÉGIA DO POLLO AI ---
  PlatformManager.register({
    name: 'Pollo AI',
    matches: hostname => hostname.includes('pollo.ai'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Pollo AI cadastrada no portal:', 'conta-piloto-01');

      const cookieMap = {};
      rawCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2) cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
      });

      // Filtro estrito para capturar apenas os cookies exigidos
      const targetNames = ["GR_TOKEN", "GR_REFRESH"];
      const formattedPairs = [];
      
      targetNames.forEach(cookieName => {
        if (cookieMap[cookieName] !== undefined) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      const finalCookies = formattedPairs.length > 0 ? formattedPairs.join('; ') : rawCookies;

      return {
        "accountKey": key,
        "label": `Pollo (${key})`,
        "planType": "pro",
        "toolId": "pollo",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });


// --- ESTRATÉGIA DO MAGNIFIC AI ---
  PlatformManager.register({
    name: 'Magnific AI',
    matches: hostname => hostname.includes('magnific.com'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Magnific AI cadastrada no portal:', 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // Extrai UID do JWT do GR_TOKEN caso o cookie UID não esteja presente no browser
      // (o campo accounts_user_id dentro do payload é o mesmo valor)
      if (!cookieMap["UID"] && cookieMap["GR_TOKEN"]) {
        try {
          const jwtParts = cookieMap["GR_TOKEN"].split('.');
          const payload = JSON.parse(atob(jwtParts[1].replace(/-/g, '+').replace(/_/g, '/')));
          if (payload.accounts_user_id) cookieMap["UID"] = String(payload.accounts_user_id);
        } catch (e) {
          console.warn('[AI Platform PoC] Falha ao extrair UID do GR_TOKEN:', e.message);
        }
      }

      // Ordem fixa que espelha o template esperado pelo backend
      const orderedKeys = [
        "magnific_session", "_fcid", "_fc", "ak_bmsc", "pkce_verifier",
        "g_state", "GR_TOKEN", "GR_REFRESH", "GR_REMEMBER", "GR_REFRESH_WRAPPED",
        "FP_MBL_NEW", "UID", "AI_MBL", "sb-prefs", "XSRF-TOKEN"
      ];
      // Prefixos dinâmicos adicionados no final (ph_phc_*, __cf_bm, cf_clearance)
      const dynamicPrefixes = ["ph_phc_", "__cf_bm", "cf_clearance"];

      const finalPairs = [];
      // 1) Cookies na ordem definida
      orderedKeys.forEach(name => {
        if (cookieMap[name]) finalPairs.push(`${name}=${cookieMap[name]}`);
      });
      // 2) Cookies de prefixo dinâmico (PostHog, Cloudflare, etc.)
      Object.keys(cookieMap).forEach(name => {
        if (dynamicPrefixes.some(p => name.startsWith(p))) {
          finalPairs.push(`${name}=${cookieMap[name]}`);
        }
      });

      const finalCookies = finalPairs.join('; ');

      if (!cookieMap["magnific_session"] && !cookieMap["GR_TOKEN"]) {
        alert("ERRO: Cookies de sessão ausentes. Verifique o login no Magnific AI.");
      }

      return {
        "accountKey": key,
        "label": `Magnific 01 (Pro)`,
        "planType": "pro",
        "toolId": "magnific",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });

// --- ESTRATÉGIA DO SUNO ---
  PlatformManager.register({
    name: 'Suno',
    matches: hostname => hostname.includes('suno.com') || hostname.includes('suno.ai'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Suno cadastrada no portal:', 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");
      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // Suno usa Clerk para autenticação
      // __session  → token de sessão principal do Clerk
      // __client_uat → timestamp de atualização do client (necessário para validar sessão)
      const targetNames = ["__session", "__client_uat"];
      const finalPairs = [];
      targetNames.forEach(name => {
        if (cookieMap[name]) finalPairs.push(`${name}=${cookieMap[name]}`);
      });

      const finalCookies = finalPairs.join('; ');

      if (!cookieMap["__session"]) {
        alert("ERRO: Cookie __session do Clerk ausente. Verifique se está logado no Suno.");
      }

      return {
        "accountKey": key,
        "label": "Suno 01 (Pro)",
        "planType": "pro",
        "toolId": "suno",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });

// --- ESTRATÉGIA DO GERAVIRAL ---
  PlatformManager.register({
    name: 'GeraViral',
    matches: hostname => hostname.includes('geraviral'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta GeraViral cadastrada no portal:', 'conta-piloto-01');

      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      // GeraViral usa Supabase Auth: sb-<ref>-auth-token (pode vir chunked .0/.1)
      // mais os cookies de sessão próprios do app (gv_sess / gv_popup_sessao).
      const isSupabaseAuth = name => /^sb-.*-auth-token(\.\d+)?$/.test(name);
      const formattedPairs = [];
      Object.keys(cookieMap).forEach(cookieName => {
        const isGvSession = cookieName === "gv_sess" || cookieName === "gv_popup_sessao";
        if ((isGvSession || isSupabaseAuth(cookieName)) && cookieMap[cookieName]) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      const finalCookies = formattedPairs.join('; ');
      const hasSupabase = Object.keys(cookieMap).some(isSupabaseAuth);

      if (!cookieMap["gv_sess"] && !hasSupabase) {
        alert("ERRO: Cookies de sessão do GeraViral ausentes (gv_sess / sb-...-auth-token). Verifique o login no GeraViral.");
        console.error("[AI Platform PoC] Cookies disponíveis:", Object.keys(cookieMap));
      }

      return {
        "accountKey": key,
        "label": `GeraViral 01 (Pro)`,
        "planType": "pro",
        "toolId": "geraviral",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });

// --- ESTRATÉGIA DO DIGEN AI ---
  PlatformManager.register({
    name: 'Digen AI',
    matches: hostname => hostname.includes('digen'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta Digen AI cadastrada no portal:', 'conta-piloto-01');

      // SOLUÇÃO: Combina os cookies do background com os cookies do frontend
      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2) {
          cookieMap[parts[0].trim()] = parts.slice(1).join('=').trim();
        }
      });

      const targetNames = ["digen_token"];
      const formattedPairs = [];
      
      targetNames.forEach(cookieName => {
        if (cookieMap[cookieName]) {
          formattedPairs.push(`${cookieName}=${cookieMap[cookieName]}`);
        }
      });

      const finalCookies = formattedPairs.length > 0 ? formattedPairs.join('; ') : "";

      // Alerta visual imediato caso o cookie não exista na aba
      if (!finalCookies) {
        alert("ERRO: digen_token não encontrado! Certifique-se de que tem o login feito no Digen AI.");
        console.error("[AI Platform PoC] Cookies disponíveis na página:", combinedCookies);
      }

      return {
        "accountKey": key,
        "label": `Digen AI 01 (Pro)`,
        "planType": "pro",
        "toolId": "digen",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });

// --- ESTRATÉGIA DO HEYGEN ---
  PlatformManager.register({
    name: 'HeyGen',
    matches: hostname => hostname.includes('heygen.com'),
    extract: async (rawCookies, response, explicitKey) => {
      const key = resolveAccountKey(explicitKey, 'Chave exata da conta HeyGen cadastrada no portal:', 'conta-piloto-01');

      // rawCookies vem do background via chrome.cookies.getAll (lê HttpOnly),
      // então inclui o heygen_session (host api2.heygen.com, HttpOnly) que o
      // document.cookie nunca expõe.
      const combinedCookies = (rawCookies || "") + "; " + (document.cookie || "");

      const cookieMap = {};
      combinedCookies.split(';').forEach(pair => {
        const parts = pair.trim().split('=');
        if (parts.length >= 2 && parts[0].trim() !== '') {
          const k = parts[0].trim();
          const v = parts.slice(1).join('=').trim();
          if (!cookieMap[k] || v.length > cookieMap[k].length) cookieMap[k] = v;
        }
      });

      // O HeyGen autentica por COOKIE; o essencial é o heygen_session (api2).
      // Enviamos o conjunto completo de cookies .heygen.com (o proxy filtra o que usa),
      // espelhando o método manual (header Cookie: inteiro de api2.heygen.com).
      const finalCookies = Object.entries(cookieMap)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');

      if (!cookieMap["heygen_session"] && !cookieMap["heygen_token"] && !cookieMap["token"]) {
        alert("ERRO: Cookie de sessão do HeyGen ausente (heygen_session). Confirme que está logado em app.heygen.com e tente de novo.");
        console.error("[AI Platform PoC] Cookies HeyGen disponíveis:", Object.keys(cookieMap));
      }

      return {
        "accountKey": key,
        "label": `HeyGen 01 (Pro)`,
        "planType": "pro",
        "toolId": "heygen",
        "chatgptAccountId": "",
        "accessToken": "",
        "cookies": finalCookies,
        "userAgent": navigator.userAgent
      };
    }
  });
// ==============================================================================
  // 3. ORQUESTRADOR PRINCIPAL
  // ==============================================================================
  if (!document.documentElement) return;
  
  const api = window.AiPlatformPoC;
  if (!api || !api.showModal) return;

  const getCookies = () => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action: "GET_SESSION_COOKIES" }, (response) => {
      if (chrome.runtime.lastError || response?.error) {
        reject(new Error(response?.error || 'Não foi possível comunicar com a extensão.'));
        return;
      }
      resolve(response || {});
    });
  });

  // Inicializa o Widget Universal Flutuante para captura sob demanda em qualquer site
  if (api && typeof api.initUniversalWidget === 'function') {
    try {
      api.initUniversalWidget({
        getCookies,
        showModal: api.showModal,
        buildPayload: api.buildPayload,
        stringifyPayload: api.stringifyPayload,
        platformManager: PlatformManager
      });
    } catch (e) {
      console.warn('[AI Platform PoC] Erro ao inicializar widget universal:', e);
    }
  }

  // No navegador real (onde document.createElement existe), NÃO executamos nada automaticamente no page load.
  // Apenas o botão flutuante fica visível para o usuário clicar quando desejar capturar.
  const isTestEnv = typeof document.createElement === 'undefined';
  if (!isTestEnv) return;

  const hostname = window.location.hostname.replace('www.', '');
  const platform = PlatformManager.getStrategy(hostname);
  
  if (!platform) return;

  try {
    console.log('[AI Platform PoC] Plataforma detetada:', platform.name);
    const response = await getCookies();
    console.log('[AI Platform PoC] Resposta de cookies obtida:', response);
    
    const sessionData = await platform.extract(response.cookies || "", response);
    console.log('[AI Platform PoC] Dados de sessão extraídos:', sessionData);
    
    const payload = api.buildPayload(sessionData);
    const jsonText = api.stringifyPayload(payload);

    api.showModal({ platformName: platform.name, payload, jsonText });
  } catch (error) {
    // LOG DETALHADO: Mostra o erro completo na consola F12 em vez de o esconder
    console.error('[AI Platform PoC] ERRO DETALHADO NO ORQUESTRADOR:', error);
    console.error('[AI Platform PoC] Stack Trace:', error.stack);
    
    const alertDomains = ['gemini.google.com', 'app.vyral.com.br', 'app.leonardo.ai', 'higgsfield.ai', 'flow.google.com', 'grok.com', 'x.com', 'chatgpt.com', 'chat.openai.com', 'app.heygen.com'];
    if (alertDomains.some(d => hostname.includes(d))) {
      window.alert(`Erro na extensão (${platform.name}): ${error.message}`);
    }
  }
})();