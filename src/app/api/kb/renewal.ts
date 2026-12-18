import type { createClient } from "@/lib/supabase/server";

// All three CRM list filters share these rows. Never trust a client date or name.
export async function renewalAccess(
  client: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  customer: string,
  registration: unknown,
) {
  const users = process.env.KB_RENEWAL_USER_IDS?.split(",").map((id) =>
    id.trim(),
  );
  if (
    !users?.includes(userId) ||
    typeof registration !== "string" ||
    !registration.trim() ||
    registration.length > 128
  )
    return false;
  const { data, error } = await client
    .from("car_insurance_data")
    .select('"등록번호",customer_id,"갱신일","상태"')
    .eq("등록번호", registration)
    .eq("customer_id", customer)
    .single();
  if (
    error ||
    !data ||
    data.customer_id !== customer ||
    data.등록번호 !== registration
  )
    return false;
  const date = data.갱신일?.trim();
  if (!date || !/^\d{2}-\d{2}$/.test(date)) return false;
  const [m, d] = date.split("-").map(Number);
  if (
    m < 1 ||
    m > 12 ||
    d < 1 ||
    d > new Date(Date.UTC(2000, m, 0)).getUTCDate()
  )
    return false;
  // A previous year's completed policy remains on the annual renewal list.
  return [
    "진행중",
    "상담 대기",
    "정리 중",
    "완료",
    "🛠️ 정리 중",
    "📞 상담 대기",
    "✅ 완료",
  ].includes(data.상태?.trim());
}
