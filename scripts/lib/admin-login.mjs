// للاختبارات: الأدمن بيدخل من admin-api بالإيميل والباسورد بس (من غير كود تحقق).
export const ADMIN_API = process.env.ADMIN_API_URL ?? "http://localhost:4000";

const post = async (path, body) => {
    const r = await fetch(ADMIN_API + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { s: r.status, j: await r.json().catch(() => null) };
};

// بيرجّع { access_token, refresh_token, user, profile } أو بيرمي error
export const adminLogin = async (email, password) => {
    const r = await post("/auth/login", { email, password });
    if (r.s !== 200 || !r.j?.data?.access_token) throw new Error(`admin login failed (${r.s}): ${r.j?.error_message}`);
    return r.j.data;
};
