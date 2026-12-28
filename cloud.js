const SESSION_KEY = "findemes-cloud-session-v1";

export const CLOUD_CONFIG = {
  supabaseUrl: "https://wkqeztkuwrxxgeynoqor.supabase.co",
  supabaseAnonKey: "sb_publishable_i0jPw_1Icd7n1bGtFoSxHg_hDhzqFAH"
};

export const isCloudConfigured = () =>
  Boolean(CLOUD_CONFIG.supabaseUrl && CLOUD_CONFIG.supabaseAnonKey);

const anonKey = () => CLOUD_CONFIG.supabaseAnonKey || "";

const authHeaders = (token) => ({
  apikey: anonKey(),
  "Content-Type": "application/json",
  ...(token ? { Authorization: `Bearer ${token}` } : {})
});

export const normalizeLogin = (value) => {
  const clean = String(value || "").trim().toLowerCase();
  if (clean.includes("@")) return clean;
  return `${clean.replace(/[^a-z0-9._-]/g, "")}@findemes.local`;
};

export const loadCloudSession = () => {
  try { return localStorage.getItem(SESSION_KEY); } catch { return null; }
};

export const saveCloudSession = session => {
  try {
    if(session?.refresh_token) localStorage.setItem(SESSION_KEY,session.refresh_token);
    else localStorage.removeItem(SESSION_KEY);
    return !session || Boolean(session.refresh_token);
  } catch { return false; }
};

export const renewSession = async (token) => {
  const response = await fetch(`${CLOUD_CONFIG.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method:"POST", headers:authHeaders(), body:JSON.stringify({refresh_token:token}),
    signal:AbortSignal.timeout(12000)
  });
  if(!response.ok && [400,401,403].includes(response.status) && loadCloudSession()===token) saveCloudSession(null);
  const fresh=await parseAuthResponse(response);
  if(loadCloudSession()===token) saveCloudSession(fresh);
  return fresh;
};

async function ensureFresh(session){
  if(Date.now()<session.expires-60000) return;
  if(!session.refreshing) session.refreshing=renewSession(session.refresh_token).then(fresh=>{
    if(fresh.user.id!==session.user.id) throw Error("Volvé a entrar.");
    Object.assign(session,fresh);
  }).finally(()=>delete session.refreshing);
  await session.refreshing;
}

export const cloudSignUp = async ({ login, password }) => {
  ensureConfigured();
  const email = normalizeLogin(login);
  const response = await fetch(`${CLOUD_CONFIG.supabaseUrl}/auth/v1/signup`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ email, password })
  });
  return parseAuthResponse(response, email);
};

export const cloudSignIn = async ({ login, password }) => {
  ensureConfigured();
  const email = normalizeLogin(login);
  const response = await fetch(`${CLOUD_CONFIG.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ email, password })
  });
  return parseAuthResponse(response, email);
};

export const cloudSignOut = session => {
  saveCloudSession(null);
  if(session) fetch(`${CLOUD_CONFIG.supabaseUrl}/auth/v1/logout?scope=local`,{
    method:"POST",headers:authHeaders(session.access_token),keepalive:true
  }).catch(()=>{});
};

export const fetchRemoteState = async (session) => {
  ensureConfigured();
  await ensureFresh(session);
  const response = await fetch(
    `${CLOUD_CONFIG.supabaseUrl}/rest/v1/user_states?user_id=eq.${session.user.id}&updated_at=not.is.null&select=data,updated_at&limit=1`,
    {
      cache: "no-store",
      headers: {
        ...authHeaders(session.access_token),
        "Cache-Control": "no-store"
      }
    }
  );
  if (!response.ok) throw new Error(await safeError(response, "No se pudo leer la nube"));
  const rows = await response.json();
  session.revision = rows[0]?.updated_at ?? null;
  return rows[0]?.data || null;
};

export const saveRemoteState = async (session, state) => {
  ensureConfigured();
  if (session.revision === undefined) throw new Error("Primero cargá los datos de tu cuenta.");
  const data = structuredClone(state);
  const write = async () => {
    await ensureFresh(session);
    const previous = session.revision;
    const updated_at = new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
    const query = new URLSearchParams({ select: "updated_at" });
    const payload = { data, updated_at };
    if (previous) {
      query.set("user_id", "eq." + session.user.id);
      query.set("updated_at", "eq." + previous);
    } else {
      payload.user_id = session.user.id;
    }
    const response = await fetch(CLOUD_CONFIG.supabaseUrl + "/rest/v1/user_states?" + query, {
      method: previous ? "PATCH" : "POST",
      headers: { ...authHeaders(session.access_token), Prefer: "return=representation" },
      body: JSON.stringify(payload)
    });
    const conflict = "Hay cambios en la nube. Exportá tu copia local antes de volver a entrar.";
    if (response.status === 409) throw new Error(conflict);
    if (!response.ok) throw new Error(await safeError(response, "No se pudo sincronizar"));
    const rows = await response.json();
    if (rows.length !== 1 || !rows[0].updated_at) throw new Error(conflict);
    session.revision = rows[0].updated_at;
  };
  // Serializar guardados rápidos del mismo dispositivo.
  const task = (session.pendingWrite || Promise.resolve()).then(write);
  session.pendingWrite = task.catch(() => {});
  return task;
};

const parseAuthResponse = async (response, email) => {
  if (!response.ok) throw new Error(await safeError(response, "No se pudo iniciar sesion"));
  const payload = await response.json();
  const session = {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    user: payload.user,
    email: email || payload.user?.email,
    expires: Date.now() + (payload.expires_in || 3600)*1000,
    created_at: new Date().toISOString()
  };
  if (!session.access_token || !session.user?.id) {
    throw new Error("La cuenta se creo, pero falta confirmar el email o activar el inicio directo.");
  }

  return session;
};

const safeError = async (response, fallback) => {
  try {
    const data = await response.json();
    return data.msg || data.message || data.error_description || fallback;
  } catch {
    return fallback;
  }
};

const ensureConfigured = () => {
  if (!isCloudConfigured()) {
    throw new Error("Falta configurar Supabase para activar la sincronizacion.");
  }
};
