import { Outlet } from "react-router-dom";
import { Toaster } from "./ui/sonner";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { UserRole } from "../App";
import { useSidebar } from "../../context/SidebarContext";

interface AppShellProps {
    userRole: UserRole;
    userProfile: any;
    onLogout: () => void;
    roRegionId: string | null;
    setRORegionId: (id: string | null) => void;
    gdCountry: string | null;
    setGdCountry: (country: string | null) => void;
}

export function AppShell({ userRole, userProfile, onLogout, roRegionId, setRORegionId, gdCountry, setGdCountry }: AppShellProps) {
    const { isCollapsed } = useSidebar();

    return (
        <div className="flex h-screen bg-background">
            {/* Sidebar - Fixed width */}
            <Sidebar />

            {/* Main Content Area */}
            <div 
                className={`flex-1 flex flex-col min-w-0 overflow-hidden transition-all duration-300 ease-in-out ml-0 ${isCollapsed ? 'xl:ml-[80px]' : 'xl:ml-[294px]'}`}
            >

                {/* Header - Sticky Top */}
                <Header
                  userRole={userRole}
                  userProfile={userProfile}
                  onLogout={onLogout}
                  roRegionId={roRegionId}
                  setRORegionId={setRORegionId}
                  gdCountry={gdCountry}
                  setGdCountry={setGdCountry}
                />

                {/* Scrollable Page Content */}
                <main className="min-h-0 flex-1 overflow-y-auto bg-page pt-4 pb-6 pl-4 pr-6">
                    <div className="w-full animate-in fade-in duration-300">
                        <Outlet />
                    </div>
                </main>
            </div>
            <Toaster />
        </div>
    );
}
