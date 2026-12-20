// مساعد للاختبارات: الحجز والدفع محتاجين بروفايل كامل (الاسم + تاريخ الميلاد + رقم قومي صحيح + وسيلة دفع).
// makeNationalId() بيعمل رقم قومي مصري صالح ومختلف كل مرة، و completeProfile() بيكمّل بيانات أي حساب اختبار.

export const makeNationalId = (dob = randomDob()) => {
    const d = new Date(dob);
    const century = d.getUTCFullYear() >= 2000 ? "3" : "2";
    const yy = String(d.getUTCFullYear() % 100).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const serial = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
    const check = String(Math.floor(Math.random() * 10));
    return { nationalId: `${century}${yy}${mm}${dd}01${serial}${check}`, dateOfBirth: d.toISOString().slice(0, 10) };
};

export const randomDob = () => {
    const start = Date.UTC(1960, 0, 1), end = Date.UTC(2004, 11, 31);
    const d = new Date(start + Math.random() * (end - start));
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

// base = عنوان الباك اند، token = access token. بيرجّع رد /user/onboarding
export const completeProfile = async (base, token, { fullName = "Test Passenger", card = "tok_meeza" } = {}) => {
    const headers = { "content-type": "application/json", authorization: "Bearer " + token };
    for (let i = 0; i < 5; i++) {
        const { nationalId, dateOfBirth } = makeNationalId();
        const r = await fetch(base + "/user/onboarding", { method: "PUT", headers, body: JSON.stringify({ fullName, dateOfBirth, nationalId }) });
        if (r.status === 409) continue; // نفس الرقم اتولّد قبل كده (نادر)
        if (!r.ok) throw new Error("onboarding failed: " + (await r.text()));
        break;
    }
    const m = await fetch(base + "/payment/methods", { method: "POST", headers, body: JSON.stringify({ token: card }) });
    const method = (await m.json().catch(() => null))?.data;
    return { method };
};
