import { Outlet } from "react-router"
import AppSideBar from "./components/AppSideBar"
import AppNavBar from "./components/AppNavBar"
import InviteBanner from "./components/InviteBanner"
import { SidebarInset } from "./components/ui/sidebar"

function Layout() {
  return (
    <>
      <AppSideBar />
      <SidebarInset>
        <AppNavBar />
        <div className="flex-1 overflow-auto p-4">
          <InviteBanner />
          <Outlet />
        </div>
      </SidebarInset>
    </>
  )
}

export default Layout
