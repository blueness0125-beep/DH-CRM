import { createClient } from "@/lib/supabase/server"
import { Suspense } from "react"
import { Loader2 } from "lucide-react"
import { NewCarInsuranceForm } from "@/components/car-insurance/new-registration-form"

export const metadata = {
  title: "자동차보험 신규 등록 | 동행지사",
}

export default async function NewCarInsurancePage() {
  const allowed = process.env.KB_RENEWAL_USER_IDS?.split(",").map(id => id.trim())
  let inline = false
  if (process.env.NEXT_PUBLIC_KB_REVIEW === "1" && allowed?.length) {
    const { data: { user } } = await (await createClient()).auth.getUser()
    inline = !!user && allowed.includes(user.id)
  }
  return (
    <Suspense
      fallback={
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <NewCarInsuranceForm inline={inline} />
    </Suspense>
  )
}
