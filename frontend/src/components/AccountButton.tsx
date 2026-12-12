import { UserButton } from "@clerk/clerk-react"
import { MockUserButton } from "@/mocks/MockClerkProvider"

const IS_MOCK = import.meta.env.VITE_MOCK === "true"

/** The signed-in user's avatar, which opens their account. */
function AccountButton() {
  return IS_MOCK ? <MockUserButton /> : <UserButton />
}

export default AccountButton
