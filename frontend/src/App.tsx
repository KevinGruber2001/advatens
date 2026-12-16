import { SignedIn, SignedOut, SignIn } from "@clerk/clerk-react"
import { MockSignedIn } from "./mocks/MockClerkProvider"
import Layout from "./Layout"

const IS_MOCK = import.meta.env.VITE_MOCK === "true"

function App() {
  if (IS_MOCK) {
    return (
      <MockSignedIn>
        <Layout />
      </MockSignedIn>
    )
  }

  return (
    <>
      <SignedOut>
        <div className="flex min-h-svh items-center justify-center p-4">
          <SignIn />
        </div>
      </SignedOut>
      <SignedIn>
        <Layout />
      </SignedIn>
    </>
  )
}

export default App
